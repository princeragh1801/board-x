/**
 * Realtime sync server (T19). Speaks the y-websocket protocol: every board in a room is one Yjs
 * document; the server relays document updates and presence ("awareness") between the devices in
 * the room and keeps a copy so late joiners get the whole board at once.
 *
 * The board stays offline-first: each device keeps its own copy in IndexedDB, so the server can
 * restart or a device can drop off the network without losing anything; on reconnect the Yjs
 * sync handshake merges whatever changed on both sides.
 */
import http from 'node:http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLessonShare } from './lessonShare.ts';
import { createAdminApi } from './admin.ts';
import { createLtiTool, type LtiConfig } from './lti.ts';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

/** Room names: the join code (or any id of letters, digits and dashes). */
const ROOM_PATH = /^\/(?:sync\/)?([A-Za-z0-9-]{4,40})\/?$/;

export interface SyncServerOptions {
  port?: number;
  host?: string;
  /** Keep an empty room's board this long so a teacher who drops off briefly finds it (ms) */
  emptyRoomTtl?: number;
  /** Most devices in one room */
  maxClientsPerRoom?: number;
  maxRooms?: number;
  /** Largest single message (a whole board with images arrives in one) */
  maxPayload?: number;
  /** How often dead connections are detected and closed (ms) */
  pingInterval?: number;
  /** Folder for shared lesson recordings */
  lessonDir?: string;
  /** Folder for the admin console's data (schools, licences, panels) */
  adminDir?: string;
  /** Told the one-time code for making the first admin account */
  onSetupCode?: (code: string) => void;
  /** A fixed setup code (otherwise a random one) */
  setupCode?: string;
  /** LMS platforms that may open lessons (LTI 1.3); off when not given */
  lti?: LtiConfig | null;
}

interface Room {
  name: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  /** connection → the awareness client ids it controls */
  conns: Map<WebSocket, Set<number>>;
  emptyTimer: ReturnType<typeof setTimeout> | null;
}

export interface SyncServer {
  server: http.Server;
  /** Resolves with the port once listening */
  ready: Promise<number>;
  rooms: ReadonlyMap<string, Room>;
  close(): Promise<void>;
}

export function roomFromPath(url: string | undefined): string | null {
  const path = (url ?? '').split('?')[0];
  const match = ROOM_PATH.exec(path);
  return match ? match[1].toUpperCase() : null;
}

export function createSyncServer(opts: SyncServerOptions = {}): SyncServer {
  const {
    port = 1234,
    host,
    emptyRoomTtl = 10 * 60 * 1000,
    maxClientsPerRoom = 120,
    maxRooms = 2000,
    maxPayload = 64 * 1024 * 1024,
    pingInterval = 30_000,
  } = opts;
  const rooms = new Map<string, Room>();

  const send = (conn: WebSocket, message: Uint8Array) => {
    if (conn.readyState !== WebSocket.OPEN) return;
    conn.send(message, (err) => err && conn.terminate());
  };

  const broadcast = (room: Room, message: Uint8Array) => {
    for (const conn of room.conns.keys()) send(conn, message);
  };

  function getRoom(name: string): Room | null {
    const existing = rooms.get(name);
    if (existing) return existing;
    if (rooms.size >= maxRooms) return null;
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null); // the server itself isn't a participant
    const room: Room = { name, doc, awareness, conns: new Map(), emptyTimer: null };

    doc.on('update', (update: Uint8Array) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      broadcast(room, encoding.toUint8Array(encoder));
    });

    awareness.on(
      'update',
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
      ) => {
        const changed = [...added, ...updated, ...removed];
        const controlled = origin instanceof WebSocket ? room.conns.get(origin) : undefined;
        if (controlled) {
          added.forEach((id) => controlled.add(id));
          removed.forEach((id) => controlled.delete(id));
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
        );
        broadcast(room, encoding.toUint8Array(encoder));
      },
    );

    rooms.set(name, room);
    return room;
  }

  function dropRoomLater(room: Room) {
    if (room.emptyTimer) clearTimeout(room.emptyTimer);
    room.emptyTimer = setTimeout(() => {
      if (room.conns.size > 0) return;
      room.awareness.destroy();
      room.doc.destroy();
      rooms.delete(room.name);
    }, emptyRoomTtl);
  }

  function onMessage(room: Room, conn: WebSocket, data: Uint8Array) {
    const decoder = decoding.createDecoder(data);
    const encoder = encoding.createEncoder();
    const type = decoding.readVarUint(decoder);
    if (type === MESSAGE_SYNC) {
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.readSyncMessage(decoder, encoder, room.doc, conn);
      // Only reply when there is something to say (a step-2 answer to the client's step 1)
      if (encoding.length(encoder) > 1) send(conn, encoding.toUint8Array(encoder));
    } else if (type === MESSAGE_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(
        room.awareness,
        decoding.readVarUint8Array(decoder),
        conn,
      );
    }
  }

  function onClose(room: Room, conn: WebSocket) {
    const controlled = room.conns.get(conn);
    room.conns.delete(conn);
    if (controlled?.size) {
      awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(controlled), null);
    }
    if (room.conns.size === 0) dropRoomLater(room);
  }

  const lessons = createLessonShare({
    dir: opts.lessonDir ?? join(tmpdir(), 'boardx-lessons'),
  });
  const admin = createAdminApi({
    dir: opts.adminDir ?? join(tmpdir(), 'boardx-admin'),
    onSetupCode: opts.onSetupCode,
    setupCode: opts.setupCode,
  });
  const lti = opts.lti
    ? createLtiTool({ config: opts.lti, dir: opts.adminDir ?? join(tmpdir(), 'boardx-admin') })
    : null;
  const server = http.createServer((req, res) => {
    if (lessons(req, res)) return;
    if (admin(req, res)) return;
    if (lti?.(req, res)) return;
    if (req.url === '/health' || req.url === '/sync/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('BoardX sync server: connect with a WebSocket to /<room code>');
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload });
  const alive = new WeakSet<WebSocket>();

  server.on('upgrade', (req, socket, head) => {
    const name = roomFromPath(req.url);
    const room = name ? getRoom(name) : null;
    if (!room || room.conns.size >= maxClientsPerRoom) {
      socket.write(room ? 'HTTP/1.1 503 Room Full\r\n\r\n' : 'HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (conn) => {
      conn.binaryType = 'arraybuffer';
      if (room.emptyTimer) clearTimeout(room.emptyTimer);
      room.emptyTimer = null;
      room.conns.set(conn, new Set());
      alive.add(conn);
      conn.on('pong', () => alive.add(conn));
      conn.on('message', (data: RawData) => {
        try {
          const bytes =
            data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : Array.isArray(data)
                ? new Uint8Array(Buffer.concat(data))
                : new Uint8Array(data);
          onMessage(room, conn, bytes);
        } catch {
          conn.close(1003, 'bad message'); // malformed data: drop this connection only
        }
      });
      conn.on('close', () => onClose(room, conn));

      // Start the handshake: ask for what the device has, and tell it who else is here.
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, room.doc);
      send(conn, encoding.toUint8Array(encoder));
      const present = Array.from(room.awareness.getStates().keys());
      if (present.length) {
        const a = encoding.createEncoder();
        encoding.writeVarUint(a, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          a,
          awarenessProtocol.encodeAwarenessUpdate(room.awareness, present),
        );
        send(conn, encoding.toUint8Array(a));
      }
    });
  });

  const pinger = setInterval(() => {
    for (const conn of wss.clients) {
      if (!alive.has(conn)) {
        conn.terminate();
        continue;
      }
      alive.delete(conn);
      conn.ping();
    }
  }, pingInterval);

  const ready = new Promise<number>((resolve) => {
    server.listen(port, host, () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : port);
    });
  });

  return {
    server,
    ready,
    rooms,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(pinger);
        for (const conn of wss.clients) conn.terminate();
        for (const room of rooms.values()) {
          if (room.emptyTimer) clearTimeout(room.emptyTimer);
          room.awareness.destroy();
          room.doc.destroy();
        }
        rooms.clear();
        wss.close();
        server.close(() => resolve());
      }),
  };
}

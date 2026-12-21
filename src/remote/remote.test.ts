import * as Y from 'yjs';
import { RemoteChannel, REQUEST_TTL_MS } from './RemoteChannel';
import { RemoteHost, photoToFile } from './RemoteHost';
import {
  generateRemoteKey,
  isRemoteKey,
  loadPairing,
  parseRemoteLink,
  remoteLink,
  remoteRoom,
  savePairing,
} from './pairing';
import { BoardSession } from '../board/BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import type { SyncState } from '../sync/SyncConnection';

/** The board's channel and the phone's channel, exchanging updates like the sync server. */
function linkedChannels() {
  const board = new RemoteChannel();
  const phone = new RemoteChannel();
  board.doc.on(
    'update',
    (u: Uint8Array, o: unknown) => o !== 'net' && Y.applyUpdate(phone.doc, u, 'net'),
  );
  phone.doc.on(
    'update',
    (u: Uint8Array, o: unknown) => o !== 'net' && Y.applyUpdate(board.doc, u, 'net'),
  );
  return { board, phone };
}

function fakeSync(state: SyncState) {
  const listeners = new Set<() => void>();
  return {
    state,
    getState() {
      return this.state;
    },
    subscribe: (cb: () => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    set(next: SyncState) {
      this.state = next;
      listeners.forEach((l) => l());
    },
  };
}

function boardWithPages(n: number) {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  engine.exportPng = vi.fn(async () => new Blob([new Uint8Array([137, 80, 78, 71])]));
  const session = new BoardSession(store, engine, { saveDelay: 0 });
  for (let i = 1; i < n; i++) session.addPage();
  session.goToIndex(0);
  return { store, engine, session };
}

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('pairing', () => {
  test('keys are 12 characters from the join-code alphabet and name a private room', () => {
    const key = generateRemoteKey();
    expect(isRemoteKey(key)).toBe(true);
    expect(remoteRoom(key)).toBe(`R-${key}`);
    expect(isRemoteKey('K7P4QX')).toBe(false);
  });

  test('the remote link round-trips and is remembered on the board', () => {
    const loc = {
      origin: 'http://panel.local:5173',
      pathname: '/',
      protocol: 'http:',
      hostname: 'panel.local',
    };
    const pairing = { key: 'ABCDEFGHJKMN', server: 'ws://panel.local:1234' };
    const link = remoteLink(pairing, loc);
    expect(link).toBe('http://panel.local:5173/?remote=ABCDEFGHJKMN');
    expect(parseRemoteLink(new URL(link).search, loc)).toEqual(pairing);
    expect(parseRemoteLink('?remote=short', loc)).toBeNull();
    savePairing(pairing);
    expect(loadPairing()).toEqual(pairing);
    savePairing(null);
    expect(loadPairing()).toBeNull();
  });
});

describe('RemoteChannel', () => {
  test('the phone sees the pages and asks for another; the board reads the request once', () => {
    const { board, phone } = linkedChannels();
    board.publishBoard({ pages: ['a', 'b', 'c'], current: 'a' });
    expect(phone.boardInfo()).toEqual({ pages: ['a', 'b', 'c'], current: 'a' });
    phone.requestPage('c');
    expect(phone.boardInfo()?.current).toBe('c'); // shown at once on the phone
    expect(board.takePageRequest()).toBe('c');
    expect(board.takePageRequest()).toBeNull();
  });

  test('a page request that waited too long (board was off) is ignored', () => {
    const { board, phone } = linkedChannels();
    phone.requestPage('b', 1000);
    expect(board.takePageRequest(1000 + REQUEST_TTL_MS + 1)).toBeNull();
  });

  test('notes are per page and an empty note is removed', () => {
    const { board, phone } = linkedChannels();
    phone.setNote('a', 'Ask about photosynthesis');
    expect(board.note('a')).toBe('Ask about photosynthesis');
    expect(board.note('b')).toBe('');
    phone.setNote('a', '');
    expect(board.note('a')).toBe('');
  });

  test('photos wait in the inbox until the board takes them', () => {
    const { board, phone } = linkedChannels();
    const photo = {
      id: 'p1',
      name: 'leaf.jpg',
      type: 'image/jpeg',
      bytes: new Uint8Array([1, 2, 3]),
    };
    phone.sendPhoto(photo);
    expect(phone.pendingPhotos()).toBe(1);
    const taken = board.takePhotos();
    expect(taken).toHaveLength(1);
    expect(Array.from(taken[0].bytes)).toEqual([1, 2, 3]);
    expect(phone.pendingPhotos()).toBe(0);
    const file = photoToFile(taken[0]);
    expect(file.name).toBe('leaf.jpg');
    expect(file.type).toBe('image/jpeg');
  });

  test('previews of pages that are gone are dropped', () => {
    const { board } = linkedChannels();
    board.publishBoard({ pages: ['a', 'b'], current: 'a' });
    board.setThumb('b', { version: '1', png: new Uint8Array([1]) });
    board.publishBoard({ pages: ['a'], current: 'a' });
    expect(board.thumb('b')).toBeUndefined();
  });
});

describe('RemoteHost (the board side)', () => {
  test('publishes pages, follows the phone and keeps the phone in step', () => {
    const { session } = boardWithPages(3);
    const { board, phone } = linkedChannels();
    const host = new RemoteHost({
      channel: board,
      session,
      engine: new FakeCanvasEngine(),
      sync: null,
      placePhotos: vi.fn(),
    });
    const pages = session.getState().pageIds;
    expect(phone.boardInfo()).toEqual({ pages, current: pages[0] });

    phone.requestPage(pages[2]);
    expect(session.getState().currentPageId).toBe(pages[2]);

    session.goToIndex(1); // the teacher changes page on the board itself
    expect(phone.boardInfo()?.current).toBe(pages[1]);
    session.addPage();
    expect(phone.boardInfo()?.pages).toHaveLength(4);
    host.dispose();
  });

  test('photos from the phone are placed on the board, also ones sent while it was off', () => {
    const { session } = boardWithPages(1);
    const { board, phone } = linkedChannels();
    phone.sendPhoto({ id: 'early', name: 'a.png', type: 'image/png', bytes: new Uint8Array([1]) });
    const placePhotos = vi.fn();
    const host = new RemoteHost({
      channel: board,
      session,
      engine: new FakeCanvasEngine(),
      sync: null,
      placePhotos,
    });
    expect(placePhotos).toHaveBeenCalledTimes(1);
    phone.sendPhoto({ id: 'later', name: 'b.png', type: 'image/png', bytes: new Uint8Array([2]) });
    expect(placePhotos).toHaveBeenCalledTimes(2);
    expect(placePhotos.mock.calls[1][0][0].name).toBe('b.png');
    expect(phone.pendingPhotos()).toBe(0);
    host.dispose();
  });

  test('previews are made only while the phone is connected, and only for changed pages', async () => {
    vi.useFakeTimers();
    const { session, engine } = boardWithPages(2);
    const { board, phone } = linkedChannels();
    const sync = fakeSync({ status: 'live', others: 0 });
    const host = new RemoteHost({
      channel: board,
      session,
      engine,
      sync,
      placePhotos: vi.fn(),
      thumbDelay: 100,
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(engine.exportPng).not.toHaveBeenCalled(); // nobody to show them to

    engine.userDraws();
    sync.set({ status: 'live', others: 1 }); // the phone arrives
    await vi.advanceTimersByTimeAsync(200);
    const [first, second] = session.getState().pageIds;
    expect(engine.exportPng).toHaveBeenCalledTimes(1); // the drawn page; the blank one needs none
    expect(phone.thumb(first)?.png.length).toBeGreaterThan(0);
    expect(phone.thumb(second)?.png.length).toBe(0);

    await vi.advanceTimersByTimeAsync(1000);
    expect(engine.exportPng).toHaveBeenCalledTimes(1); // nothing changed, nothing re-rendered
    engine.userDraws();
    await vi.advanceTimersByTimeAsync(200);
    expect(engine.exportPng).toHaveBeenCalledTimes(2);
    host.dispose();
  });
});

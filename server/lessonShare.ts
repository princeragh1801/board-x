/**
 * Shared lesson recordings (T24): a teacher uploads a lesson file, students open it from a link
 * or QR code. Files are kept on disk under random ids; nothing is listed or searchable.
 */
import type http from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const ID_PATH = /^\/(?:sync\/)?lessons\/([a-z0-9]{12})\/?$/;
const UPLOAD_PATH = /^\/(?:sync\/)?lessons\/?$/;
/** Zip files start with "PK\x03\x04" */
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

export interface LessonShareOptions {
  dir: string;
  /** Largest lesson file accepted (bytes) */
  maxBytes?: number;
}

export function newShareId(): string {
  const bytes = randomBytes(12);
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('');
}

function cors(res: http.ServerResponse) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type');
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** Handles /lessons requests; returns false for any other path. */
export function createLessonShare({ dir, maxBytes = 200 * 1024 * 1024 }: LessonShareOptions) {
  const ready = mkdir(dir, { recursive: true });
  return (req: http.IncomingMessage, res: http.ServerResponse): boolean => {
    const path = (req.url ?? '').split('?')[0];
    const id = ID_PATH.exec(path)?.[1];
    const upload = UPLOAD_PATH.test(path);
    if (!id && !upload) return false;
    cors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return true;
    }
    if (id && req.method === 'GET') {
      void ready
        .then(() => readFile(join(dir, `${id}.boardx-lesson`)))
        .then(
          (data) => {
            res.writeHead(200, {
              'content-type': 'application/zip',
              'content-length': data.length,
              'cache-control': 'public, max-age=31536000, immutable',
            });
            res.end(data);
          },
          () => send(res, 404, { error: 'not found' }),
        );
      return true;
    }
    if (upload && req.method === 'POST') {
      const chunks: Buffer[] = [];
      let size = 0;
      let refused = false;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > maxBytes && !refused) {
          refused = true;
          send(res, 413, { error: 'too large' });
          req.destroy();
        } else if (!refused) chunks.push(c);
      });
      req.on('end', () => {
        if (refused) return;
        const data = Buffer.concat(chunks);
        if (!ZIP_MAGIC.every((b, i) => data[i] === b)) {
          send(res, 400, { error: 'not a lesson file' });
          return;
        }
        const newId = newShareId();
        void ready
          .then(() => writeFile(join(dir, `${newId}.boardx-lesson`), data))
          .then(
            () => send(res, 201, { id: newId }),
            () => send(res, 500, { error: 'could not save' }),
          );
      });
      return true;
    }
    send(res, 405, { error: 'method not allowed' });
    return true;
  };
}

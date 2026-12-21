import {
  CODE_ALPHABET,
  defaultSyncServer,
  formatCode,
  generateCode,
  joinLink,
  loadLiveRoom,
  normalizeCode,
  parseJoinLink,
  roomBoardId,
  saveLiveRoom,
} from './room';

const http = {
  origin: 'http://board.local:5173',
  pathname: '/',
  protocol: 'http:',
  hostname: 'board.local',
};
const https = {
  origin: 'https://boardx.app',
  pathname: '/app/',
  protocol: 'https:',
  hostname: 'boardx.app',
};

afterEach(() => localStorage.clear());

test('codes use 6 characters with no look-alikes (0/O, 1/I/L)', () => {
  for (let i = 0; i < 200; i++) {
    const code = generateCode();
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(code).not.toMatch(/[01OIL]/);
  }
  expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  expect(generateCode(() => 0.999999)).toHaveLength(6);
});

test('typed codes are tidied, and wrong ones are refused', () => {
  expect(normalizeCode(' k7p 4qx ')).toBe('K7P4QX');
  expect(normalizeCode('K7P-4QX')).toBe('K7P4QX');
  expect(normalizeCode('K7P4Q')).toBeNull();
  expect(normalizeCode('K7P4QO')).toBeNull(); // O is never used
  expect(formatCode('K7P4QX')).toBe('K7P 4QX');
});

test('the sync server defaults to port 1234 on the same host, secure on https', () => {
  expect(defaultSyncServer(http)).toBe('ws://board.local:1234');
  expect(defaultSyncServer(https)).toBe('wss://boardx.app:1234');
});

test('join links open the app on the room, naming the server only when needed', () => {
  const plain = joinLink({ code: 'K7P4QX', server: 'ws://board.local:1234' }, http);
  expect(plain).toBe('http://board.local:5173/?join=K7P4QX');
  expect(parseJoinLink(new URL(plain).search, http)).toEqual({
    code: 'K7P4QX',
    role: 'guest',
    server: 'ws://board.local:1234',
  });

  const custom = joinLink({ code: 'K7P4QX', server: 'wss://sync.example.in' }, https);
  expect(custom).toBe('https://boardx.app/app/?join=K7P4QX&server=wss%3A%2F%2Fsync.example.in');
  expect(parseJoinLink(new URL(custom).search, https)?.server).toBe('wss://sync.example.in');
});

test('bad join links are ignored, and only ws/wss servers are accepted', () => {
  expect(parseJoinLink('?join=nope', http)).toBeNull();
  expect(parseJoinLink('', http)).toBeNull();
  expect(parseJoinLink('?join=K7P4QX&server=javascript:alert(1)', http)?.server).toBe(
    'ws://board.local:1234',
  );
});

test('the live room is remembered across reloads', () => {
  expect(loadLiveRoom()).toBeNull();
  const room = { code: 'K7P4QX', role: 'host' as const, server: 'ws://x:1234' };
  saveLiveRoom(room);
  expect(loadLiveRoom()).toEqual(room);
  saveLiveRoom(null);
  expect(loadLiveRoom()).toBeNull();
  localStorage.setItem('boardx.live', '{broken');
  expect(loadLiveRoom()).toBeNull();
  expect(roomBoardId('K7P4QX')).toBe('boardx-room-K7P4QX');
});

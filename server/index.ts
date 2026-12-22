/** Start the BoardX sync server: `npm run server` (PORT and HOST env vars are optional). */
import { createSyncServer } from './syncServer.ts';

const port = Number(process.env.PORT ?? 1234);
const sync = createSyncServer({ port, host: process.env.HOST, lessonDir: process.env.LESSON_DIR });
const actual = await sync.ready;
console.log(`BoardX sync server listening on ws://${process.env.HOST ?? 'localhost'}:${actual}`);

const stop = () => void sync.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

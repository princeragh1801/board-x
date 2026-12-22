/** Start the BoardX sync server: `npm run server` (PORT and HOST env vars are optional). */
import { createSyncServer } from './syncServer.ts';
import { loadLtiConfig } from './lti.ts';

const port = Number(process.env.PORT ?? 1234);
const sync = createSyncServer({
  port,
  host: process.env.HOST,
  lessonDir: process.env.LESSON_DIR,
  adminDir: process.env.ADMIN_DIR,
  setupCode: process.env.ADMIN_SETUP_CODE,
  // LMS courses (Moodle, Canvas) can open lessons when LTI_CONFIG names a setup file
  lti: await loadLtiConfig(process.env.LTI_CONFIG),
  onSetupCode: (code) =>
    console.log(`No admin account yet. Open the app with ?admin and use setup code ${code}`),
});
const actual = await sync.ready;
console.log(`BoardX sync server listening on ws://${process.env.HOST ?? 'localhost'}:${actual}`);

const stop = () => void sync.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

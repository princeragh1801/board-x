import type { CanvasEngine } from '../src/canvas/types';
import type { BoardSession } from '../src/board/BoardSession';

declare global {
  interface Window {
    __boardx?: { engine: CanvasEngine | null; session?: BoardSession | null };
  }
}

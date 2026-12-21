import type { CanvasEngine } from '../src/canvas/types';

declare global {
  interface Window {
    __boardx?: { engine: CanvasEngine | null };
  }
}

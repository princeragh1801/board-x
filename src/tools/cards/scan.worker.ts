/// <reference lib="webworker" />
import { detectCards, toGray } from './detect';

/** Reads answer cards off the main thread, so the camera preview and pen stay smooth. */
self.onmessage = (
  e: MessageEvent<{ seq: number; rgba: Uint8ClampedArray; width: number; height: number }>,
) => {
  const { seq, rgba, width, height } = e.data;
  const cards = detectCards(toGray(rgba, width, height));
  (self as unknown as Worker).postMessage({ seq, cards });
};

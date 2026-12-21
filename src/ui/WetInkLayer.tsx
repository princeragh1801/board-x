import { useEffect, useRef } from 'react';
import type { CanvasEngine } from '../canvas/types';
import { WetInk } from '../board/wetInk';

/** The low-latency ink overlay above the board (see `WetInk`). Purely visual. */
export function WetInkLayer({ engine }: { engine: CanvasEngine }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const input = engine.getInputElement();
    if (!input || !ref.current) return;
    return new WetInk(input, ref.current, engine).attach();
  }, [engine]);
  return <canvas ref={ref} className="bx-wet-ink" aria-hidden="true" data-testid="wet-ink" />;
}

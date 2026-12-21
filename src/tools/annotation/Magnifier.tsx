import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { useDrag } from '../../ui/useDrag';

export const LENS_SIZE = 260;
export const ZOOM = 2;

/** Source rectangle (in the surface's own pixels) for a lens centred at a client point. */
export function lensSource(
  center: { x: number; y: number },
  surface: { left: number; top: number; width: number; height: number; pixelWidth: number },
  size = LENS_SIZE,
  zoom = ZOOM,
) {
  const ratio = surface.pixelWidth / (surface.width || 1);
  const half = size / zoom / 2;
  return {
    sx: (center.x - surface.left - half) * ratio,
    sy: (center.y - surface.top - half) * ratio,
    sw: (size / zoom) * ratio,
    sh: (size / zoom) * ratio,
  };
}

/** A lens that shows the board under it at 2× (including imported pages). Drag its handle. */
export function Magnifier({
  getSurface,
  onClose,
}: {
  getSurface: () => HTMLCanvasElement | null;
  onClose: () => void;
}) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [c, setC] = useState(() => ({ x: window.innerWidth / 2, y: window.innerHeight / 2 }));
  const origin = useRef(c);
  const drag = useDrag(
    ({ dx, dy }) => setC({ x: origin.current.x + dx, y: origin.current.y + dy }),
    () => (origin.current = c),
  );

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const lens = canvasRef.current;
      const src = getSurface();
      const ctx = lens?.getContext('2d');
      if (lens && src && ctx) {
        const dpr = window.devicePixelRatio || 1;
        if (lens.width !== LENS_SIZE * dpr) {
          lens.width = LENS_SIZE * dpr;
          lens.height = LENS_SIZE * dpr;
        }
        const rect = src.getBoundingClientRect();
        const { sx, sy, sw, sh } = lensSource(c, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          pixelWidth: src.width,
        });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, lens.width, lens.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, sx, sy, sw, sh, 0, 0, lens.width, lens.height);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [c, getSurface]);

  return (
    <div
      className="bx-magnifier"
      style={{
        left: c.x - LENS_SIZE / 2,
        top: c.y - LENS_SIZE / 2,
        width: LENS_SIZE,
        height: LENS_SIZE,
      }}
      data-testid="magnifier"
      role="region"
      aria-label={t('tool.magnifier')}
    >
      <canvas ref={canvasRef} className="bx-magnifier__lens" data-testid="magnifier-lens" />
      <button
        className="bx-btn bx-handle bx-magnifier__grab"
        aria-label={t('annotate.move')}
        data-testid="magnifier-move"
        {...drag}
      >
        <Icon name="hand" />
      </button>
      <button
        className="bx-btn bx-handle bx-magnifier__close"
        onClick={onClose}
        aria-label={t('annotate.close', { tool: t('tool.magnifier') })}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}

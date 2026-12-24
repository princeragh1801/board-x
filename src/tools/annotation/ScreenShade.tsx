import { useRef, useState, type CSSProperties } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { useDrag } from '../../ui/useDrag';
import { Choice, OverlayBar, loadChoice, saveChoice } from './OverlayBar';

const HANDLE = 56;
const KEY = 'boardx.shade';

export const SHADE_SIDES = ['top', 'bottom', 'left', 'right'] as const;
export type ShadeSide = (typeof SHADE_SIDES)[number];

const vertical = (side: ShadeSide) => side === 'top' || side === 'bottom';
const span = (side: ShadeSide) => (vertical(side) ? window.innerHeight : window.innerWidth);

/**
 * Covers the board from one edge (top by default; bottom, left or right on its bar); drag the
 * handle on its inner edge to reveal the board line by line or column by column.
 */
export function ScreenShade({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [side, setSide] = useState<ShadeSide>(() => loadChoice(KEY, 'side', SHADE_SIDES));
  const [size, setSize] = useState(() => Math.round(span(side) * 0.85));
  const startSize = useRef(size);
  const drag = useDrag(
    ({ dx, dy }) => {
      const grow = { top: dy, bottom: -dy, left: dx, right: -dx }[side];
      setSize(clampShade(startSize.current + grow, side));
    },
    () => (startSize.current = size),
  );

  const pick = (s: ShadeSide) => {
    setSide(s);
    setSize(Math.round(span(s) * 0.85));
    saveChoice(KEY, 'side', s);
  };

  const box: CSSProperties = vertical(side)
    ? { left: 0, right: 0, [side]: 0, height: size }
    : { top: 0, bottom: 0, [side]: 0, width: size };

  return (
    <>
      <div
        className="bx-shade"
        data-side={side}
        style={box}
        data-testid="screen-shade"
        role="region"
        aria-label={t('tool.shade')}
      >
        <div
          className="bx-shade__handle"
          role="slider"
          aria-label={t('annotate.shadeHandle')}
          aria-orientation={vertical(side) ? 'vertical' : 'horizontal'}
          aria-valuemin={HANDLE}
          aria-valuemax={span(side)}
          aria-valuenow={size}
          tabIndex={0}
          onKeyDown={(e) => {
            const step = { ArrowDown: -40, ArrowLeft: -40, ArrowUp: 40, ArrowRight: 40 }[e.key];
            if (step === undefined) return;
            e.preventDefault();
            setSize((s) => clampShade(s + step, side));
          }}
          data-testid="shade-handle"
          {...drag}
        >
          <Icon name="grip" style={vertical(side) ? { transform: 'rotate(90deg)' } : undefined} />
        </div>
      </div>
      <OverlayBar tool={t('tool.shade')} onClose={onClose}>
        {SHADE_SIDES.map((s) => (
          <Choice
            key={s}
            label={t(`annotate.from.${s}`)}
            pressed={side === s}
            onClick={() => pick(s)}
          >
            <SideIcon side={s} />
          </Choice>
        ))}
      </OverlayBar>
    </>
  );
}

/** A square with the shaded band on that side */
function SideIcon({ side }: { side: ShadeSide }) {
  const band = {
    top: { x: 4, y: 4, width: 16, height: 8 },
    bottom: { x: 4, y: 12, width: 16, height: 8 },
    left: { x: 4, y: 4, width: 8, height: 16 },
    right: { x: 12, y: 4, width: 8, height: 16 },
  }[side];
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden="true" focusable="false">
      <rect
        x={4}
        y={4}
        width={16}
        height={16}
        rx={2}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
      />
      <rect {...band} fill="currentColor" />
    </svg>
  );
}

/** Keep the handle on screen. */
export function clampShade(size: number, side: ShadeSide = 'top'): number {
  return Math.max(HANDLE, Math.min(size, span(side)));
}

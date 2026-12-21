import { useRef, useState } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { useDrag } from '../../ui/useDrag';

const HANDLE = 56;

/** Covers the board from the top; drag the handle down to reveal it line by line. */
export function ScreenShade({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [height, setHeight] = useState(() => Math.round(window.innerHeight * 0.85));
  const startHeight = useRef(height);
  const drag = useDrag(
    ({ dy }) => setHeight(clampShade(startHeight.current + dy)),
    () => (startHeight.current = height),
  );

  return (
    <div
      className="bx-shade"
      style={{ height }}
      data-testid="screen-shade"
      role="region"
      aria-label={t('tool.shade')}
    >
      <button
        className="bx-btn bx-overlay-close"
        onClick={onClose}
        aria-label={t('annotate.close', { tool: t('tool.shade') })}
      >
        <Icon name="close" />
      </button>
      <div
        className="bx-shade__handle"
        role="slider"
        aria-label={t('annotate.shadeHandle')}
        aria-valuemin={0}
        aria-valuemax={window.innerHeight}
        aria-valuenow={height}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setHeight((h) => clampShade(h - 40));
          if (e.key === 'ArrowUp') setHeight((h) => clampShade(h + 40));
        }}
        data-testid="shade-handle"
        {...drag}
      >
        <Icon name="grip" style={{ transform: 'rotate(90deg)' }} />
      </div>
    </div>
  );
}

/** Keep the handle on screen. */
export function clampShade(h: number): number {
  return Math.max(HANDLE, Math.min(h, window.innerHeight));
}

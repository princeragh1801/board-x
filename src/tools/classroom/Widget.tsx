import { useRef, useState, type ReactNode } from 'react';
import { useT, type MessageKey } from '../../i18n';
import { Icon, type IconName } from '../../ui/icons';
import { useDrag } from '../../ui/useDrag';

export interface WidgetProps {
  id: string;
  title: MessageKey;
  icon: IconName;
  /** Where the widget first appears (top-left corner, client px) */
  initial: { x: number; y: number };
  width?: number;
  onClose: () => void;
  /** Called when the widget is touched, so the app can bring it to the front */
  onFocus?: () => void;
  zIndex?: number;
  children: ReactNode;
}

/** Keep at least the title bar on screen. */
export function clampWidget(
  p: { x: number; y: number },
  width: number,
  viewport = { width: window.innerWidth, height: window.innerHeight },
) {
  return {
    x: Math.max(8 - width + 120, Math.min(p.x, viewport.width - 120)),
    y: Math.max(8, Math.min(p.y, viewport.height - 64)),
  };
}

/**
 * Floating card for classroom tools: drag it by its title bar (touch, pen or mouse), close it with
 * the × button. It floats above the board, so it never changes the page content.
 */
export function Widget({
  id,
  title,
  icon,
  initial,
  width = 340,
  onClose,
  onFocus,
  zIndex,
  children,
}: WidgetProps) {
  const t = useT();
  const [pos, setPos] = useState(() => clampWidget(initial, width));
  const origin = useRef(pos);
  const drag = useDrag(
    ({ dx, dy }) =>
      setPos(clampWidget({ x: origin.current.x + dx, y: origin.current.y + dy }, width)),
    () => (origin.current = pos),
  );
  const name = t(title);
  return (
    <section
      className="bx-widget bx-panel"
      // Never taller than the space below its top edge: the body scrolls instead
      style={{ left: pos.x, top: pos.y, width, zIndex, maxHeight: `calc(100vh - ${pos.y + 8}px)` }}
      role="dialog"
      aria-label={name}
      data-testid={`widget-${id}`}
      onPointerDownCapture={onFocus}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="bx-widget__head">
        <div className="bx-widget__grip" aria-label={t('widget.move', { tool: name })} {...drag}>
          <Icon name={icon} />
          <h2>{name}</h2>
        </div>
        <button
          className="bx-btn"
          onClick={onClose}
          aria-label={t('widget.close', { tool: name })}
          data-testid={`widget-${id}-close`}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="bx-widget__body">{children}</div>
    </section>
  );
}

/** Small "− value +" control with 48 px buttons. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  format = String,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const t = useT();
  return (
    <div className="bx-stepper" role="group" aria-label={label}>
      <button
        className="bx-btn"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`${label}: ${t('classroom.decrease')}`}
      >
        <Icon name="minus" />
      </button>
      <output aria-live="polite">{format(value)}</output>
      <button
        className="bx-btn"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`${label}: ${t('classroom.increase')}`}
      >
        <Icon name="plus" />
      </button>
    </div>
  );
}

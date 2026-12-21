import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT, type MessageKey } from '../i18n';
import { Icon, type IconName } from './icons';

export interface MenuItem {
  id: string;
  label: MessageKey;
  icon: IconName;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

interface Props {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}

/** Menu shown on long press or right-click, kept inside the viewport. */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)),
    });
  }, [x, y]);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    // Wait a tick so the press that opened the menu doesn't close it.
    const id = setTimeout(() => window.addEventListener('pointerdown', onDown, true), 0);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="bx-menu bx-panel bx-context-menu"
      role="menu"
      aria-label={t('menu.label')}
      style={pos}
      data-testid="context-menu"
    >
      {items.map((item) => (
        <button
          key={item.id}
          role="menuitem"
          className={`bx-menu__item${item.danger ? ' is-danger' : ''}`}
          disabled={item.disabled}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
        >
          <Icon name={item.icon} /> {t(item.label)}
        </button>
      ))}
    </div>
  );
}

import type { ReactNode } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';

/**
 * The settings of a full-screen presenter overlay (shade, spotlight): a column of big buttons on
 * the right edge, under the toolbar, ending with Close.
 */
export function OverlayBar({
  tool,
  onClose,
  children,
}: {
  tool: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className="bx-overlay-bar" role="toolbar" aria-orientation="vertical" aria-label={tool}>
      {children}
      <button
        className="bx-btn bx-overlay-bar__btn"
        onClick={onClose}
        aria-label={t('annotate.close', { tool })}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}

export function Choice({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className="bx-btn bx-overlay-bar__btn"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Saved settings of an overlay, ignoring anything that is not one of the allowed values. */
export function loadChoice<T extends string>(key: string, field: string, allowed: readonly T[]): T {
  try {
    const v = (JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>)[field];
    return allowed.includes(v as T) ? (v as T) : allowed[0];
  } catch {
    return allowed[0];
  }
}

export function saveChoice(key: string, field: string, value: string): void {
  try {
    const old = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
    localStorage.setItem(key, JSON.stringify({ ...old, [field]: value }));
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}

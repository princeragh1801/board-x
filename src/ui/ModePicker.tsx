import { useT } from '../i18n';
import { MODES } from '../tools/modes';
import { MODE_IDS, type ModeId } from '../storage/settings';
import { Icon } from './icons';
import { Dialog } from './Dialog';

/** Three big cards, one per mode (a radio group: arrow keys move between them). */
export function ModePicker({ value, onChange }: { value: ModeId; onChange: (m: ModeId) => void }) {
  const t = useT();
  return (
    <div className="bx-modes" role="radiogroup" aria-label={t('mode.title')}>
      {MODE_IDS.map((id, i) => {
        const def = MODES[id];
        const checked = id === value;
        return (
          <button
            key={id}
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={`bx-mode${checked ? ' is-active' : ''}`}
            onClick={() => onChange(id)}
            onKeyDown={(e) => {
              const step =
                e.key === 'ArrowRight' || e.key === 'ArrowDown'
                  ? 1
                  : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                    ? -1
                    : 0;
              if (!step) return;
              e.preventDefault();
              const next = MODE_IDS[(i + step + MODE_IDS.length) % MODE_IDS.length];
              onChange(next);
              const group = e.currentTarget.parentElement;
              (group?.querySelector(`[data-mode="${next}"]`) as HTMLElement | null)?.focus();
            }}
            data-mode={id}
          >
            <Icon name={def.icon} width={36} height={36} />
            <span className="bx-mode__name">{t(def.label)}</span>
            <span className="bx-mode__desc">{t(def.description)}</span>
          </button>
        );
      })}
    </div>
  );
}

/** "Change mode" dialog opened from More. */
export function ModeDialog({
  value,
  onChange,
  onClose,
}: {
  value: ModeId;
  onChange: (m: ModeId) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog title={t('mode.title')} testId="mode-dialog" onClose={onClose}>
      <p className="bx-muted">{t('mode.hint')}</p>
      <ModePicker
        value={value}
        onChange={(m) => {
          onChange(m);
          onClose();
        }}
      />
    </Dialog>
  );
}

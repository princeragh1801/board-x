import { useT } from '../i18n';
import { availableLanguages } from '../i18n/languages';
import { Dialog } from './Dialog';

/** Language buttons, each written in its own script (a radio group). */
export function LanguagePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (code: string) => void;
}) {
  const t = useT();
  return (
    <div className="bx-chips" role="radiogroup" aria-label={t('language.title')}>
      {availableLanguages().map((l) => (
        <button
          key={l.code}
          role="radio"
          aria-checked={l.code === value}
          lang={l.code}
          className={`bx-chip bx-chip--big${l.code === value ? ' is-active' : ''}`}
          onClick={() => onChange(l.code)}
          data-lang={l.code}
        >
          {l.name}
        </button>
      ))}
    </div>
  );
}

export function LanguageDialog({
  value,
  onChange,
  onClose,
}: {
  value: string;
  onChange: (code: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog title={t('language.title')} testId="language-dialog" onClose={onClose}>
      <LanguagePicker
        value={value}
        onChange={(code) => {
          onChange(code);
          onClose();
        }}
      />
    </Dialog>
  );
}

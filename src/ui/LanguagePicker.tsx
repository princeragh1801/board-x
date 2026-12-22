import { useT } from '../i18n';
import { availableLanguages } from '../i18n/languages';
import { Dialog } from './Dialog';

/** Language buttons, each written in its own script (a radio group). */
export function LanguagePicker({
  value,
  onChange,
  label,
  exclude,
  noneLabel,
  testId,
}: {
  value: string | null;
  onChange: (code: string | null) => void;
  /** Accessible name of the group (default: "Choose your language") */
  label?: string;
  /** A language not to offer (the first language, when choosing the second) */
  exclude?: string;
  /** Offer "none" first, with this text */
  noneLabel?: string;
  testId?: string;
}) {
  const t = useT();
  return (
    <div
      className="bx-chips"
      role="radiogroup"
      aria-label={label ?? t('language.title')}
      data-testid={testId}
    >
      {noneLabel !== undefined && (
        <button
          role="radio"
          aria-checked={value === null}
          className={`bx-chip bx-chip--big${value === null ? ' is-active' : ''}`}
          onClick={() => onChange(null)}
          data-lang="none"
        >
          {noneLabel}
        </button>
      )}
      {availableLanguages()
        .filter((l) => l.code !== exclude)
        .map((l) => (
          <button
            key={l.code}
            role="radio"
            aria-checked={l.code === value}
            lang={l.code}
            title={l.english}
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
  second,
  onChange,
  onSecond,
  onClose,
}: {
  value: string;
  second?: string | null;
  onChange: (code: string) => void;
  onSecond?: (code: string | null) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog title={t('language.title')} testId="language-dialog" onClose={onClose}>
      <LanguagePicker
        value={value}
        onChange={(code) => {
          if (!code) return;
          onChange(code);
          onClose();
        }}
      />
      {onSecond && (
        <section className="bx-lang-second">
          <h3>{t('language.second')}</h3>
          <p className="bx-share__help">{t('language.secondHint')}</p>
          <LanguagePicker
            value={second ?? null}
            exclude={value}
            label={t('language.second')}
            noneLabel={t('language.none')}
            testId="second-language"
            onChange={(code) => {
              onSecond(code);
              onClose();
            }}
          />
        </section>
      )}
    </Dialog>
  );
}

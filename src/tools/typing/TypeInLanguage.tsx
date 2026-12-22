import { useMemo, useState } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import { isRtl, useT } from '../../i18n';
import { availableLanguages, languageInfo } from '../../i18n/languages';
import { canTransliterate, transliterate } from '../../i18n/transliterate';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';

const EXAMPLE = 'namaste';

/** The language to type in first: the UI language, or Hindi when the UI is in English */
export function defaultTypingLanguage(uiLanguage: string): string {
  return canTransliterate(uiLanguage) ? uiLanguage : 'hi';
}

/**
 * Type in any Indian language with an ordinary keyboard: letters typed the way the words sound
 * become the language's script, shown as you type, then go on the board as text. Works offline.
 */
export function TypeInLanguage({
  engine,
  uiLanguage,
  onClose,
}: {
  engine: CanvasEngine;
  uiLanguage: string;
  onClose: () => void;
}) {
  const t = useT();
  const [lang, setLang] = useState(() => defaultTypingLanguage(uiLanguage));
  const [latin, setLatin] = useState('');
  const output = useMemo(() => transliterate(latin, lang), [latin, lang]);
  const languages = availableLanguages().filter((l) => canTransliterate(l.code));
  const dir = isRtl(lang) ? 'rtl' : 'ltr';

  const place = () => {
    const text = output.trim();
    if (!text) return;
    const view = engine.getViewportRect();
    engine.addItems([
      {
        kind: 'text',
        text,
        x: view.x + view.width * 0.25,
        y: view.y + view.height * 0.3,
        fontSize: 36,
        font: 'sans',
      },
    ]);
    onClose();
  };

  return (
    <Dialog title={t('tool.typeInLanguage')} testId="typing" onClose={onClose}>
      <div className="bx-typing bx-field">
        <label>
          <span>{t('typing.language')}</span>
          <select value={lang} onChange={(e) => setLang(e.target.value)} data-testid="typing-lang">
            {languages.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>
                {`${l.name} · ${l.english}`}
              </option>
            ))}
          </select>
        </label>
        <p className="bx-share__help">
          {t('typing.help', { latin: EXAMPLE, example: transliterate(EXAMPLE, lang) })}
        </p>
        <label>
          <span>{t('typing.input')}</span>
          <textarea
            value={latin}
            onChange={(e) => setLatin(e.target.value)}
            autoFocus
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            data-testid="typing-input"
          />
        </label>
        <p className="bx-share__help">{t('typing.preview')}</p>
        <div
          className="bx-typing__preview"
          lang={lang}
          dir={dir}
          aria-live="polite"
          aria-label={`${t('typing.preview')} · ${languageInfo(lang)?.name ?? lang}`}
          data-testid="typing-output"
        >
          {output}
        </div>
        <div className="bx-share__actions">
          <button
            className="bx-btn bx-btn--primary"
            onClick={place}
            disabled={!output.trim()}
            data-testid="typing-place"
          >
            <Icon name="text" />
            {t('typing.place')}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

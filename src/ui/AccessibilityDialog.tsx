import { useT } from '../i18n';
import { updateSettings, useSettings, type Settings } from '../storage/settings';
import { Dialog } from './Dialog';

function Toggle({
  setting,
  label,
  hint,
}: {
  setting: keyof Pick<Settings, 'highContrast' | 'largeUi'>;
  label: string;
  hint: string;
}) {
  const settings = useSettings();
  const on = settings[setting];
  return (
    <button
      role="switch"
      aria-checked={on}
      className={`bx-switch${on ? ' is-on' : ''}`}
      onClick={() => updateSettings({ [setting]: !on })}
      data-setting={setting}
    >
      <span className="bx-switch__text">
        <span className="bx-switch__label">{label}</span>
        <span className="bx-switch__hint">{hint}</span>
      </span>
      <span className="bx-switch__track" aria-hidden="true">
        <span className="bx-switch__thumb" />
      </span>
    </button>
  );
}

/** High contrast, large UI, and a summary of read-aloud and keyboard controls. */
export function AccessibilityDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <Dialog title={t('a11y.title')} testId="accessibility-dialog" onClose={onClose}>
      <Toggle
        setting="highContrast"
        label={t('a11y.highContrast')}
        hint={t('a11y.highContrastHint')}
      />
      <Toggle setting="largeUi" label={t('a11y.largeUi')} hint={t('a11y.largeUiHint')} />
      <p className="bx-a11y__note">{t('a11y.readAloudHint')}</p>
      <h3 className="bx-a11y__heading">{t('a11y.keyboard')}</h3>
      <ul className="bx-a11y__keys">
        <li>{t('a11y.keys.tools')}</li>
        <li>{t('a11y.keys.pages')}</li>
        <li>{t('a11y.keys.search')}</li>
        <li>{t('a11y.keys.undo')}</li>
        <li>{t('a11y.keys.toolbar')}</li>
      </ul>
    </Dialog>
  );
}

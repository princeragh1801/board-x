import { useState } from 'react';
import { getLanguage, useT, type MessageKey } from '../i18n';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { ApiError } from './api';
import { enrolPanel, forgetPanelLink, type PanelLink } from './panelLink';

export const ERROR_TEXT: Record<string, MessageKey> = {
  offline: 'admin.error.offline',
  'bad-code': 'admin.error.badCode',
  'bad-login': 'admin.error.badLogin',
  'slow-down': 'admin.error.slowDown',
  'weak-password': 'admin.error.weakPassword',
  'bad-email': 'admin.error.badEmail',
  'school-exists': 'admin.error.schoolExists',
  'user-exists': 'admin.error.userExists',
  'no-seats': 'admin.error.noSeats',
  'wrong-kind': 'admin.error.wrongKind',
  expired: 'admin.error.expired',
  'in-the-past': 'admin.error.inThePast',
  forbidden: 'admin.error.forbidden',
};
export const errorText = (e: unknown): MessageKey =>
  ERROR_TEXT[e instanceof ApiError ? e.code : ''] ?? 'admin.error.other';

/** Connect this board to a school as one of its panels, or see and end that connection. */
export function SchoolConnectDialog({
  link,
  onClose,
}: {
  link: PanelLink | null;
  onClose: () => void;
}) {
  const t = useT();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await enrolPanel(code, name);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('admin.connectTitle')} testId="school-connect" onClose={onClose}>
      {link ? (
        <>
          <p data-testid="school-connected">
            <strong>{t('admin.connectedTo', { school: link.school })}</strong>
          </p>
          <p className="bx-share__help">{t('admin.panelName', { name: link.name })}</p>
          <p className="bx-share__help" data-testid="school-licence">
            {t(link.licensed ? 'admin.panelLicensed' : 'admin.panelUnlicensed')}
          </p>
          <p className="bx-share__help">
            {link.lastReport
              ? t('admin.lastReport', {
                  time: new Date(link.lastReport).toLocaleString(getLanguage(), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })
              : t('admin.notReported')}
          </p>
          <p className="bx-share__help">{t('admin.sharedCounts')}</p>
          <div className="bx-share__actions">
            <button className="bx-btn bx-btn--text" onClick={forgetPanelLink}>
              <Icon name="close" />
              {t('admin.disconnect')}
            </button>
          </div>
        </>
      ) : (
        <form
          className="bx-admin-form"
          onSubmit={(e) => {
            e.preventDefault();
            void connect();
          }}
        >
          <p className="bx-share__help">{t('admin.connectHelp')}</p>
          <p className="bx-share__help">{t('admin.sharedCounts')}</p>
          <label className="bx-field">
            <span>{t('admin.panelCode')}</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={8}
              required
              data-testid="school-code"
            />
          </label>
          <label className="bx-field">
            <span>{t('admin.panelNameLabel')}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('admin.panelNamePlaceholder')}
              maxLength={80}
              required
              data-testid="school-panel-name"
            />
          </label>
          {error && (
            <p className="bx-field__error" role="alert">
              {t(error)}
            </p>
          )}
          <div className="bx-share__actions">
            <button
              className="bx-btn bx-btn--primary"
              type="submit"
              disabled={busy || !code.trim() || !name.trim()}
              data-testid="school-connect-go"
            >
              <Icon name="join" />
              {t('admin.connect')}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

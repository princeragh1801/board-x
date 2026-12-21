import { useT } from '../i18n';
import { Dialog } from './Dialog';
import { Icon } from './icons';
import { QrCode, useSyncState } from './LiveBoard';
import type { SyncConnection } from '../sync/SyncConnection';
import { remoteLink, type RemotePairing } from '../remote/pairing';

/** Pair the teacher's phone: a QR code with the secret link, and whether the phone is there. */
export function RemoteDialog({
  pairing,
  sync,
  onRenew,
  onTurnOff,
  onClose,
}: {
  pairing: RemotePairing;
  sync: SyncConnection | null;
  onRenew: () => void;
  onTurnOff: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const state = useSyncState(sync);
  const connected = state.status === 'live' && state.others > 0;
  const link = remoteLink(pairing);
  return (
    <Dialog title={t('remote.title')} testId="remote-dialog" onClose={onClose}>
      <div className="bx-share">
        <QrCode text={link} label={t('remote.qr')} />
        <div className="bx-share__info">
          <p
            className={`bx-live-status ${connected ? 'is-live' : ''}`}
            role="status"
            data-testid="remote-status"
          >
            <span className="bx-live-dot" aria-hidden="true" />
            {t(connected ? 'remote.phoneConnected' : 'remote.waitingPhone')}
          </p>
          <p className="bx-share__help">{t('remote.help')}</p>
          <p className="bx-remote__private">{t('remote.private')}</p>
          <p className="bx-share__link" data-testid="remote-link">
            {link}
          </p>
          <div className="bx-share__actions">
            <button className="bx-btn bx-btn--text" onClick={onRenew}>
              <Icon name="restore" />
              {t('remote.newKey')}
            </button>
            <button className="bx-btn bx-btn--text bx-btn--danger" onClick={onTurnOff}>
              <Icon name="close" />
              {t('remote.turnOff')}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

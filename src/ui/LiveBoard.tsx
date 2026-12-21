import { useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import qrcode from 'qrcode-generator';
import { tp, useT } from '../i18n';
import { Dialog } from './Dialog';
import { Icon } from './icons';
import type { SyncConnection, SyncState } from '../sync/SyncConnection';
import { formatCode, joinLink, normalizeCode, type LiveRoom } from '../sync/room';

const NOT_CONNECTED: SyncState = { status: 'connecting', others: 0 };

export function useSyncState(sync: SyncConnection | null): SyncState {
  return useSyncExternalStore(
    (cb) => sync?.subscribe(cb) ?? (() => undefined),
    () => sync?.getState() ?? NOT_CONNECTED,
    () => NOT_CONNECTED,
  );
}

/** A QR code drawn as one SVG path, with the quiet zone phone cameras need around it. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    }
    return { size: n + 8, path: d };
  }, [text]);
  return (
    <svg
      className="bx-qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-testid="join-qr"
      data-text={text}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

function StatusLine({ state }: { state: SyncState }) {
  const t = useT();
  const text =
    state.status === 'live'
      ? state.others > 0
        ? tp('sync.others', state.others)
        : t('sync.waiting')
      : t(state.status === 'offline' ? 'sync.status.offline' : 'sync.status.connecting');
  return (
    <p className={`bx-live-status is-${state.status}`} role="status" data-testid="live-status">
      <span className="bx-live-dot" aria-hidden="true" />
      {text}
    </p>
  );
}

/** The host's view: QR code and code to join, who's here, and stop sharing. */
export function ShareDialog({
  room,
  sync,
  onStop,
  onClose,
  onCopied,
}: {
  room: LiveRoom;
  sync: SyncConnection | null;
  onStop: () => void;
  onClose: () => void;
  onCopied: () => void;
}) {
  const t = useT();
  const state = useSyncState(sync);
  const link = joinLink(room);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      onCopied();
    } catch {
      // No clipboard permission: the link is shown on screen to copy by hand.
    }
  };
  return (
    <Dialog title={t('sync.share.title')} testId="share-dialog" onClose={onClose}>
      <div className="bx-share">
        <QrCode text={link} label={t('sync.qr')} />
        <div className="bx-share__info">
          <p className="bx-share__label">{t('sync.code')}</p>
          <p className="bx-share__code" data-testid="join-code">
            {formatCode(room.code)}
          </p>
          <StatusLine state={state} />
          <p className="bx-share__help">{t('sync.share.help')}</p>
          <p className="bx-share__link" data-testid="join-link">
            {link}
          </p>
          <div className="bx-share__actions">
            <button className="bx-btn bx-btn--text" onClick={copy}>
              <Icon name="copy" />
              {t('sync.copyLink')}
            </button>
            <button className="bx-btn bx-btn--text bx-btn--danger" onClick={onStop}>
              <Icon name="close" />
              {t('sync.stop')}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** A student's view of the board they joined, with the way back to their own board. */
export function GuestDialog({
  room,
  sync,
  onLeave,
  onClose,
}: {
  room: LiveRoom;
  sync: SyncConnection | null;
  onLeave: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const state = useSyncState(sync);
  return (
    <Dialog
      title={t('sync.guest.title', { code: formatCode(room.code) })}
      testId="guest-dialog"
      onClose={onClose}
    >
      <StatusLine state={state} />
      <p className="bx-share__help">{t('sync.guest.help')}</p>
      <div className="bx-share__actions">
        <button className="bx-btn bx-btn--text bx-btn--danger" onClick={onLeave}>
          <Icon name="close" />
          {t('sync.leave')}
        </button>
      </div>
    </Dialog>
  );
}

/** Type a code to join a board shown on the panel. */
export function JoinDialog({
  onJoin,
  onClose,
}: {
  onJoin: (code: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = normalizeCode(value);
    if (code) onJoin(code);
    else setError(true);
  };
  return (
    <Dialog title={t('sync.join.title')} testId="join-dialog" onClose={onClose}>
      <form className="bx-join" onSubmit={submit} noValidate>
        <p className="bx-share__help">{t('sync.join.help')}</p>
        <label className="bx-field">
          {t('sync.join.field')}
          <input
            className="bx-join__input"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(false);
            }}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={9}
            aria-invalid={error}
            aria-describedby={error ? 'bx-join-error' : undefined}
            autoFocus
          />
        </label>
        {error && (
          <p id="bx-join-error" className="bx-join__error" role="alert">
            {t('sync.join.invalid')}
          </p>
        )}
        <button className="bx-btn bx-btn--primary" type="submit">
          <Icon name="join" />
          {t('sync.join.button')}
        </button>
      </form>
    </Dialog>
  );
}

/** Corner chip while the board is live: the code, how many others, and the connection. */
export function LiveBadge({
  room,
  sync,
  onOpen,
}: {
  room: LiveRoom;
  sync: SyncConnection | null;
  onOpen: () => void;
}) {
  const t = useT();
  const state = useSyncState(sync);
  const code = formatCode(room.code);
  return (
    <button
      className={`bx-live-badge bx-panel is-${state.status}`}
      onClick={onOpen}
      data-testid="live-badge"
      data-status={state.status}
      data-others={state.others}
    >
      <span className="bx-live-dot" aria-hidden="true" />
      <span>
        {state.status === 'offline'
          ? t('sync.badge.offline')
          : state.status === 'connecting'
            ? t('sync.status.connecting')
            : t('sync.status.live')}
      </span>
      <strong className="bx-live-badge__code">{code}</strong>
      {state.status === 'live' && state.others > 0 && (
        <span className="bx-live-badge__count">
          <Icon name="groups" />
          {state.others}
        </span>
      )}
      <span className="bx-sr-only">{t('sync.badge.open')}</span>
    </button>
  );
}

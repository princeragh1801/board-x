import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useT } from '../i18n';
import { Icon } from '../ui/icons';
import { useSyncState } from '../ui/LiveBoard';
import { persistToIndexedDb } from '../storage/persistence';
import { SyncConnection } from '../sync/SyncConnection';
import { RemoteChannel, type Thumb } from './RemoteChannel';
import { remoteRoom, type RemotePairing } from './pairing';
import { preparePhoto } from './photo';

type PhotoStatus = 'idle' | 'sending' | 'sent' | 'queued';

function useChannel(pairing: RemotePairing) {
  const [link, setLink] = useState<{ channel: RemoteChannel; sync: SyncConnection } | null>(null);
  useEffect(() => {
    const channel = new RemoteChannel();
    // Kept on the phone too: notes can be read and written with no signal.
    const persistence = persistToIndexedDb(channel.doc, `boardx-remote-${pairing.key}`);
    const sync = new SyncConnection(channel.doc, {
      code: remoteRoom(pairing.key),
      role: 'guest',
      server: pairing.server,
    });
    // The connection lives as long as this screen; React state just exposes it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLink({ channel, sync });
    return () => {
      sync.destroy();
      void persistence.destroy();
      setLink(null);
    };
  }, [pairing.key, pairing.server]);
  return link;
}

/** Re-render on every change to the channel; returns a counter that changes with it. */
function useChannelVersion(channel: RemoteChannel | null): number {
  const version = useRef(0);
  return useSyncExternalStore(
    (cb) =>
      channel?.onChange(() => {
        version.current += 1;
        cb();
      }) ?? (() => undefined),
    () => version.current,
  );
}

function useThumbUrl(thumb: Thumb | undefined): string | null {
  const url = useMemo(
    () =>
      thumb && thumb.png.length
        ? URL.createObjectURL(new Blob([thumb.png as BlobPart], { type: 'image/png' }))
        : null,
    [thumb],
  );
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

function PagePreview({ thumb, label }: { thumb: Thumb | undefined; label: string }) {
  const t = useT();
  const url = useThumbUrl(thumb);
  return (
    <div className="bx-remote__preview" data-testid="remote-preview">
      {url ? (
        <img src={url} alt={label} />
      ) : (
        <span className="bx-remote__blank">{thumb ? t('remote.blank') : label}</span>
      )}
    </div>
  );
}

function PageChip({
  thumb,
  n,
  current,
  onClick,
}: {
  thumb: Thumb | undefined;
  n: number;
  current: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const url = useThumbUrl(thumb);
  return (
    <button
      className={`bx-remote__chip ${current ? 'is-current' : ''}`}
      onClick={onClick}
      aria-label={t('remote.goto', { n })}
      aria-current={current ? 'page' : undefined}
    >
      {url ? <img src={url} alt="" /> : null}
      <span aria-hidden="true">{n}</span>
    </button>
  );
}

/** The teacher's phone: change pages, read private notes, send photos to the board. */
export function RemoteApp({ pairing }: { pairing: RemotePairing }) {
  const t = useT();
  const link = useChannel(pairing);
  const channel = link?.channel ?? null;
  useChannelVersion(channel);
  const state = useSyncState(link?.sync ?? null);
  const boardHere = state.status === 'live' && state.others > 0;
  const info = channel?.boardInfo() ?? null;
  const index = info ? info.pages.indexOf(info.current) : -1;
  const current = info && index >= 0 ? info.current : null;

  // The note being typed is kept locally while typing; it is saved after a short pause.
  const [draft, setDraft] = useState<{ page: string; text: string } | null>(null);
  const noteText =
    draft && draft.page === current ? draft.text : current ? channel!.note(current) : '';
  useEffect(() => {
    if (!draft || !channel) return;
    const id = setTimeout(() => channel.setNote(draft.page, draft.text), 300);
    return () => clearTimeout(id);
  }, [draft, channel]);

  const go = (pageId: string | undefined) => {
    if (!channel || !pageId) return;
    if (draft) channel.setNote(draft.page, draft.text);
    setDraft(null);
    channel.requestPage(pageId);
  };

  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<PhotoStatus>('idle');
  const sendPhotos = async (files: File[]) => {
    if (!channel || !files.length) return;
    setPhoto('sending');
    for (const file of files) channel.sendPhoto(await preparePhoto(file));
    setPhoto(boardHere ? 'sent' : 'queued');
  };
  useEffect(() => {
    if (photo !== 'sent') return;
    const id = setTimeout(() => setPhoto('idle'), 3000);
    return () => clearTimeout(id);
  }, [photo]);
  const photoMessage =
    photo === 'sending'
      ? t('remote.sending')
      : photo === 'sent' || (photo === 'queued' && channel?.pendingPhotos() === 0)
        ? t('remote.sent')
        : photo === 'queued'
          ? t('remote.queued')
          : '';

  const status = boardHere
    ? t('remote.boardConnected')
    : state.status === 'offline'
      ? t('sync.badge.offline')
      : state.status === 'connecting'
        ? t('sync.status.connecting')
        : t('remote.boardMissing');

  return (
    <main className="bx-remote" data-testid="remote-app">
      <header className="bx-remote__bar">
        <p
          className={`bx-live-status ${boardHere ? 'is-live' : `is-${state.status}`}`}
          role="status"
          data-testid="remote-board-status"
          data-connected={boardHere}
        >
          <span className="bx-live-dot" aria-hidden="true" />
          {status}
        </p>
      </header>

      {info && current ? (
        <>
          <h1 className="bx-remote__page" data-testid="remote-page">
            {t('remote.page', { n: index + 1, total: info.pages.length })}
          </h1>
          <PagePreview
            thumb={channel!.thumb(current)}
            label={t('remote.preview', { n: index + 1 })}
          />
          <div className="bx-remote__nav">
            <button
              className="bx-btn bx-remote__navbtn"
              onClick={() => go(info.pages[index - 1])}
              disabled={index <= 0}
            >
              <Icon name="chevronLeft" />
              {t('remote.prev')}
            </button>
            <button
              className="bx-btn bx-remote__navbtn"
              onClick={() => go(info.pages[index + 1])}
              disabled={index >= info.pages.length - 1}
            >
              {t('remote.next')}
              <Icon name="chevronRight" />
            </button>
          </div>
          <div className="bx-remote__chips" role="list">
            {info.pages.map((id, i) => (
              <span role="listitem" key={id}>
                <PageChip
                  thumb={channel!.thumb(id)}
                  n={i + 1}
                  current={id === current}
                  onClick={() => go(id)}
                />
              </span>
            ))}
          </div>
          <label className="bx-field bx-remote__notes">
            {t('remote.notes')}
            <textarea
              value={noteText}
              rows={5}
              onChange={(e) => setDraft({ page: current, text: e.target.value })}
              data-testid="remote-notes"
            />
          </label>
          <p className="bx-share__help">{t('remote.notesHint')}</p>
        </>
      ) : (
        <p className="bx-share__help" data-testid="remote-waiting">
          {t('remote.boardMissing')}
        </p>
      )}

      <button
        className="bx-btn bx-btn--primary bx-remote__photo"
        onClick={() => fileRef.current?.click()}
        disabled={!channel}
      >
        <Icon name="image" />
        {t('remote.sendPhoto')}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="remote-photo-input"
        onChange={(e) => {
          void sendPhotos(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {photoMessage && (
        <p className="bx-remote__photo-status" role="status" data-testid="remote-photo-status">
          {photoMessage}
        </p>
      )}
    </main>
  );
}

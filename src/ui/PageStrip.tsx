import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { BoardSession } from '../board/BoardSession';
import { ThumbnailCache } from '../board/ThumbnailCache';
import { useT } from '../i18n';
import { Icon } from './icons';

interface Props {
  session: BoardSession;
}

/** Page navigation bar plus an expandable strip of page thumbnails. */
export function PageStrip({ session }: Props) {
  const t = useT();
  const state = useSyncExternalStore(
    (cb) => session.subscribe(cb),
    () => session.getState(),
  );
  const [open, setOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const cache = useMemo(() => new ThumbnailCache(session.store, session.engine), [session]);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    const off = cache.onUpdate(() => setTick((n) => n + 1));
    const offStore = session.store.observeAllPages(() => setTick((n) => n + 1));
    return () => {
      off();
      offStore();
      // Free the rendered images while the strip is closed; they are re-rendered on demand.
      cache.dispose();
    };
  }, [open, session, cache]);

  const total = state.pageIds.length;
  const current = state.currentIndex + 1;

  return (
    <div className="bx-pages" data-testid="page-bar">
      {open && (
        <div className="bx-pages__strip" role="list" aria-label={t('pages.strip')}>
          {state.pageIds.map((id, i) => (
            <PageThumb
              key={id}
              index={i}
              total={total}
              active={id === state.currentPageId}
              getUrl={() => cache.get(id)}
              menuOpen={menuFor === id}
              onOpen={() => {
                setMenuFor(null);
                session.goToPage(id);
              }}
              onMenu={() => setMenuFor(menuFor === id ? null : id)}
              onDuplicate={() => {
                setMenuFor(null);
                session.duplicatePage(id);
              }}
              onDelete={() => {
                setMenuFor(null);
                session.deletePage(id);
              }}
              onMove={(delta) => session.movePage(id, i + delta)}
            />
          ))}
        </div>
      )}
      <div className="bx-pages__bar bx-panel">
        <button
          className="bx-btn"
          onClick={() => session.previousPage()}
          disabled={current <= 1}
          aria-label={t('pages.previous')}
          title={t('pages.previous')}
        >
          <Icon name="chevronLeft" />
        </button>
        <span className="bx-pages__counter" data-testid="page-counter" aria-live="polite">
          <span aria-hidden="true">
            {current} / {total}
          </span>
          <span className="bx-sr-only">{t('pages.counter', { current, total })}</span>
        </span>
        <button
          className="bx-btn"
          onClick={() => session.nextPage()}
          disabled={current >= total}
          aria-label={t('pages.next')}
          title={t('pages.next')}
        >
          <Icon name="chevronRight" />
        </button>
        <button
          className="bx-btn"
          onClick={() => session.addPage()}
          aria-label={t('pages.add')}
          title={t('pages.add')}
          data-testid="add-page"
        >
          <Icon name="plus" />
        </button>
        <button
          className="bx-btn"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? t('pages.hide') : t('pages.show')}
          title={open ? t('pages.hide') : t('pages.show')}
          data-testid="toggle-pages"
        >
          <Icon name={open ? 'chevronDown' : 'pages'} />
        </button>
      </div>
    </div>
  );
}

interface ThumbProps {
  index: number;
  total: number;
  active: boolean;
  getUrl: () => string | null;
  menuOpen: boolean;
  onOpen: () => void;
  onMenu: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
}

function useVisible(ref: React.RefObject<HTMLElement | null>): boolean {
  const supported = typeof IntersectionObserver !== 'undefined';
  const [visible, setVisible] = useState(!supported);
  useEffect(() => {
    const el = ref.current;
    if (!supported || !el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '0px 200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, supported]);
  return visible;
}

function PageThumb(p: ThumbProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const n = p.index + 1;
  const visible = useVisible(ref);
  // Only render thumbnails the user can see, so long boards stay fast.
  const url = visible ? p.getUrl() : null;

  useEffect(() => {
    if (p.active) ref.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [p.active]);

  return (
    <div
      ref={ref}
      className={`bx-thumb${p.active ? ' is-active' : ''}`}
      role="listitem"
      data-testid="page-thumb"
    >
      <button
        className="bx-thumb__img"
        onClick={p.onOpen}
        aria-label={t('pages.thumbnail', { n })}
        aria-current={p.active ? 'page' : undefined}
        onContextMenu={(e) => {
          e.preventDefault();
          p.onMenu();
        }}
      >
        {url ? <img src={url} alt="" draggable={false} /> : null}
        <span className="bx-thumb__num">{n}</span>
      </button>
      <button
        className="bx-btn bx-thumb__more"
        onClick={p.onMenu}
        aria-label={t('pages.actions', { n })}
        aria-expanded={p.menuOpen}
        data-testid="page-thumb-menu"
      >
        <Icon name="more" />
      </button>
      {p.menuOpen && (
        <div className="bx-menu bx-panel" role="menu">
          <button role="menuitem" className="bx-menu__item" onClick={p.onDuplicate}>
            <Icon name="copy" /> {t('pages.duplicate')}
          </button>
          <button
            role="menuitem"
            className="bx-menu__item"
            onClick={() => p.onMove(-1)}
            disabled={p.index === 0}
          >
            <Icon name="arrowLeft" /> {t('pages.moveEarlier')}
          </button>
          <button
            role="menuitem"
            className="bx-menu__item"
            onClick={() => p.onMove(1)}
            disabled={p.index === p.total - 1}
          >
            <Icon name="arrowRight" /> {t('pages.moveLater')}
          </button>
          <button role="menuitem" className="bx-menu__item is-danger" onClick={p.onDelete}>
            <Icon name="trash" /> {t('pages.delete')}
          </button>
        </div>
      )}
    </div>
  );
}

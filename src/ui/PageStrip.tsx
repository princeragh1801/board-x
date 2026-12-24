import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { BoardSession } from '../board/BoardSession';
import { ThumbnailCache } from '../board/ThumbnailCache';
import { useT } from '../i18n';
import { createPortal } from 'react-dom';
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
  const [showDeleted, setShowDeleted] = useState(false);
  // Recomputed on every page-list change (the session re-renders us).
  const deleted = open ? session.store.deletedPageIds() : [];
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
      {open && showDeleted && deleted.length > 0 && (
        <DeletedPages
          ids={deleted}
          getUrl={(id) => cache.get(id)}
          onRestore={(id) => {
            session.restorePage(id);
            if (deleted.length <= 1) setShowDeleted(false);
          }}
          onRestoreAll={() => {
            session.restorePages(deleted);
            setShowDeleted(false);
          }}
          onClose={() => setShowDeleted(false)}
        />
      )}
      {open && (
        <div className="bx-pages__strip">
          <div className="bx-pages__list" role="list" aria-label={t('pages.strip')}>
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
                onDeleteOthers={() => {
                  setMenuFor(null);
                  session.deleteOtherPages(id);
                }}
                onMove={(delta) => session.movePage(id, i + delta)}
              />
            ))}
          </div>
          {deleted.length > 0 && (
            <button
              className="bx-btn bx-pages__deleted"
              onClick={() => setShowDeleted((v) => !v)}
              aria-expanded={showDeleted}
              data-testid="recently-deleted"
            >
              <Icon name="restore" />
              <span>{t('pages.recentlyDeleted', { n: deleted.length })}</span>
            </button>
          )}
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

function DeletedPages({
  ids,
  getUrl,
  onRestore,
  onRestoreAll,
  onClose,
}: {
  ids: string[];
  getUrl: (id: string) => string | null;
  onRestore: (id: string) => void;
  onRestoreAll: () => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <section
      className="bx-deleted bx-panel"
      aria-label={t('pages.recentlyDeletedTitle')}
      data-testid="deleted-pages"
    >
      <header className="bx-deleted__head">
        <h2>{t('pages.recentlyDeletedTitle')}</h2>
        <button className="bx-btn" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="close" />
        </button>
      </header>
      <p className="bx-deleted__hint">{t('pages.recentlyDeletedHint')}</p>
      {ids.length > 1 && (
        <button
          className="bx-btn bx-btn--primary bx-deleted__all"
          onClick={onRestoreAll}
          data-testid="restore-all-pages"
        >
          <Icon name="restore" /> {t('pages.restoreAll', { n: ids.length })}
        </button>
      )}
      <ul className="bx-deleted__list">
        {ids.map((id) => {
          const url = getUrl(id);
          return (
            <li key={id} className="bx-deleted__item">
              <span className="bx-thumb__img" aria-hidden="true">
                {url ? <img src={url} alt="" /> : null}
              </span>
              <button className="bx-btn bx-deleted__restore" onClick={() => onRestore(id)}>
                <Icon name="restore" /> {t('pages.restore')}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Menu above its anchor, rendered into <body> so the scrolling strip can't clip it, and kept
 * inside the viewport.
 */
function AnchoredMenu({
  anchor,
  children,
}: {
  anchor: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const m = ref.current?.getBoundingClientRect();
    if (!a || !m) return;
    setPos({
      left: Math.max(8, Math.min(a.left, window.innerWidth - m.width - 8)),
      top: Math.max(8, a.top - m.height - 6),
    });
  }, [anchor]);
  return createPortal(
    <div
      ref={ref}
      className="bx-menu bx-panel bx-menu--floating"
      role="menu"
      style={pos ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {children}
    </div>,
    document.body,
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
  onDeleteOthers: () => void;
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
        <AnchoredMenu anchor={ref}>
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
          <button
            role="menuitem"
            className="bx-menu__item is-danger"
            onClick={p.onDeleteOthers}
            disabled={p.total <= 1}
            data-testid="delete-other-pages"
          >
            <Icon name="trash" /> {t('pages.deleteOthers')}
          </button>
        </AnchoredMenu>
      )}
    </div>
  );
}

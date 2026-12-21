import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { CanvasEngine } from '../../canvas/types';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { InkLatencyProbe, type LatencyStats } from './inkLatency';

/** Gate 1 target: pen-down to pixel under 30 ms. */
export const TARGET_MS = 30;

/**
 * "Ink latency test": write on the board with the pen and see how quickly ink appears (median and
 * 95th percentile). Results can be copied to share from a real panel.
 */
export function InkLatencyPanel({
  engine,
  onClose,
}: {
  engine: CanvasEngine;
  onClose: () => void;
}) {
  const t = useT();
  const probe = useMemo(() => {
    const target = engine.getInputElement() ?? document.body;
    // Any visible ink counts, including the wet-ink overlay: it's what the user sees.
    const root = target.closest('.board-root') ?? document.body;
    return new InkLatencyProbe(target, () =>
      Array.from(root.querySelectorAll('canvas')).filter(
        (c) => c.dataset.testid !== 'magnifier-lens',
      ),
    );
  }, [engine]);
  useEffect(() => {
    probe.start();
    return () => probe.stop();
  }, [probe]);
  const report = useSyncExternalStore(
    (cb) => probe.subscribe(cb),
    () => JSON.stringify(probe.report(), (k, v) => (k === 'at' ? undefined : v)),
  );
  const { down, move } = JSON.parse(report) as { down: LatencyStats; move: LatencyStats };
  const ok = move.count > 0 && move.median < TARGET_MS;

  const row = (label: string, s: LatencyStats) => (
    <tr>
      <th scope="row">{label}</th>
      <td>{s.count}</td>
      <td>{s.count ? `${s.median} ms` : '–'}</td>
      <td>{s.count ? `${s.p95} ms` : '–'}</td>
    </tr>
  );

  return (
    <section
      className="bx-latency bx-panel"
      role="dialog"
      aria-label={t('latency.title')}
      data-testid="latency-panel"
      data-report={report}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="bx-dialog__head">
        <h2>{t('latency.title')}</h2>
        <button className="bx-btn" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="close" />
        </button>
      </header>
      <p className="bx-muted">{t('latency.hint', { target: TARGET_MS })}</p>
      <table className="bx-latency__table">
        <thead>
          <tr>
            <th scope="col">{t('latency.kind')}</th>
            <th scope="col">{t('latency.samples')}</th>
            <th scope="col">{t('latency.median')}</th>
            <th scope="col">{t('latency.p95')}</th>
          </tr>
        </thead>
        <tbody>
          {row(t('latency.penDown'), down)}
          {row(t('latency.penMove'), move)}
        </tbody>
      </table>
      {move.count > 0 && (
        <p className={ok ? 'bx-latency__ok' : 'bx-latency__slow'} aria-live="polite">
          {t(ok ? 'latency.ok' : 'latency.slow', { target: TARGET_MS })}
        </p>
      )}
      <div className="bx-row">
        <button className="bx-btn bx-btn--text" onClick={() => probe.reset()}>
          {t('latency.reset')}
        </button>
        <button
          className="bx-btn bx-btn--text"
          onClick={() =>
            void navigator.clipboard?.writeText(JSON.stringify(probe.report(), null, 2))
          }
        >
          <Icon name="copy" />
          {t('latency.copy')}
        </button>
      </div>
    </section>
  );
}

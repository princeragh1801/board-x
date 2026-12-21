import { tp, useT } from '../i18n';
import type { FileImportState } from './useFileImport';

/** Drop target hint, import progress and the import result. */
export function ImportStatus({ dragging, progress, result }: FileImportState) {
  const t = useT();
  return (
    <>
      {dragging && (
        <div className="bx-dropzone" data-testid="drop-zone">
          <p>{t('import.dropHere')}</p>
        </div>
      )}
      {progress && (
        <div className="bx-import bx-panel" role="status" data-testid="import-progress">
          <strong>{t('import.working', { name: progress.fileName })}</strong>
          {progress.total > 1 && (
            <>
              <span>{t('import.page', { done: progress.done, total: progress.total })}</span>
              <progress max={progress.total} value={progress.done} />
            </>
          )}
        </div>
      )}
      {!progress && result && (
        <div className="bx-import bx-panel" role="status" data-testid="import-result">
          {result.opened && <span>{t('import.opened', { name: result.opened })}</span>}
          {result.pages > 0 && <span>{tp('import.pages', result.pages)}</span>}
          {result.images > 0 && <span>{tp('import.images', result.images)}</span>}
          {result.failed.length > 0 && (
            <span className="is-error">
              {t('import.failed', { names: result.failed.join(', ') })}
            </span>
          )}
          {result.unsupported.length > 0 && (
            <span className="is-error">
              {t('import.unsupported', { names: result.unsupported.join(', ') })}
            </span>
          )}
        </div>
      )}
    </>
  );
}

import { useT, type MessageKey } from '../i18n';
import type { GestureUiState } from './useGestures';

const TOAST_LABEL: Record<string, MessageKey> = {
  'swipe-next': 'gesture.nextPage',
  'swipe-previous': 'gesture.previousPage',
  pen: 'gesture.pen',
  highlighter: 'gesture.highlighter',
};

/** Shows what a gesture did: the palm eraser circle and a short "recognised" label. */
export function GestureFeedback({ palm, toast }: Pick<GestureUiState, 'palm' | 'toast'>) {
  const t = useT();
  return (
    <>
      {palm && (
        <div
          className="bx-palm"
          data-testid="palm-eraser"
          style={{
            left: palm.x - palm.radius,
            top: palm.y - palm.radius,
            width: palm.radius * 2,
            height: palm.radius * 2,
          }}
        />
      )}
      {toast && TOAST_LABEL[toast.what] && (
        <div key={toast.key} className="bx-toast" role="status" data-testid="gesture-toast">
          {t(TOAST_LABEL[toast.what])}
        </div>
      )}
    </>
  );
}

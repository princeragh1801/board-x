import { useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { BOARD_COLORS } from './boardColor';

/** Pick the board's colour: a tap changes it straight away. */
export function BoardColorDialog({
  current,
  onPick,
  onClose,
}: {
  current: string;
  onPick: (color: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog title={t('tool.boardColor')} testId="board-color" onClose={onClose}>
      <div className="bx-boardcolor" role="group" aria-label={t('tool.boardColor')}>
        {BOARD_COLORS.map((c) => (
          <button
            key={c.color}
            className="bx-btn bx-boardcolor__item"
            aria-pressed={current === c.color}
            onClick={() => onPick(c.color)}
            data-color={c.color}
          >
            <span className="bx-boardcolor__swatch" style={{ background: c.color }} />
            <span>{t(c.label)}</span>
          </button>
        ))}
      </div>
      <p className="bx-share__help">{t('boardColor.help')}</p>
    </Dialog>
  );
}

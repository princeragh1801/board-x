import { useState } from 'react';
import { useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { downloadBlob } from '../export/download';
import { useClassLists } from '../classroom/ClassListPicker';
import { MAX_CARDS } from './marker';
import { buildCardsPdf, cardCount, renderLabelWithCanvas, saveRoster } from './printCards';

const NUMBERS_ONLY = '';

/** Print a set of answer cards, named from a class list or just numbered. */
export function PrintCardsDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { lists, current } = useClassLists();
  const [listId, setListId] = useState<string>(current?.id ?? NUMBERS_ONLY);
  const [count, setCount] = useState(40);
  const [busy, setBusy] = useState(false);
  const list = lists.find((l) => l.id === listId);
  const names = list ? list.names.slice(0, MAX_CARDS) : [];
  const n = cardCount({ names, count });

  const download = async () => {
    setBusy(true);
    try {
      const pdf = await buildCardsPdf({
        names,
        count,
        cardLabel: (id) => t('cards.cardN', { n: id }),
        renderLabel: renderLabelWithCanvas,
      });
      saveRoster(names);
      downloadBlob(
        new Blob([pdf as BlobPart], { type: 'application/pdf' }),
        `${t('cards.fileName')}.pdf`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('cards.printTitle')} testId="print-cards" onClose={onClose}>
      <p className="bx-share__help">{t('cards.printHelp')}</p>
      <label className="bx-field">
        {t('classroom.classList')}
        <select value={listId} onChange={(e) => setListId(e.target.value)}>
          <option value={NUMBERS_ONLY}>{t('cards.numbersOnly')}</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {!list && (
        <label className="bx-field">
          {t('cards.howMany')}
          <input
            type="number"
            min={1}
            max={MAX_CARDS}
            value={count}
            onChange={(e) =>
              setCount(Math.max(1, Math.min(MAX_CARDS, Number(e.target.value) || 1)))
            }
          />
        </label>
      )}
      {list && list.names.length > MAX_CARDS && (
        <p className="bx-share__help">{t('cards.tooMany', { max: MAX_CARDS })}</p>
      )}
      <div className="bx-share__actions">
        <button
          className="bx-btn bx-btn--primary"
          onClick={download}
          disabled={busy}
          data-testid="print-cards-download"
        >
          <Icon name="save" />
          {t('cards.download', { n })}
        </button>
      </div>
    </Dialog>
  );
}

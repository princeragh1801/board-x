import { useMemo } from 'react';
import { useT } from '../../i18n';
import type { ClassChannel } from '../quiz/ClassChannel';
import { useChanges } from '../quiz/hooks';
import { CardScanner } from './CardScanner';
import { loadRoster } from './printCards';
import type { Answer } from './marker';

/** Answers from cards are stored under this prefix plus the card number. */
export const CARD_PREFIX = 'card-';
/** Checklist size when no named cards were printed on this device. */
export const DEFAULT_CLASS_SIZE = 30;

/** Card numbers that already answered, from the answer map's keys. */
export function scannedCardIds(answerKeys: Iterable<string>): Set<number> {
  const ids = new Set<number>();
  for (const key of answerKeys) {
    if (!key.startsWith(CARD_PREFIX)) continue;
    const n = Number(key.slice(CARD_PREFIX.length));
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return ids;
}

/** Count one card as an answer to the running question; false if it isn't a valid choice. */
export function submitCard(
  channel: ClassChannel,
  id: number,
  answer: Answer,
  name: string,
  at = Date.now(),
): boolean {
  return channel.submit(CARD_PREFIX + id, { name, at, choice: answer });
}

/** The camera scanner connected to the running question: each card read counts as an answer. */
export function CardScanSession({
  channel,
  onClose,
}: {
  channel: ClassChannel;
  onClose: () => void;
}) {
  const t = useT();
  useChanges(channel);
  const roster = useMemo(() => loadRoster(), []);
  const activity = channel.activity();
  const scanned = scannedCardIds(activity ? Object.keys(channel.answers(activity.id)) : []);
  const total = Math.max(roster.length || DEFAULT_CLASS_SIZE, ...scanned);
  const onScan = (id: number, answer: Answer) => {
    return submitCard(channel, id, answer, roster[id - 1] || t('cards.cardN', { n: id }));
  };
  return (
    <CardScanner
      scannedIds={scanned}
      total={total}
      roster={roster}
      onScan={onScan}
      onClose={onClose}
    />
  );
}

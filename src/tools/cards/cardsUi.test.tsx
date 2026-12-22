import { act, render, screen } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { ClassChannel } from '../quiz/ClassChannel';
import { CardScanSession, scannedCardIds, submitCard } from './CardScanSession';
import { buildCardsPdf, cardCount, loadRoster, saveRoster } from './printCards';
import { MAX_CARDS } from './marker';

describe('printed answer cards', () => {
  it('prints one A4 page per student, or the chosen count', async () => {
    const pdf = await buildCardsPdf({
      names: ['Asha', 'Ravi', 'Meera'],
      count: 40,
      cardLabel: (n) => `Card ${n}`,
    });
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPage(0).getWidth()).toBeCloseTo(595.3, 0);
    expect(doc.getPage(0).getHeight()).toBeCloseTo(841.9, 0);
    const numbered = await PDFDocument.load(
      await buildCardsPdf({ names: [], count: 5, cardLabel: String }),
    );
    expect(numbered.getPageCount()).toBe(5);
  });

  it('keeps the count within the codebook', () => {
    expect(cardCount({ names: [], count: 0 })).toBe(1);
    expect(cardCount({ names: [], count: 500 })).toBe(MAX_CARDS);
    expect(cardCount({ names: ['a', 'b'], count: 40 })).toBe(2);
  });

  it('remembers which names were printed on which card', () => {
    saveRoster(['Asha', 'Ravi']);
    expect(loadRoster()).toEqual(['Asha', 'Ravi']);
    localStorage.removeItem('boardx.cardRoster');
    expect(loadRoster()).toEqual([]);
  });
});

describe('scanning cards into a question', () => {
  it('reads card numbers from answer keys', () => {
    expect([...scannedCardIds(['card-3', 'card-12', 'phone-abc', 'card-x', 'card-0'])]).toEqual([
      3, 12,
    ]);
  });

  it('counts a card once (a later scan changes its answer) and refuses letters that are not choices', () => {
    const channel = new ClassChannel();
    channel.start({ kind: 'mcq', question: 'Q', options: ['a', 'b', 'c'], correct: 1 });
    const id = channel.activity()!.id;
    expect(submitCard(channel, 4, 1, 'Card 4')).toBe(true);
    expect(submitCard(channel, 4, 2, 'Card 4')).toBe(true);
    expect(submitCard(channel, 5, 3, 'Card 5')).toBe(false); // D, but only 3 choices
    expect(Object.keys(channel.answers(id))).toEqual(['card-4']);
    expect(channel.answerOf(id, 'card-4')?.choice).toBe(2);
    channel.close();
    expect(submitCard(channel, 6, 0, 'Card 6')).toBe(false);
  });

  it('shows the checklist and falls back to photo scanning without a camera', async () => {
    saveRoster(['Asha', 'Ravi', 'Meera']);
    const channel = new ClassChannel();
    channel.start({ kind: 'mcq', question: 'Q', options: ['a', 'b'], correct: 0 });
    render(<CardScanSession channel={channel} onClose={() => undefined} />);
    expect(await screen.findByText(/No camera available/)).toBeInTheDocument();
    expect(screen.getAllByTestId('scan-chip')).toHaveLength(3);
    expect(screen.getByTestId('scan-count')).toHaveTextContent('0 of 3 cards read');
    act(() => void submitCard(channel, 2, 0, 'Ravi'));
    expect(screen.getByTestId('scan-count')).toHaveTextContent('1 of 3 cards read');
    expect(screen.getAllByTestId('scan-chip')[1]).toHaveAttribute('data-done', 'true');
    expect(screen.getByRole('button', { name: 'Scan a photo' })).toBeInTheDocument();
    localStorage.removeItem('boardx.cardRoster');
  });
});

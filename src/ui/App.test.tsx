import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import { App } from './App';

vi.mock('../canvas', () => ({
  BoardCanvas: () => <div data-testid="board-canvas" />,
}));

test('renders the board root with the canvas', () => {
  render(<App />);
  expect(screen.getByTestId('board-root')).toBeInTheDocument();
  expect(screen.getByTestId('board-canvas')).toBeInTheDocument();
});

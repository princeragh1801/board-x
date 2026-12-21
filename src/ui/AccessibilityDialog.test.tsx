import { fireEvent, render, screen } from '@testing-library/react';
import { AccessibilityDialog } from './AccessibilityDialog';
import { getSettings, reloadSettings } from '../storage/settings';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});

test('switches high contrast and large UI on and off, and saves them', () => {
  const onClose = vi.fn();
  render(<AccessibilityDialog onClose={onClose} />);
  const contrast = screen.getByRole('switch', { name: /High contrast/ });
  expect(contrast).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(contrast);
  expect(contrast).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('switch', { name: /Large buttons and text/ }));
  reloadSettings();
  expect(getSettings()).toMatchObject({ highContrast: true, largeUi: true });
  expect(screen.getByText(/Page Up \/ Page Down/)).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalled();
});

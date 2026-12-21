import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  applyUpdate,
  getPwaState,
  promptInstall,
  pwaEvents,
  resetPwaState,
  watchInstall,
} from './pwaState';
import { AppStatus } from '../ui/AppStatus';

beforeEach(resetPwaState);

test('an install offer from the browser can be shown later from More', async () => {
  const target = new EventTarget() as unknown as Window;
  watchInstall(target);
  expect(await promptInstall()).toBe(false);

  const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(async () => undefined),
    userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  });
  target.dispatchEvent(offer);
  expect(offer.defaultPrevented).toBe(true);
  expect(getPwaState().canInstall).toBe(true);

  expect(await promptInstall()).toBe(true);
  expect(offer.prompt).toHaveBeenCalled();
  expect(getPwaState()).toMatchObject({ canInstall: false, installed: true });
});

test('a waiting update is applied only when the user chooses "Update now"', async () => {
  const update = vi.fn(async () => undefined);
  render(<AppStatus />);
  act(() => pwaEvents.needRefresh(update));
  expect(screen.getByText('A new version of BoardX is ready')).toBeInTheDocument();
  expect(update).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Update now' })));
  expect(update).toHaveBeenCalled();
  expect(screen.queryByTestId('update-ready')).not.toBeInTheDocument();
});

test('"Later" hides the update banner; "ready offline" shows briefly', () => {
  vi.useFakeTimers();
  render(<AppStatus />);
  act(() => pwaEvents.needRefresh(async () => undefined));
  fireEvent.click(screen.getByRole('button', { name: 'Later' }));
  expect(screen.queryByTestId('update-ready')).not.toBeInTheDocument();
  act(() => pwaEvents.offlineReady());
  expect(screen.getByText('Ready to work offline')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(4000));
  expect(screen.queryByTestId('offline-ready')).not.toBeInTheDocument();
  vi.useRealTimers();
  void applyUpdate();
});

test('inside the Android or Windows app the board counts as installed', () => {
  const w = window as unknown as { __TAURI_INTERNALS__?: unknown };
  w.__TAURI_INTERNALS__ = {};
  try {
    watchInstall(new EventTarget() as unknown as Window);
    expect(getPwaState().installed).toBe(true);
  } finally {
    delete w.__TAURI_INTERNALS__;
  }
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { JoinDialog, LiveBadge, ShareDialog } from './LiveBoard';
import type { SyncConnection, SyncState } from '../sync/SyncConnection';

/** A stand-in for the connection: lets a test change its state. */
function fakeSync(initial: SyncState) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    conn: {
      getState: () => state,
      subscribe: (cb: () => void) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
    } as unknown as SyncConnection,
    set(next: SyncState) {
      state = next;
      listeners.forEach((l) => l());
    },
  };
}

const room = { code: 'K7P4QX', role: 'host' as const, server: 'ws://localhost:1234' };

test('sharing shows a big code, a QR code for the join link and who is here', () => {
  const sync = fakeSync({ status: 'live', others: 0 });
  render(
    <ShareDialog
      room={room}
      sync={sync.conn}
      onStop={vi.fn()}
      onClose={vi.fn()}
      onCopied={vi.fn()}
    />,
  );
  expect(screen.getByTestId('join-code')).toHaveTextContent('K7P 4QX');
  const qr = screen.getByRole('img', { name: 'QR code to join this board' });
  expect(qr.getAttribute('data-text')).toContain('join=K7P4QX');
  expect(screen.getByTestId('live-status')).toHaveTextContent('Waiting for others to join');
  act(() => sync.set({ status: 'live', others: 3 }));
  expect(screen.getByTestId('live-status')).toHaveTextContent('3 other devices on this board');
  act(() => sync.set({ status: 'offline', others: 0 }));
  expect(screen.getByTestId('live-status')).toHaveTextContent(/Offline: your changes are kept/);
});

test('stop sharing is one tap', () => {
  const onStop = vi.fn();
  render(
    <ShareDialog room={room} sync={null} onStop={onStop} onClose={vi.fn()} onCopied={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
  expect(onStop).toHaveBeenCalled();
});

test('joining accepts a typed code in any case and explains a wrong one', () => {
  const onJoin = vi.fn();
  render(<JoinDialog onJoin={onJoin} onClose={vi.fn()} />);
  const input = screen.getByRole('textbox', { name: 'Board code' });
  fireEvent.change(input, { target: { value: 'k7p4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Join' }));
  expect(screen.getByRole('alert')).toHaveTextContent('A code has 6 letters and numbers');
  expect(onJoin).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: 'k7p 4qx' } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Join' }));
  expect(onJoin).toHaveBeenCalledWith('K7P4QX');
});

test('the corner badge shows the code, the connection and how many joined', () => {
  const sync = fakeSync({ status: 'connecting', others: 0 });
  const onOpen = vi.fn();
  render(<LiveBadge room={room} sync={sync.conn} onOpen={onOpen} />);
  const badge = screen.getByTestId('live-badge');
  expect(badge).toHaveTextContent('Connecting…');
  act(() => sync.set({ status: 'live', others: 2 }));
  expect(badge).toHaveTextContent('Live');
  expect(badge).toHaveTextContent('K7P 4QX');
  expect(badge).toHaveTextContent('2');
  act(() => sync.set({ status: 'offline', others: 0 }));
  expect(badge).toHaveTextContent('Reconnecting…');
  fireEvent.click(badge);
  expect(onOpen).toHaveBeenCalled();
});

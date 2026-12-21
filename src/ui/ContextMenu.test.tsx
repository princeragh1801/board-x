import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContextMenu } from './ContextMenu';

test('menu items run and close the menu; disabled items do nothing', async () => {
  const onClose = vi.fn();
  const undo = vi.fn();
  const del = vi.fn();
  render(
    <ContextMenu
      x={10}
      y={10}
      onClose={onClose}
      items={[
        { id: 'undo', label: 'tool.undo', icon: 'undo', onSelect: undo },
        { id: 'del', label: 'menu.deleteSelected', icon: 'trash', disabled: true, onSelect: del },
      ]}
    />,
  );
  const user = userEvent.setup();
  expect(screen.getByRole('menuitem', { name: 'Undo' })).toHaveFocus();
  await user.click(screen.getByRole('menuitem', { name: 'Delete selected' }));
  expect(del).not.toHaveBeenCalled();
  await user.click(screen.getByRole('menuitem', { name: 'Undo' }));
  expect(undo).toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});

test('Escape closes the menu', async () => {
  const onClose = vi.fn();
  render(<ContextMenu x={0} y={0} onClose={onClose} items={[]} />);
  await userEvent.setup().keyboard('{Escape}');
  expect(onClose).toHaveBeenCalled();
});

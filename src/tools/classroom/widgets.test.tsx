import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClassListStore } from './ClassListStore';
import { Dice } from './Dice';
import { GroupMaker } from './GroupMaker';
import { NamePicker } from './NamePicker';
import { Spinner } from './Spinner';
import { Stopwatch } from './Stopwatch';
import { Timer } from './Timer';
import { Widget, clampWidget } from './Widget';

function sequence(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

beforeEach(() => {
  localStorage.clear();
  window.innerWidth = 1000;
  window.innerHeight = 800;
});
afterEach(() => vi.useRealTimers());

describe('Timer', () => {
  it('counts down from a preset and says when time is up', () => {
    vi.useFakeTimers({ now: 0 });
    render(<Timer />);
    const digits = screen.getByRole('timer');
    expect(digits).toHaveTextContent('5:00');
    fireEvent.click(screen.getByRole('button', { name: '1 min' }));
    expect(digits).toHaveTextContent('1:00');
    fireEvent.click(screen.getByRole('button', { name: /Add 10 seconds/ }));
    expect(digits).toHaveTextContent('1:10');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    act(() => vi.advanceTimersByTime(30_000));
    expect(digits).toHaveTextContent('0:40');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    act(() => vi.advanceTimersByTime(60_000));
    expect(digits).toHaveTextContent('0:40');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    act(() => vi.advanceTimersByTime(41_000));
    expect(digits).toHaveTextContent('0:00');
    expect(screen.getByText("Time's up!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add one minute/ }));
    expect(screen.queryByText("Time's up!")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('time buttons keep their visible text in the accessible name (voice control)', () => {
    render(<Timer />);
    expect(screen.getByRole('button', { name: '+1:00, Add one minute' })).toBeInTheDocument();
  });

  it('never goes below 10 seconds', () => {
    render(<Timer />);
    fireEvent.click(screen.getByRole('button', { name: '1 min' }));
    fireEvent.click(screen.getByRole('button', { name: /Take away one minute/ }));
    fireEvent.click(screen.getByRole('button', { name: /Take away one minute/ }));
    expect(screen.getByRole('timer')).toHaveTextContent('0:10');
  });
});

it('stopwatch counts up, records laps and resets', () => {
  vi.useFakeTimers({ now: 0 });
  render(<Stopwatch />);
  const time = screen.getByTestId('stopwatch-time');
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  act(() => vi.advanceTimersByTime(2_500));
  expect(time).toHaveTextContent('0:02.5');
  fireEvent.click(screen.getByRole('button', { name: 'Lap' }));
  act(() => vi.advanceTimersByTime(1_000));
  fireEvent.click(screen.getByRole('button', { name: 'Lap' }));
  expect(screen.getByText('Lap 2')).toBeInTheDocument();
  expect(screen.getAllByText('0:01.0')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(time).toHaveTextContent('0:00.0');
  expect(screen.queryByText('Lap 1')).not.toBeInTheDocument();
});

it('dice roll and total up', () => {
  render(<Dice rng={sequence(0.99, 0.5, 0.1)} />);
  fireEvent.click(screen.getByRole('button', { name: '3' }));
  expect(screen.getByRole('img', { name: 'Die showing 6' })).toBeInTheDocument();
  expect(screen.getByTestId('dice-total')).toHaveTextContent('Total: 11');
  fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
  expect(screen.getAllByRole('img')).toHaveLength(3);
});

describe('class lists in the name picker', () => {
  it('asks for a class list first, saves it, then picks each name once per round', async () => {
    const user = userEvent.setup();
    const store = new ClassListStore();
    render(<NamePicker store={store} rng={() => 0} />);
    expect(screen.getByText(/Add your class list/)).toBeInTheDocument();
    await user.type(screen.getByTestId('class-list-name'), 'Class 5B');
    await user.type(screen.getByTestId('class-list-names'), 'Asha{enter}Ravi{enter}Meera');
    await user.click(screen.getByRole('button', { name: 'Save list' }));
    expect(store.lists()[0]).toMatchObject({ name: 'Class 5B', names: ['Asha', 'Ravi', 'Meera'] });

    const pick = screen.getByRole('button', { name: 'Pick a name' });
    const picked = new Set<string>();
    for (let i = 0; i < 3; i++) {
      await user.click(pick);
      picked.add(screen.getByTestId('picked-name').textContent!);
    }
    expect(picked).toEqual(new Set(['Asha', 'Ravi', 'Meera']));
    expect(screen.getByText('0 of 3 still to pick')).toBeInTheDocument();
    await user.click(pick);
    expect(screen.getByText('2 of 3 still to pick')).toBeInTheDocument();
  });

  it('edits, switches and deletes lists', async () => {
    const user = userEvent.setup();
    const store = new ClassListStore();
    const a = store.save({ name: 'Class 3A', names: ['Kabir'] });
    store.save({ name: 'Class 5B', names: ['Asha', 'Ravi'] });
    render(<NamePicker store={store} />);
    const select = screen.getByTestId('class-list-select') as HTMLSelectElement;
    expect(select.value).toBe(a.id);
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.type(screen.getByTestId('class-list-names'), '{enter}Zoya');
    await user.click(screen.getByRole('button', { name: 'Save list' }));
    expect(store.get(a.id)!.names).toEqual(['Kabir', 'Zoya']);
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.click(screen.getByRole('button', { name: 'Delete list' }));
    expect(store.lists().map((l) => l.name)).toEqual(['Class 5B']);
    expect(screen.getByText('2 of 2 still to pick')).toBeInTheDocument();
  });

  it('remembers the last class used', async () => {
    const store = new ClassListStore();
    store.save({ name: 'Class 3A', names: ['Kabir'] });
    const b = store.save({ name: 'Class 5B', names: ['Asha', 'Ravi'] });
    const { unmount } = render(<NamePicker store={store} />);
    fireEvent.change(screen.getByTestId('class-list-select'), { target: { value: b.id } });
    unmount();
    render(<NamePicker store={store} />);
    expect((screen.getByTestId('class-list-select') as HTMLSelectElement).value).toBe(b.id);
  });
});

it('group maker splits the class into groups', async () => {
  const store = new ClassListStore();
  store.save({ name: 'Class 5B', names: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] });
  render(<GroupMaker store={store} rng={() => 0.3} />);
  fireEvent.click(screen.getByRole('button', { name: 'Number of groups: Fewer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Make groups' }));
  expect(screen.getAllByRole('heading', { name: /Group \d/ })).toHaveLength(3);
  expect(screen.getByTestId('groups').querySelectorAll('li')).toHaveLength(7);
  fireEvent.click(screen.getByRole('button', { name: 'People per group' }));
  fireEvent.click(screen.getByRole('button', { name: 'Make groups' }));
  expect(screen.getAllByRole('heading', { name: /Group \d/ })).toHaveLength(2);
});

it('spinner lands on the slice it picked', () => {
  vi.useFakeTimers();
  render(<Spinner store={new ClassListStore()} rng={() => 0.5} />);
  fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
  expect(screen.getByRole('button', { name: 'Spin' })).toBeDisabled();
  expect(screen.getByTestId('spinner-wheel').style.transform).toMatch(/rotate\(\d+(\.\d+)?deg\)/);
  act(() => vi.advanceTimersByTime(3_000));
  expect(screen.getByTestId('spinner-result')).toHaveTextContent('4');
  expect(screen.getByText('The spinner landed on 4')).toBeInTheDocument();
});

it('spinner can use class-list names', () => {
  vi.useFakeTimers();
  const store = new ClassListStore();
  store.save({ name: 'Class 5B', names: ['Asha', 'Ravi'] });
  render(<Spinner store={store} rng={() => 0.9} />);
  fireEvent.click(screen.getByRole('button', { name: 'Class list' }));
  fireEvent.click(screen.getByRole('button', { name: 'Spin' }));
  act(() => vi.advanceTimersByTime(3_000));
  expect(screen.getByTestId('spinner-result')).toHaveTextContent('Ravi');
});

it('widget shell can be closed and keeps its title bar on screen', async () => {
  const onClose = vi.fn();
  render(
    <Widget id="dice" title="tool.dice" icon="dice" initial={{ x: 100, y: 100 }} onClose={onClose}>
      <p>body</p>
    </Widget>,
  );
  expect(screen.getByRole('dialog', { name: 'Dice' })).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Close Dice' }));
  expect(onClose).toHaveBeenCalled();
  expect(clampWidget({ x: 5000, y: -50 }, 300)).toEqual({ x: 880, y: 8 });
});

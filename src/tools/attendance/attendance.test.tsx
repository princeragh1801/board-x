import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ComponentProps } from 'react';
import { CardScanner } from '../cards/CardScanner';
import { saveRoster } from '../cards/printCards';
import * as download from '../export/download';
import { AttendanceDialog } from './AttendanceDialog';
import { dayKey, loadDays, registerCsv, saveDay, type AttendanceDay } from './attendance';

const labels = {
  card: 'Card',
  student: 'Student',
  present: 'P',
  absent: 'A',
  days: 'Days present',
  total: 'Present',
};

beforeEach(() => localStorage.clear());

describe('attendance days', () => {
  test('dayKey is the local date', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  test('saving a date again replaces it; days stay in order', () => {
    saveDay({ date: '2026-12-02', present: [2, 1, 2], total: 3, names: [] });
    saveDay({ date: '2026-12-01', present: [1], total: 3, names: [] });
    saveDay({ date: '2026-12-02', present: [3], total: 3, names: [] });
    expect(loadDays()).toEqual([
      { date: '2026-12-01', present: [1], total: 3, names: [] },
      { date: '2026-12-02', present: [3], total: 3, names: [] },
    ]);
  });

  test('broken storage gives no days', () => {
    localStorage.setItem('boardx.attendance', 'oops');
    expect(loadDays()).toEqual([]);
    localStorage.setItem('boardx.attendance', JSON.stringify([{ date: 'x', present: [0] }]));
    expect(loadDays()).toEqual([]);
  });

  test('the register: P/A per day, days present per student, present per day', () => {
    const days: AttendanceDay[] = [
      { date: '2026-11-30', present: [1, 2, 3], total: 3, names: ['Asha', 'Ravi', 'Meena'] },
      { date: '2026-12-01', present: [1, 3], total: 3, names: ['Asha', 'Ravi', 'Meena'] },
      { date: '2026-12-02', present: [1, 2, 3], total: 3, names: ['Asha', 'Ravi, Jr', 'Meena'] },
    ];
    expect(registerCsv(days, '2026-12', labels)).toBe(
      [
        'Card,Student,01,02,Days present',
        '1,Asha,P,P,2',
        '2,"Ravi, Jr",A,P,1',
        '3,Meena,P,P,2',
        'Present,,2,3,',
        '',
      ].join('\n'),
    );
  });
});

type ScannerProps = ComponentProps<typeof CardScanner>;
const latest: { props: ScannerProps | null } = { props: null };
/** Stands in for the camera: the test "reads" cards through its onScan */
function FakeScanner(props: ScannerProps) {
  useEffect(() => {
    latest.props = props;
  });
  return (
    <div data-testid="fake-scanner">
      {props.title} · {props.scannedIds.size}/{props.total}
    </div>
  );
}

const today = new Date(2026, 11, 23, 9);

function setup() {
  const onClose = vi.fn();
  render(<AttendanceDialog onClose={onClose} Scanner={FakeScanner} today={today} />);
  return { onClose, user: userEvent.setup() };
}

describe('Take attendance', () => {
  test('cards held up mark students present, then the teacher fixes and saves', async () => {
    saveRoster(['Asha', 'Ravi', 'Meena', 'Kabir']);
    const { user } = setup();
    expect(screen.getByTestId('fake-scanner')).toHaveTextContent(
      'Attendance: hold up your cards · 0/4',
    );
    // One camera frame reads three cards at once (and a card twice)
    act(() => {
      for (const id of [1, 3, 4, 3]) expect(latest.props!.onScan(id, 0)).toBe(true);
    });
    expect(screen.getByTestId('fake-scanner')).toHaveTextContent('3/4');
    act(() => latest.props!.onClose());

    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('3 present · 1 absent');
    expect(screen.getByTestId('attendance-absent')).toHaveTextContent('Absent: Ravi');
    // Ravi forgot his card: one tap
    await user.click(screen.getByRole('checkbox', { name: '2 Ravi' }));
    expect(screen.getByTestId('attendance-absent')).toHaveTextContent('Everyone is here.');
    await user.click(screen.getByRole('checkbox', { name: '4 Kabir' }));
    await user.click(screen.getByTestId('attendance-save'));
    expect(screen.getByTestId('attendance-saved')).toBeInTheDocument();
    expect(loadDays()).toEqual([
      {
        date: '2026-12-23',
        present: [1, 2, 3],
        total: 4,
        names: ['Asha', 'Ravi', 'Meena', 'Kabir'],
      },
    ]);
  });

  test('taking it again today opens the saved list; without names the class size is set', async () => {
    saveDay({ date: '2026-12-23', present: [2, 5], total: 6, names: [] });
    const { user } = setup();
    expect(screen.queryByTestId('fake-scanner')).not.toBeInTheDocument();
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('2 present · 4 absent');
    expect(screen.getAllByTestId('attendance-student')).toHaveLength(6);
    await user.clear(screen.getByTestId('attendance-size'));
    await user.type(screen.getByTestId('attendance-size'), '8');
    expect(screen.getAllByTestId('attendance-student')).toHaveLength(8);
    expect(screen.getByTestId('attendance-absent')).toHaveTextContent(
      'Absent: Card 1, Card 3, Card 4, Card 6, Card 7, Card 8',
    );
    await user.click(screen.getByRole('button', { name: 'Mark everyone present' }));
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('8 present · 0 absent');
    // Back to the camera, and a card beyond the class grows it
    await user.click(screen.getByRole('button', { name: 'Scan cards' }));
    act(() => void latest.props!.onScan(10, 2));
    act(() => latest.props!.onClose());
    expect(screen.getAllByTestId('attendance-student')).toHaveLength(10);
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('9 present · 1 absent');
  });

  test('download the month’s register (saves today first)', async () => {
    saveRoster(['Asha', 'Ravi']);
    saveDay({ date: '2026-12-22', present: [1], total: 2, names: ['Asha', 'Ravi'] });
    const spy = vi.spyOn(download, 'downloadBlob').mockImplementation(() => {});
    const { user } = setup();
    act(() => void latest.props!.onScan(2, 1));
    act(() => latest.props!.onClose());
    await user.click(screen.getByRole('button', { name: 'Download this month’s register' }));
    const [blob, name] = spy.mock.calls[0];
    expect(name).toBe('BoardX attendance 2026-12.csv');
    const csv = (await (blob as Blob).text()).replace(/^\ufeff/, '');
    expect(csv.split('\n').slice(0, 3)).toEqual([
      'Card,Student,22,23,Days present',
      '1,Asha,P,A,1',
      '2,Ravi,A,P,1',
    ]);
    expect(loadDays().map((d) => d.date)).toEqual(['2026-12-22', '2026-12-23']);
  });
});

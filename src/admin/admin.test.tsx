import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError, adminServerUrl, api } from './api';
import {
  countUsage,
  enrolPanel,
  forgetPanelLink,
  getPanelLink,
  pendingUsage,
  reportUsage,
} from './panelLink';
import { SchoolConnectDialog, errorText } from './SchoolConnectDialog';

/** A fetch that answers with this status and body, and keeps the requests */
function fakeFetch(answer: (url: string, body: unknown) => [number, unknown]) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, body });
    const [status, data] = answer(url, body);
    return new Response(JSON.stringify(data), { status });
  }) as unknown as typeof fetch;
  return Object.assign(fn, { calls });
}

beforeEach(() => localStorage.clear());

test('the admin API is the sync server over http, and errors carry the server code', async () => {
  expect(adminServerUrl('wss://sync.example/')).toBe('https://sync.example');
  expect(adminServerUrl('ws://localhost:1234')).toBe('http://localhost:1234');
  const f = fakeFetch(() => [409, { error: 'no-seats' }]);
  await expect(api('POST', '/x', {}, { server: 'http://s', fetchFn: f })).rejects.toEqual(
    new ApiError(409, 'no-seats'),
  );
  const offline = (async () => {
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch;
  await expect(api('GET', '/x', undefined, { fetchFn: offline })).rejects.toMatchObject({
    code: 'offline',
  });
  expect(errorText(new ApiError(409, 'no-seats'))).toBe('admin.error.noSeats');
  expect(errorText(new Error('?'))).toBe('admin.error.other');
});

test('a panel enrols, counts its use only while enrolled, and reports the counts once', async () => {
  countUsage('minutes', 5);
  expect(pendingUsage().minutes).toBe(0);
  const f = fakeFetch((url) =>
    url.endsWith('/enrol')
      ? [200, { token: 'tok', school: 'Sunrise', licensed: true }]
      : [200, { school: 'Sunrise School', licensed: false }],
  );
  const link = await enrolPanel('ABC123', 'Room 7A', { server: 'http://s', fetchFn: f });
  expect(link).toMatchObject({ school: 'Sunrise', licensed: true, name: 'Room 7A' });
  expect(f.calls[0]).toEqual({
    url: 'http://s/panels/enrol',
    body: { code: 'ABC123', name: 'Room 7A' },
  });
  countUsage('minutes', 3);
  countUsage('lessons');
  expect(await reportUsage('1.0.0', 5000, f)).toBe(true);
  expect(f.calls[1].body).toEqual({
    token: 'tok',
    appVersion: '1.0.0',
    usage: { minutes: 3, lessons: 1, boards: 0 },
  });
  expect(pendingUsage()).toEqual({ minutes: 0, lessons: 0, boards: 0 });
  expect(getPanelLink()).toMatchObject({
    school: 'Sunrise School',
    licensed: false,
    lastReport: 5000,
  });
});

test('counts wait on the device while offline, and a removed panel forgets its school', async () => {
  const ok = fakeFetch(() => [200, { token: 'tok', school: 'S', licensed: false }]);
  await enrolPanel('ABC123', 'Lab', { server: 'http://s', fetchFn: ok });
  countUsage('boards', 2);
  const offline = (async () => {
    throw new TypeError('offline');
  }) as unknown as typeof fetch;
  expect(await reportUsage('1', 1, offline)).toBe(false);
  expect(pendingUsage().boards).toBe(2);
  const gone = fakeFetch(() => [404, { error: 'not-enrolled' }]);
  expect(await reportUsage('1', 2, gone)).toBe(false);
  expect(getPanelLink()).toBeNull();
  expect(pendingUsage().boards).toBe(0);
  expect(await reportUsage('1', 3, ok)).toBe(false);
});

test('the connect dialog says what is shared, and shows the school once connected', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<SchoolConnectDialog link={null} onClose={() => undefined} />);
  expect(screen.getAllByText(/Nothing on the board is sent/)).not.toHaveLength(0);
  expect(screen.getByTestId('school-connect-go')).toBeDisabled();
  await user.type(screen.getByTestId('school-code'), 'abc123');
  expect(screen.getByTestId('school-code')).toHaveValue('ABC123');
  rerender(
    <SchoolConnectDialog
      link={{
        token: 't',
        server: 'http://s',
        school: 'Sunrise School',
        name: 'Room 7A',
        licensed: false,
        lastReport: null,
      }}
      onClose={() => undefined}
    />,
  );
  expect(screen.getByTestId('school-connected')).toHaveTextContent('Connected to Sunrise School');
  expect(screen.getByTestId('school-licence')).toHaveTextContent('No licence seat yet');
  forgetPanelLink();
});

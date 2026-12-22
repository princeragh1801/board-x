import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { getLanguage, tp, useT, type MessageKey } from '../i18n';
import { Icon } from '../ui/icons';
import {
  api,
  type AdminUser,
  type LicenceView,
  type OrgKind,
  type Plan,
  type SchoolSummary,
  type SchoolView,
  type SeatKind,
} from './api';
import { errorText } from './SchoolConnectDialog';
import { brandLogo } from '../brand';

const TOKEN_KEY = 'boardx.admin.token';
const ORG_KINDS: OrgKind[] = ['school', 'institute', 'business'];
const PLANS: Plan[] = ['school', 'pro', 'business'];

function loadToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
function saveToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // The admin signs in again next time
  }
}

const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString(getLanguage(), { dateStyle: 'medium' });

/** Runs an API action, keeping its error to show */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}

function ErrorLine({ error }: { error: MessageKey | null }) {
  const t = useT();
  return error ? (
    <p className="bx-field__error" role="alert">
      {t(error)}
    </p>
  ) : null;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="bx-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/**
 * The admin console (opened with ?admin): sign in, add schools, give them licences, and assign
 * the seats to teachers and panels; see each school's panels and how much BoardX is used.
 */
export function AdminApp() {
  const t = useT();
  const [token, setToken] = useState<string | null>(loadToken);
  const [me, setMe] = useState<AdminUser | null>(null);
  const [setup, setSetup] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    document.title = t('admin.title');
  }, [t]);

  useEffect(() => {
    let live = true;
    if (token) {
      api<AdminUser>('GET', '/admin/me', undefined, { token }).then(
        (u) => live && setMe(u),
        () => {
          if (!live) return;
          saveToken(null);
          setToken(null);
        },
      );
    } else {
      api<{ setup: boolean }>('GET', '/admin/status').then(
        (s) => live && setSetup(s.setup),
        () => live && setFailed(true),
      );
    }
    return () => {
      live = false;
    };
  }, [token]);

  const signedIn = (r: { token: string; admin: AdminUser }) => {
    saveToken(r.token);
    setToken(r.token);
    setMe(r.admin);
  };
  const logout = () => {
    if (token) void api('POST', '/admin/logout', {}, { token }).catch(() => undefined);
    saveToken(null);
    setToken(null);
    setMe(null);
    setSetup(false);
  };

  return (
    <div className="bx-admin" data-testid="admin">
      <header className="bx-admin__head">
        <img className="bx-brand-logo bx-brand-logo--small" src={brandLogo} alt="" />
        <h1>{t('admin.title')}</h1>
        {me && (
          <span className="bx-admin__me" data-testid="admin-me">
            {me.name}
          </span>
        )}
        <a className="bx-btn bx-btn--text" href={location.pathname}>
          <Icon name="pen" />
          {t('admin.backToBoard')}
        </a>
        {me && (
          <button className="bx-btn bx-btn--text" onClick={logout} data-testid="admin-logout">
            {t('admin.logout')}
          </button>
        )}
      </header>
      <main className="bx-admin__main">
        {me && token ? (
          <Console me={me} token={token} />
        ) : failed ? (
          <p role="alert">{t('admin.error.offline')}</p>
        ) : setup === null ? (
          <p>{t('admin.loading')}</p>
        ) : (
          <SignIn setup={setup} onSignedIn={signedIn} />
        )}
      </main>
    </div>
  );
}

function SignIn({
  setup,
  onSignedIn,
}: {
  setup: boolean;
  onSignedIn: (r: { token: string; admin: AdminUser }) => void;
}) {
  const t = useT();
  const [form, setForm] = useState({ code: '', name: '', email: '', password: '' });
  const { busy, error, run } = useAction();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () =>
      onSignedIn(
        await api<{ token: string; admin: AdminUser }>(
          'POST',
          setup ? '/admin/setup' : '/admin/login',
          setup ? form : { email: form.email, password: form.password },
        ),
      ),
    );
  };
  return (
    <form className="bx-admin-card bx-admin-form" onSubmit={submit} data-testid="admin-signin">
      <h2>{t(setup ? 'admin.setupTitle' : 'admin.signInTitle')}</h2>
      {setup && <p className="bx-share__help">{t('admin.setupHelp')}</p>}
      {setup && (
        <Field label={t('admin.setupCode')}>
          <input value={form.code} onChange={set('code')} required autoComplete="off" />
        </Field>
      )}
      {setup && (
        <Field label={t('admin.name')}>
          <input value={form.name} onChange={set('name')} required autoComplete="name" />
        </Field>
      )}
      <Field label={t('admin.email')}>
        <input
          type="email"
          value={form.email}
          onChange={set('email')}
          required
          autoComplete="email"
        />
      </Field>
      <Field label={t('admin.password')}>
        <input
          type="password"
          value={form.password}
          onChange={set('password')}
          required
          minLength={setup ? 10 : undefined}
          autoComplete={setup ? 'new-password' : 'current-password'}
        />
      </Field>
      {setup && <p className="bx-share__help">{t('admin.passwordHint')}</p>}
      <ErrorLine error={error} />
      <button className="bx-btn bx-btn--primary" type="submit" disabled={busy}>
        {t(setup ? 'admin.createAccount' : 'admin.signIn')}
      </button>
      <p className="bx-share__help">{t('admin.ssoLater')}</p>
    </form>
  );
}

function Console({ me, token }: { me: AdminUser; token: string }) {
  const t = useT();
  const [schools, setSchools] = useState<SchoolSummary[] | null>(null);
  const [open, setOpen] = useState<string | null>(me.schoolId ?? null);
  const [form, setForm] = useState({ name: '', kind: 'school' as OrgKind, city: '' });
  const { busy, error, run } = useAction();
  const owner = me.role === 'owner';

  const load = useCallback(
    () => api<SchoolSummary[]>('GET', '/admin/schools', undefined, { token }).then(setSchools),
    [token],
  );
  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  const addSchool = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const s = await api<{ id: string }>('POST', '/admin/schools', form, { token });
      setForm({ name: '', kind: 'school', city: '' });
      await load();
      setOpen(s.id);
    });
  };

  if (open) {
    return (
      <SchoolPage
        id={open}
        token={token}
        owner={owner}
        onBack={owner ? () => (setOpen(null), void load()) : undefined}
      />
    );
  }
  return (
    <div className="bx-admin-grid">
      <section className="bx-admin-card">
        <h2>{t('admin.schools')}</h2>
        {schools && !schools.length && <p className="bx-share__help">{t('admin.noSchools')}</p>}
        <ul className="bx-admin-list" data-testid="admin-schools">
          {schools?.map((s) => (
            <li key={s.id}>
              <button className="bx-search-hit" onClick={() => setOpen(s.id)}>
                <Icon name="school" />
                <span className="bx-search-hit__text">
                  <strong>{s.name}</strong>
                  <span>
                    {[
                      t(`admin.kind.${s.kind}` as MessageKey),
                      s.city,
                      tp('admin.seatCount', s.seats, { n: s.seats }),
                      tp('admin.panelCount', s.panels, { n: s.panels }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {owner && (
        <form className="bx-admin-card bx-admin-form" onSubmit={addSchool} data-testid="add-school">
          <h2>{t('admin.addSchool')}</h2>
          <Field label={t('admin.schoolName')}>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </Field>
          <Field label={t('admin.kind')}>
            <select
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value as OrgKind })}
            >
              {ORG_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`admin.kind.${k}` as MessageKey)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('admin.city')}>
            <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </Field>
          <ErrorLine error={error} />
          <button className="bx-btn bx-btn--primary" type="submit" disabled={busy}>
            <Icon name="plus" />
            {t('admin.addSchool')}
          </button>
        </form>
      )}
    </div>
  );
}

const nextYear = () => new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);

function SchoolPage({
  id,
  token,
  owner,
  onBack,
}: {
  id: string;
  token: string;
  owner: boolean;
  onBack?: () => void;
}) {
  const t = useT();
  const [view, setView] = useState<SchoolView | null>(null);
  const [licence, setLicence] = useState({
    plan: 'school' as Plan,
    kind: 'panel' as SeatKind,
    seats: 10,
    validUntil: nextYear(),
  });
  const [user, setUser] = useState({ name: '', email: '', role: 'teacher', password: '' });
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const action = useAction();
  const base = `/admin/schools/${id}`;
  const opts = { token };

  const load = useCallback(
    () => api<SchoolView>('GET', `/admin/schools/${id}`, undefined, { token }).then(setView),
    [id, token],
  );
  useEffect(() => {
    void load().catch(() => undefined);
  }, [load]);

  const act = (fn: () => Promise<unknown>) => action.run(async () => (await fn(), await load()));
  const seatsFor = (kind: SeatKind) => view?.licences.filter((l) => l.kind === kind) ?? [];
  const licenceLabel = (l: LicenceView) =>
    `${t(`admin.plan.${l.plan}` as MessageKey)} · ${t('admin.seatsUsed', { used: l.used, seats: l.seats })}`;

  if (!view) return <p>{t('admin.loading')}</p>;
  const { usage } = view;

  const seatSelect = (kind: SeatKind, current: string | null, target: object, name: string) => (
    <select
      value={current ?? ''}
      aria-label={t('admin.seatFor', { name })}
      onChange={(e) =>
        void act(() =>
          api('POST', `${base}/assign`, { ...target, licenceId: e.target.value || null }, opts),
        )
      }
      data-testid="seat-select"
    >
      <option value="">{t('admin.noSeat')}</option>
      {seatsFor(kind).map((l) => (
        <option key={l.id} value={l.id} disabled={!l.active}>
          {licenceLabel(l)}
        </option>
      ))}
    </select>
  );

  return (
    <div className="bx-admin-school" data-testid="admin-school">
      <div className="bx-admin-school__head">
        {onBack && (
          <button className="bx-btn bx-btn--text" onClick={onBack}>
            <Icon name="chevronLeft" />
            {t('admin.allSchools')}
          </button>
        )}
        <h2>{view.school.name}</h2>
        <span className="bx-share__help">
          {[t(`admin.kind.${view.school.kind}` as MessageKey), view.school.city]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <ErrorLine error={action.error} />

      <section className="bx-admin-card" aria-label={t('admin.usage')}>
        <h3>{t('admin.usage')}</h3>
        <div className="bx-admin-tiles" data-testid="admin-usage">
          <Tile label={t('admin.panelsActive')} value={`${usage.panelsActive} / ${usage.panels}`} />
          <Tile
            label={t('admin.hoursUsed')}
            value={String(Math.round(usage.totals.minutes / 6) / 10)}
          />
          <Tile label={t('admin.lessonsRecorded')} value={String(usage.totals.lessons)} />
          <Tile label={t('admin.boardsOpened')} value={String(usage.totals.boards)} />
        </div>
        <p className="bx-share__help">{t('admin.usageNote')}</p>
      </section>

      <section className="bx-admin-card">
        <h3>{t('admin.licences')}</h3>
        {!view.licences.length && <p className="bx-share__help">{t('admin.noLicences')}</p>}
        <table className="bx-admin-table" data-testid="admin-licences">
          <tbody>
            {view.licences.map((l) => (
              <tr key={l.id}>
                <td>{t(`admin.plan.${l.plan}` as MessageKey)}</td>
                <td>{t(l.kind === 'panel' ? 'admin.forPanels' : 'admin.forTeachers')}</td>
                <td>{t('admin.seatsUsed', { used: l.used, seats: l.seats })}</td>
                <td>
                  {t(l.active ? 'admin.validUntil' : 'admin.expiredOn', {
                    date: dateText(l.validUntil),
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {owner && (
          <form
            className="bx-admin-form bx-admin-form--row"
            data-testid="add-licence"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => api('POST', `${base}/licences`, licence, opts));
            }}
          >
            <Field label={t('admin.plan')}>
              <select
                value={licence.plan}
                onChange={(e) => setLicence({ ...licence, plan: e.target.value as Plan })}
              >
                {PLANS.map((p) => (
                  <option key={p} value={p}>
                    {t(`admin.plan.${p}` as MessageKey)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('admin.seatsFor')}>
              <select
                value={licence.kind}
                onChange={(e) => setLicence({ ...licence, kind: e.target.value as SeatKind })}
              >
                <option value="panel">{t('admin.forPanels')}</option>
                <option value="user">{t('admin.forTeachers')}</option>
              </select>
            </Field>
            <Field label={t('admin.seats')}>
              <input
                type="number"
                min={1}
                max={100000}
                value={licence.seats}
                onChange={(e) => setLicence({ ...licence, seats: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label={t('admin.validUntilLabel')}>
              <input
                type="date"
                value={licence.validUntil}
                onChange={(e) => setLicence({ ...licence, validUntil: e.target.value })}
                required
              />
            </Field>
            <button className="bx-btn bx-btn--primary" type="submit" disabled={action.busy}>
              <Icon name="plus" />
              {t('admin.addLicence')}
            </button>
          </form>
        )}
      </section>

      <section className="bx-admin-card">
        <h3>{t('admin.teachers')}</h3>
        <table className="bx-admin-table" data-testid="admin-users">
          <tbody>
            {view.users.map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.name}</strong>
                  <br />
                  <span className="bx-share__help">{u.email}</span>
                </td>
                <td>{t(u.role === 'admin' ? 'admin.role.admin' : 'admin.role.teacher')}</td>
                <td>{seatSelect('user', u.licenceId, { userId: u.id }, u.name)}</td>
                <td>
                  <button
                    className="bx-btn"
                    aria-label={t('admin.remove', { name: u.name })}
                    onClick={() =>
                      void act(() => api('DELETE', `${base}/users/${u.id}`, undefined, opts))
                    }
                  >
                    <Icon name="trash" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <form
          className="bx-admin-form bx-admin-form--row"
          data-testid="add-user"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await api('POST', `${base}/users`, user, opts);
              setUser({ name: '', email: '', role: 'teacher', password: '' });
            });
          }}
        >
          <Field label={t('admin.name')}>
            <input
              value={user.name}
              onChange={(e) => setUser({ ...user, name: e.target.value })}
              required
            />
          </Field>
          <Field label={t('admin.email')}>
            <input
              type="email"
              value={user.email}
              onChange={(e) => setUser({ ...user, email: e.target.value })}
              required
            />
          </Field>
          <Field label={t('admin.role')}>
            <select value={user.role} onChange={(e) => setUser({ ...user, role: e.target.value })}>
              <option value="teacher">{t('admin.role.teacher')}</option>
              <option value="admin">{t('admin.role.admin')}</option>
            </select>
          </Field>
          {user.role === 'admin' && (
            <Field label={t('admin.password')}>
              <input
                type="password"
                value={user.password}
                minLength={10}
                onChange={(e) => setUser({ ...user, password: e.target.value })}
                autoComplete="new-password"
                required
              />
            </Field>
          )}
          <button className="bx-btn bx-btn--primary" type="submit" disabled={action.busy}>
            <Icon name="plus" />
            {t('admin.addTeacher')}
          </button>
        </form>
      </section>

      <section className="bx-admin-card">
        <h3>{t('admin.panels')}</h3>
        {!view.panels.length && <p className="bx-share__help">{t('admin.noPanels')}</p>}
        <table className="bx-admin-table" data-testid="admin-panels">
          <tbody>
            {view.panels.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.name}</strong>
                  <br />
                  <span className="bx-share__help">
                    {p.lastSeen ? t('admin.lastSeen', { date: dateText(p.lastSeen) }) : ''}
                    {p.appVersion ? ` · ${p.appVersion}` : ''}
                  </span>
                </td>
                <td>{seatSelect('panel', p.licenceId, { panelId: p.id }, p.name)}</td>
                <td>
                  <button
                    className="bx-btn"
                    aria-label={t('admin.remove', { name: p.name })}
                    onClick={() =>
                      void act(() => api('DELETE', `${base}/panels/${p.id}`, undefined, opts))
                    }
                  >
                    <Icon name="trash" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="bx-share__actions">
          <button
            className="bx-btn bx-btn--primary"
            data-testid="panel-code"
            onClick={() =>
              void action.run(async () =>
                setCode(await api('POST', `${base}/panels/code`, {}, opts)),
              )
            }
          >
            <Icon name="qr" />
            {t('admin.newPanelCode')}
          </button>
        </div>
        {code && (
          <p className="bx-admin-code" data-testid="panel-code-value">
            <strong>{code.code}</strong>
            <span className="bx-share__help">
              {t('admin.panelCodeHelp', { date: dateText(code.expires) })}
            </span>
          </p>
        )}
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="bx-admin-tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

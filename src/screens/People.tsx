import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  addPerson,
  changePerson,
  endRole,
  fetchBusinesses,
  fetchDepartments,
  fetchPeopleList,
  fetchPerson,
  fetchRoles,
  giveLogin,
  giveRoleWithDates,
  noSignal,
  personLeaves,
  personReturns,
  resetLogin,
  switchLogin,
  type Me,
  type PersonCard,
  type RoleWanted,
  type GivenLogin,
} from '../api';
import { officeTime } from '../time';
import { useCan } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

/**
 * People (5 December 2026). Only the admin adds a person, with a login and their roles in one step,
 * and changes any of it later. A person is never deleted: someone who leaves is marked as left, every
 * role ends and the login is switched off. Others who may see roles see this list, and change nothing.
 */

/** A day picked in a date field, as a moment in India time: the start of that day, or its end. */
const dayStart = (day: string) => (day === '' ? undefined : `${day}T00:00:00+05:30`);
const dayEnd = (day: string) => (day === '' ? undefined : `${day}T23:59:59+05:30`);
const label = 'flex flex-col gap-1 text-lg font-semibold';

export function People({ me }: { me: Me }) {
  const can = useCan(me);
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'here' | 'all'>('here');
  const [adding, setAdding] = useState(false);
  const list = useQuery({
    queryKey: ['people-list', q, show],
    queryFn: () => fetchPeopleList(q, show),
  });

  return (
    <>
      <h1 className="text-4xl font-bold">People and roles</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Each person holds roles: for the whole office or for one Business, from a date and until a
        date. Open a person to change their details, their login or their roles.
      </p>
      {can('office.person.manage') && !adding && (
        <button type="button" className={`${strong} mt-6`} onClick={() => setAdding(true)}>
          Add a person
        </button>
      )}
      {adding && <AddPerson onClose={() => setAdding(false)} />}

      <div className="mt-8 flex flex-wrap items-end gap-3">
        <label className={`${label} min-w-0 flex-1 basis-64`}>
          Find a person
          <input
            className={field}
            value={q}
            placeholder="Type part of a name"
            onChange={(event) => setQ(event.target.value)}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-lg">
          <input
            type="checkbox"
            className="size-6"
            checked={show === 'all'}
            onChange={(event) => setShow(event.target.checked ? 'all' : 'here')}
          />
          Show people who have left
        </label>
      </div>

      {list.isPending && <Loading what="the people" />}
      {list.isError &&
        (noSignal(list.error) ? (
          <NoSignal onRetry={() => void list.refetch()} />
        ) : (
          <Failed title="The people could not be loaded." onRetry={() => void list.refetch()} />
        ))}
      {list.data?.rows.length === 0 && <Empty title="Nobody matches." />}
      <ul className="mt-4 flex flex-col gap-3">
        {list.data?.rows.map((row) => (
          <li key={row.id}>
            <Link
              to={`/admin/people/${row.id}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-card px-5 py-3 hover:border-ink"
            >
              <span className="min-w-0 flex-1 basis-56">
                <span className="block text-xl font-bold">{row.name}</span>
                <span className="text-base text-muted">
                  {row.email ?? 'No email'} ·{' '}
                  {row.login === null
                    ? 'No login'
                    : row.login.on
                      ? `Login ${row.login.name}`
                      : `Login ${row.login.name} (off)`}
                </span>
              </span>
              {row.leftAt !== null && (
                <span className="rounded-lg bg-red-tint px-3 py-1 font-semibold text-red">
                  Left {officeTime(row.leftAt)}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** One role to give: which role, where it holds, and optional dates. */
function RoleFields({
  value,
  onChange,
  onRemove,
}: {
  value: { role: string; businessId: string; from: string; until: string };
  onChange: (next: { role: string; businessId: string; from: string; until: string }) => void;
  onRemove?: () => void;
}) {
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => fetchRoles('live') });
  const businesses = useQuery({
    queryKey: ['businesses', 'all'],
    queryFn: () => fetchBusinesses('all'),
  });
  return (
    <fieldset className="grid grid-cols-1 gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
      <legend className="px-1 text-base text-muted">A role</legend>
      <label className={label}>
        Role
        <select
          className={field}
          value={value.role}
          onChange={(event) => onChange({ ...value, role: event.target.value })}
        >
          {(roles.data?.roles ?? []).map((each) => (
            <option key={each.role} value={each.role}>
              {each.label}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Where it holds
        <select
          className={field}
          value={value.businessId}
          onChange={(event) => onChange({ ...value, businessId: event.target.value })}
        >
          <option value="">The whole office</option>
          {(businesses.data?.rows ?? []).map((each) => (
            <option key={each.id} value={each.id}>
              {each.code} · {each.name} only
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        From (optional)
        <input
          type="date"
          className={field}
          value={value.from}
          onChange={(event) => onChange({ ...value, from: event.target.value })}
        />
      </label>
      <label className={label}>
        Until (optional)
        <input
          type="date"
          className={field}
          value={value.until}
          onChange={(event) => onChange({ ...value, until: event.target.value })}
        />
      </label>
      {onRemove !== undefined && (
        <button type="button" className={`${plain} sm:col-span-2`} onClick={onRemove}>
          Take this role out
        </button>
      )}
    </fieldset>
  );
}

const blankRole = () => ({ role: 'staff', businessId: '', from: '', until: '' });
const asWanted = (each: ReturnType<typeof blankRole>): RoleWanted => ({
  role: each.role,
  businessId: each.businessId === '' ? null : each.businessId,
  ...(each.from === '' ? {} : { startsAt: dayStart(each.from) }),
  ...(each.until === '' ? {} : { endsAt: dayEnd(each.until) }),
});

function AddPerson({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [login, setLogin] = useState('');
  const [mail, setMail] = useState(true);
  const [roles, setRoles] = useState([blankRole()]);
  const departments = useQuery({ queryKey: ['departments'], queryFn: fetchDepartments });
  const hasEmail = email.trim() !== '';
  // With an email and no login name typed, the email is the login name (Sri, 8 Dec).
  const getsLogin = login.trim() !== '' || hasEmail;
  const add = useMutation({
    mutationFn: () =>
      addPerson({
        name,
        email: hasEmail ? email : null,
        mobile: mobile.trim() === '' ? null : mobile,
        departmentId: departmentId === '' ? null : departmentId,
        login: login.trim() !== '' ? login : hasEmail && !mail ? email.trim().toLowerCase() : null,
        mail: mail && hasEmail,
        roles: getsLogin ? roles.map(asWanted) : [],
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['people-list'] }),
  });

  if (add.isSuccess) {
    return (
      <div className="mt-6 max-w-2xl">
        <Card title={`${add.data.name} is added`}>
          {add.data.login !== null ? (
            <>
              <p className="text-lg">
                Login name: <b>{add.data.login.login}</b>
              </p>
              <LoginShown made={add.data.login} />
            </>
          ) : (
            <p className="text-lg">No login yet. Open the person to give one.</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Link
              to={`/admin/people/${add.data.id}`}
              className={`${strong} inline-flex items-center`}
            >
              Open {add.data.name}
            </Link>
            <button type="button" className={plain} onClick={onClose}>
              Done
            </button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mt-6 max-w-2xl">
      <Card title="Add a person">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate();
          }}
        >
          <label className={label}>
            Name
            <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className={label}>
            Email (they sign in with it)
            <input
              type="email"
              className={field}
              value={email}
              autoCapitalize="none"
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className={label}>
            Mobile (optional)
            <input
              type="tel"
              className={field}
              value={mobile}
              placeholder="like +91 98480 12345"
              onChange={(e) => setMobile(e.target.value)}
            />
          </label>
          <label className={label}>
            Department (optional)
            <select
              className={field}
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              <option value="">No department</option>
              {(departments.data?.rows ?? []).map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {hasEmail
              ? 'Login name (optional: leave empty to sign in with the email)'
              : 'Login name (leave empty to give one later)'}
            <input
              className={field}
              value={login}
              placeholder="like lakshmi"
              autoCapitalize="none"
              onChange={(e) => setLogin(e.target.value)}
            />
          </label>
          {hasEmail && (
            <label className="flex min-h-12 items-center gap-3 text-lg">
              <input
                type="checkbox"
                className="size-6 shrink-0"
                checked={mail}
                onChange={(event) => setMail(event.target.checked)}
              />
              Send the login name and first password to {email.trim()}
            </label>
          )}
          {getsLogin && (
            <>
              <h3 className="text-lg font-bold">Roles</h3>
              {roles.map((each, at) => (
                <RoleFields
                  key={at}
                  value={each}
                  onChange={(next) => setRoles(roles.map((r, i) => (i === at ? next : r)))}
                  onRemove={
                    roles.length > 1 ? () => setRoles(roles.filter((_, i) => i !== at)) : undefined
                  }
                />
              ))}
              <button
                type="button"
                className={plain}
                onClick={() => setRoles([...roles, blankRole()])}
              >
                Add another role
              </button>
            </>
          )}
          <Said error={add.error} />
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className={strong}
              disabled={add.isPending || name.trim().length < 2}
            >
              Add the person
            </button>
            <button type="button" className={plain} onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export function PersonScreen({ me }: { me: Me }) {
  const { id = '' } = useParams();
  const can = useCan(me);
  const person = useQuery({ queryKey: ['person', id], queryFn: () => fetchPerson(id) });

  if (person.isPending) return <Loading what="the person" />;
  if (person.isError)
    return noSignal(person.error) ? (
      <NoSignal onRetry={() => void person.refetch()} />
    ) : (
      <Failed title="This person could not be loaded." onRetry={() => void person.refetch()} />
    );
  const card = person.data;
  const manage = can('office.person.manage');

  return (
    <>
      <Link to="/admin/people" className="text-lg font-semibold underline">
        All people
      </Link>
      <h1 className="mt-3 text-4xl font-bold">{card.name}</h1>
      <p className="mt-1 text-lg text-muted">
        {card.email ?? 'No email'}
        {card.mobile !== null && ` · ${card.mobile}`} · {card.department?.name ?? 'No department'}
        {card.leftAt !== null && ` · Left ${officeTime(card.leftAt)}`}
      </p>
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {manage && <Details card={card} />}
        {can('office.login.manage') && <LoginPart card={card} />}
        <RolesPart card={card} give={can('office.role.give')} />
        {manage && <LeavePart card={card} />}
      </div>
    </>
  );
}

const useAgain = (id: string) => {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ['person', id] });
    void client.invalidateQueries({ queryKey: ['people-list'] });
    void client.invalidateQueries({ queryKey: ['roles'] });
  };
};

function Details({ card }: { card: PersonCard }) {
  const again = useAgain(card.id);
  const [name, setName] = useState(card.name);
  const [email, setEmail] = useState(card.email ?? '');
  const [departmentId, setDepartmentId] = useState(card.department?.id ?? '');
  const departments = useQuery({ queryKey: ['departments'], queryFn: fetchDepartments });
  const save = useMutation({
    mutationFn: () =>
      changePerson(card.id, {
        name,
        email: email.trim() === '' ? null : email,
        departmentId: departmentId === '' ? null : departmentId,
      }),
    onSuccess: again,
  });
  return (
    <Card title="Details">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <label className={label}>
          Name
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={label}>
          Email
          <input
            type="email"
            className={field}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className={label}>
          Department
          <select
            className={field}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
          >
            <option value="">No department</option>
            {(departments.data?.rows ?? []).map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        </label>
        <Said error={save.error} />
        {save.isSuccess && (
          <p role="status" className="text-lg font-semibold text-green">
            Saved.
          </p>
        )}
        <button type="submit" className={strong} disabled={save.isPending}>
          Save the details
        </button>
      </form>
    </Card>
  );
}

function LoginPart({ card }: { card: PersonCard }) {
  const again = useAgain(card.id);
  const [name, setName] = useState('');
  const [mail, setMail] = useState(true);
  const [shown, setShown] = useState<GivenLogin | null>(null);
  const give = useMutation({
    mutationFn: () => giveLogin(card.id, name, mail),
    onSuccess: (made) => {
      setShown(made);
      again();
    },
  });
  const reset = useMutation({
    mutationFn: (authenticator: boolean) => resetLogin(card.login?.id ?? '', authenticator, mail),
    onSuccess: (made) => {
      setShown(made);
      again();
    },
  });
  const flip = useMutation({
    mutationFn: (on: boolean) => switchLogin(card.login?.id ?? '', on),
    onSuccess: again,
  });
  const login = card.login;
  return (
    <Card title="Login">
      {shown !== null && <LoginShown made={shown} />}
      <label className="flex min-h-12 items-center gap-3 text-lg">
        <input
          type="checkbox"
          className="size-6 shrink-0"
          checked={mail}
          onChange={(event) => setMail(event.target.checked)}
        />
        Send the login name and password to {card.email ?? 'their email'}
      </label>
      {login === null ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            give.mutate();
          }}
        >
          <label className={label}>
            Login name
            <input
              className={field}
              value={name}
              autoCapitalize="none"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <Said error={give.error} />
          <button type="submit" className={strong} disabled={give.isPending || name.trim() === ''}>
            Give a login
          </button>
        </form>
      ) : (
        <>
          <p className="text-lg">
            <b>{login.login}</b> · {login.off ? 'switched off' : 'on'}
            {login.locked && ' · resting after wrong tries'} · authenticator {login.authenticator}
          </p>
          <p className="text-base text-muted">
            Last sign-in: {login.lastSignInAt === null ? 'never' : officeTime(login.lastSignInAt)}
          </p>
          <Said error={reset.error ?? flip.error} />
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={plain}
              disabled={reset.isPending}
              onClick={() => reset.mutate(false)}
            >
              New password
            </button>
            <button
              type="button"
              className={plain}
              disabled={reset.isPending}
              onClick={() => reset.mutate(true)}
            >
              New password and authenticator
            </button>
            <button
              type="button"
              className={plain}
              disabled={flip.isPending}
              onClick={() => flip.mutate(login.off)}
            >
              {login.off ? 'Switch on' : 'Switch off'}
            </button>
          </div>
        </>
      )}
    </Card>
  );
}

/** A login given or reset: where it was mailed, or the password shown once, with why it did not go. */
export function LoginShown({ made }: { made: GivenLogin }) {
  if (made.mailedTo != null) {
    return (
      <p role="status" className="rounded-xl bg-green-tint px-4 py-3 text-lg">
        Sent to <b>{made.mailedTo}</b> by email. The password is not shown here.
      </p>
    );
  }
  return (
    <div
      role="status"
      // The mail did not go: a warning to act on, so amber, never the green of "all done".
      className={`rounded-xl px-4 py-3 text-lg ${
        made.mailProblem !== undefined ? 'bg-amber-tint' : 'bg-green-tint'
      }`}
    >
      {made.mailProblem !== undefined && <p className="mb-2 font-semibold">{made.mailProblem}</p>}
      <p>
        Password to start with: <b className="font-mono">{made.temporaryPassword}</b>. Shown only
        this once; give it in person. They choose their own at the first sign-in.
      </p>
    </div>
  );
}

function RolesPart({ card, give }: { card: PersonCard; give: boolean }) {
  const again = useAgain(card.id);
  const [wanted, setWanted] = useState(blankRole());
  const add = useMutation({
    mutationFn: () => giveRoleWithDates({ userId: card.id, ...asWanted(wanted) }),
    onSuccess: () => {
      setWanted(blankRole());
      again();
    },
  });
  const end = useMutation({ mutationFn: endRole, onSuccess: again });
  return (
    <Card title="Roles">
      {card.roles.length === 0 && <p className="text-lg">No roles yet.</p>}
      <ul className="flex flex-col gap-2">
        {card.roles.map((row) => (
          <li
            key={row.assignmentId}
            className={`flex flex-wrap items-center gap-3 rounded-xl border border-line px-4 py-2 ${row.live ? '' : 'text-muted'}`}
          >
            <span className="min-w-0 flex-1 basis-48 text-lg">
              <b>{row.label}</b> ·{' '}
              {row.business === null ? 'the whole office' : `${row.business.name ?? ''} only`}
              <span className="block text-base">
                {row.startsAt !== null && `From ${officeTime(row.startsAt)} `}
                {row.endsAt !== null && `Until ${officeTime(row.endsAt)}`}
                {!row.live && ' · not in force'}
              </span>
            </span>
            {give && (row.endsAt === null || new Date(row.endsAt) > new Date()) && (
              <button
                type="button"
                className={plain}
                disabled={end.isPending}
                onClick={() => end.mutate(row.assignmentId)}
              >
                End
              </button>
            )}
          </li>
        ))}
      </ul>
      <Said error={end.error} />
      {give && card.leftAt === null && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate();
          }}
        >
          <RoleFields value={wanted} onChange={setWanted} />
          <Said error={add.error} />
          <button type="submit" className={strong} disabled={add.isPending}>
            Give this role
          </button>
        </form>
      )}
    </Card>
  );
}

function LeavePart({ card }: { card: PersonCard }) {
  const again = useAgain(card.id);
  const [sure, setSure] = useState(false);
  const leave = useMutation({ mutationFn: () => personLeaves(card.id), onSuccess: again });
  const back = useMutation({ mutationFn: () => personReturns(card.id), onSuccess: again });
  return (
    <Card title={card.leftAt === null ? 'Leaving the office' : 'Has left'}>
      {card.leftAt === null ? (
        <>
          <p className="text-lg">
            Every role ends now and the login is switched off. Their name stays in the history.
          </p>
          <label className="flex min-h-11 items-center gap-2 text-lg">
            <input
              type="checkbox"
              className="size-6"
              checked={sure}
              onChange={(e) => setSure(e.target.checked)}
            />
            Yes, {card.name} has left
          </label>
          <Said error={leave.error} />
          <button
            type="button"
            className={strong}
            disabled={!sure || leave.isPending}
            onClick={() => leave.mutate()}
          >
            Mark as left
          </button>
        </>
      ) : (
        <>
          <p className="text-lg">
            Bringing them back gives no role and does not switch the login on: do both on purpose.
          </p>
          <Said error={back.error} />
          <button
            type="button"
            className={strong}
            disabled={back.isPending}
            onClick={() => back.mutate()}
          >
            Bring back
          </button>
        </>
      )}
    </Card>
  );
}

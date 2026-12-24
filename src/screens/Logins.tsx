import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  changeMyPassword,
  fetchLogins,
  fetchMyLogin,
  fetchPeople,
  giveLogin,
  noSignal,
  resetLogin,
  switchLogin,
  type GivenLogin,
  type LoginState,
  type Me,
} from '../api';
import { officeTime } from '../time';
import { Done, Empty, Failed, Loading, NoSignal, notYours } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';
import { SecretInput } from '../ui/SecretInput';

/** What became of a login given or reset: mailed, or a password shown once to hand over in person. */
interface Given {
  name: string;
  password?: string;
  mailedTo?: string | null;
  problem?: string;
}
const given = (name: string, made: GivenLogin): Given => ({
  name,
  ...(made.temporaryPassword === undefined ? {} : { password: made.temporaryPassword }),
  ...(made.mailedTo === undefined ? {} : { mailedTo: made.mailedTo }),
  ...(made.mailProblem === undefined ? {} : { problem: made.mailProblem }),
});

function GivenOnce({ given: shown }: { given: Given }) {
  if (shown.mailedTo != null) {
    return (
      <div role="status" className="rounded-xl border-2 border-blue bg-card px-4 py-3">
        <p className="text-lg font-semibold">
          Sent to {shown.mailedTo} by email. The password is not shown here.
        </p>
        <p className="mt-1 text-base text-muted">
          {shown.name} chooses their own password at the first sign-in.
        </p>
      </div>
    );
  }
  return (
    <div role="status" className="rounded-xl border-2 border-accent bg-card px-4 py-3">
      {shown.problem !== undefined && (
        <p className="mb-2 text-lg font-semibold text-red">{shown.problem}</p>
      )}
      <p className="text-lg font-semibold">
        Give {shown.name} this password, in person. It is shown only now, and must be changed at the
        first sign-in.
      </p>
      <p className="mt-2 font-mono text-2xl font-bold tracking-wider break-all">{shown.password}</p>
    </div>
  );
}

/** Logins go by mail unless the admin says otherwise (Sri, 8 Dec 2026). */
function MailBox({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-12 items-center gap-3 text-lg">
      <input
        type="checkbox"
        className="size-6 shrink-0"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
      />
      Send the login name and first password to their email
    </label>
  );
}

/** The admin's list of logins: give one, reset it, switch it off or on. */
export function Logins({ me }: { me: Me }) {
  const client = useQueryClient();
  const found = useQuery({ queryKey: ['logins'], queryFn: fetchLogins });
  const again = () => void client.invalidateQueries({ queryKey: ['logins'] });
  const [shown, setShown] = useState<Given | null>(null);

  // Not part of this person's role (21 Dec review): the refusal alone, never the form under it.
  if (found.isError && notYours(found.error)) return <Failed page error={found.error} />;
  return (
    <>
      <h1 className="text-4xl font-bold">Logins</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Each person signs in with their own login name and password. You give the first password;
        they choose their own at the first sign-in. Nobody, you included, can see a password later.
      </p>
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <GiveLogin
          onGiven={(next) => {
            setShown(next);
            again();
          }}
        />
      </div>
      {shown !== null && (
        <div className="mt-5">
          <GivenOnce given={shown} />
        </div>
      )}
      {found.isPending && <Loading what="the logins" />}
      {found.isError &&
        (noSignal(found.error) ? (
          <NoSignal onRetry={() => void found.refetch()} />
        ) : (
          <Failed
            title="The logins could not be loaded."
            onRetry={() => void found.refetch()}
            error={found.error}
          />
        ))}
      {found.data?.rows.length === 0 && (
        <Empty
          title="Nobody has a login yet."
          hint="Open a person in People and roles to give them one."
        />
      )}
      <ul
        className="mt-6 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-xs"
        aria-label="Logins of the office"
      >
        {found.data?.rows.map((row) => (
          <LoginLine
            key={row.id}
            row={row}
            mine={row.person.id === me.person.id}
            onGiven={(made) => {
              setShown(given(row.person.name ?? row.login, made));
              again();
            }}
            onDone={again}
          />
        ))}
      </ul>
    </>
  );
}

function GiveLogin({ onGiven }: { onGiven: (shown: Given) => void }) {
  const [q, setQ] = useState('');
  const [mail, setMail] = useState(true);
  const [userId, setUserId] = useState('');
  const [login, setLogin] = useState('');
  const people = useQuery({ queryKey: ['people', q], queryFn: () => fetchPeople(q) });
  const give = useMutation({
    mutationFn: () => giveLogin(userId, login, mail),
    onSuccess: (made) => {
      onGiven(given(made.person.name ?? made.login, made));
      setUserId('');
      setLogin('');
    },
  });

  return (
    <Card title="Give a login">
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Find the person
        <input className={field} value={q} onChange={(event) => setQ(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Person
        <select
          className={field}
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
        >
          <option value="">Pick the person</option>
          {(people.data?.rows ?? []).map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Login name (small letters, like babu)
        <input
          className={field}
          autoCapitalize="none"
          value={login}
          onChange={(event) => setLogin(event.target.value)}
        />
      </label>
      <MailBox on={mail} onChange={setMail} />
      <Said error={give.error} />
      <button
        type="button"
        className={strong}
        disabled={userId === '' || login.trim().length < 3 || give.isPending}
        onClick={() => give.mutate()}
      >
        Give the login
      </button>
    </Card>
  );
}

function LoginLine(props: {
  row: LoginState;
  mine: boolean;
  onGiven: (made: GivenLogin) => void;
  onDone: () => void;
}) {
  const { row } = props;
  const [mail, setMail] = useState(true);
  const reset = useMutation({
    mutationFn: () => resetLogin(row.id, mail),
    onSuccess: (done) => props.onGiven(done),
  });
  const flip = useMutation({
    mutationFn: () => switchLogin(row.id, row.off),
    onSuccess: props.onDone,
  });
  const states = [
    row.off && 'Switched off',
    row.locked &&
      row.lockedUntil !== null &&
      `Resting after five wrong tries, until ${officeTime(row.lockedUntil)}`,
    row.mustChange && 'Must choose a password at the next sign-in',
  ].filter((each): each is string => typeof each === 'string');

  return (
    <li className="px-5 py-4">
      <p className="text-lg">
        <span className="font-bold">{row.person.name ?? 'Someone'}</span>{' '}
        <span className="font-mono">{row.login}</span>
      </p>
      <p className="text-base text-muted">
        Last signed in {row.lastSignInAt === null ? 'never' : officeTime(row.lastSignInAt)}
      </p>
      {states.map((each) => (
        <p key={each} className="text-base font-semibold text-red">
          {each}
        </p>
      ))}
      {props.mine ? (
        <p className="mt-2 text-base text-muted">
          This is your own login. Change your password from “Your sign-in”.
        </p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          <details>
            <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">
              Reset the password
            </summary>
            <div className="flex flex-col gap-3 pb-2">
              <MailBox on={mail} onChange={setMail} />
              <Said error={reset.error} />
              <button
                type="button"
                className={plain}
                disabled={reset.isPending}
                onClick={() => reset.mutate()}
              >
                {mail
                  ? `Reset ${row.login} and send a new password`
                  : `Reset ${row.login} and show a new password`}
              </button>
            </div>
          </details>
          <Said error={flip.error} />
          <button
            type="button"
            className={plain}
            disabled={flip.isPending}
            onClick={() => flip.mutate()}
          >
            {row.off ? `Switch ${row.login} on` : `Switch ${row.login} off`}
          </button>
        </div>
      )}
    </li>
  );
}

/** Your own sign-in: change your password. (Sri, 11 Dec 2026: no authenticator app.) */
export function MySignIn() {
  const mine = useQuery({ queryKey: ['my-login'], queryFn: fetchMyLogin });

  if (mine.isPending) return <Loading page what="your sign-in" />;
  if (mine.isError) {
    return noSignal(mine.error) ? (
      <NoSignal page onRetry={() => void mine.refetch()} />
    ) : (
      <Failed
        page
        title="Your sign-in could not be loaded."
        onRetry={() => void mine.refetch()}
        error={mine.error}
      />
    );
  }
  const login = mine.data;
  return (
    <>
      <h1 className="text-4xl font-bold">Your sign-in</h1>
      {login.login === null ? (
        <p className="mt-3 text-lg">
          You have no login of your own yet. Ask the admin of the office to give you one.
        </p>
      ) : (
        <>
          <p className="mt-2 text-lg text-muted">
            Login name <span className="font-mono font-bold text-ink">{login.login}</span> ·
            password set {officeTime(login.passwordSetAt)}
          </p>
          <div className="mt-6 max-w-2xl">
            <ChangePassword />
          </div>
        </>
      )}
    </>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const change = useMutation({
    mutationFn: () => changeMyPassword(current, next),
    onSuccess: () => {
      setCurrent('');
      setNext('');
      setAgain('');
    },
  });
  return (
    <Card title="Change your password">
      <SecretInput
        label="Your password now"
        className={field}
        autoComplete="current-password"
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <SecretInput
        label="New password (at least 10 letters)"
        className={field}
        autoComplete="new-password"
        value={next}
        onChange={(event) => setNext(event.target.value)}
      />
      <SecretInput
        label="The new password again"
        className={field}
        autoComplete="new-password"
        value={again}
        onChange={(event) => setAgain(event.target.value)}
      />
      {again !== '' && again !== next && (
        <p className="text-lg font-semibold text-red">The two new passwords are not the same.</p>
      )}
      <Said error={change.error} />
      {change.isSuccess && <Done>Your password is changed. Use it from your next sign-in.</Done>}
      <button
        type="button"
        className={strong}
        disabled={current === '' || next.length < 10 || next !== again || change.isPending}
        onClick={() => change.mutate()}
      >
        Change my password
      </button>
    </Card>
  );
}

import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { setupState, setUpOffice } from '../api';
import { Loading } from '../ui/states';
import { field, Said, strong } from '../ui/words';

/** The token travels after the `#` of the setup link, so it never reaches a server's log. */
function tokenFromAddress(): string | null {
  const found = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
  if (found !== null) {
    // Taken out of the address bar at once: it should not stay in the history of the browser.
    window.history.replaceState(null, '', window.location.pathname);
  }
  return found;
}

/**
 * The first-visit setup (Batch 16): the office is named, and its first admin chooses a login and a
 * password, here, once. After that the page only says the office is set up, and points to sign-in.
 */
export function SetupScreen() {
  const [token] = useState(tokenFromAddress);
  const state = useQuery({ queryKey: ['setup'], queryFn: setupState });
  const [organisation, setOrganisation] = useState('');
  const [office, setOffice] = useState('');
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');

  const go = useMutation({
    mutationFn: () =>
      setUpOffice({
        token: token ?? '',
        organisation: { name: organisation },
        office: { name: office },
        admin: { name, login, password },
      }),
  });

  useEffect(() => {
    document.title = 'Set up the office';
  }, []);

  if (state.isPending) return <Loading page what="the setup" />;

  const frame = (title: string, body: React.ReactNode) => (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center p-6">
      <p className="font-display text-xl text-muted">Chairman&rsquo;s Office</p>
      <h1 className="mt-1 text-4xl font-bold tracking-tight">{title}</h1>
      {body}
    </main>
  );

  if (go.isSuccess) {
    return frame(
      'The office is set up',
      <>
        <p className="mt-4 text-lg">
          {go.data.officeName} is ready. Sign in as <strong>{go.data.login}</strong> with the
          password you chose. Then open Admin → Connections to connect Microsoft 365.
        </p>
        <Link to="/signin" className={`${strong} mt-6 inline-flex items-center justify-center`}>
          Sign in
        </Link>
      </>,
    );
  }

  if (state.data?.setUp === true) {
    return frame(
      'This office is already set up',
      <>
        <p className="mt-4 text-lg">{state.data.officeName} is set up. Sign in instead.</p>
        <Link to="/signin" className={`${strong} mt-6 inline-flex items-center justify-center`}>
          Sign in
        </Link>
      </>,
    );
  }

  if (token === null) {
    return frame(
      'Set up the office',
      <p className="mt-4 text-lg">
        Open the setup link you were given: it carries a code that only whoever installed the server
        has.
      </p>,
    );
  }

  const mismatch = again !== '' && again !== password;
  const ready =
    organisation.trim().length >= 2 &&
    office.trim().length >= 2 &&
    name.trim().length >= 2 &&
    login.trim().length >= 3 &&
    password.length >= 10 &&
    again === password;
  const text = (label: string, value: string, set: (next: string) => void, extra = {}) => (
    <label className="flex flex-col gap-1 text-lg font-semibold">
      {label}
      <input
        className={field}
        value={value}
        onChange={(event) => set(event.target.value)}
        {...extra}
      />
    </label>
  );

  return frame(
    'Set up the office',
    <form
      className="mt-6 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        go.mutate();
      }}
    >
      <p className="text-lg text-muted">
        This is done once. You become the office&rsquo;s first admin.
      </p>
      {text('Name of the organisation', organisation, setOrganisation, {
        placeholder: 'St. Mary’s Group',
      })}
      {text('Name of the office', office, setOffice, { placeholder: 'Chairman’s Office' })}
      {text('Your name', name, setName, { autoComplete: 'name' })}
      {text('Your login name', login, setLogin, {
        autoComplete: 'username',
        autoCapitalize: 'none',
      })}
      <p className="text-lg text-muted">
        A password of at least 10 letters. A few plain words you will remember are good.
      </p>
      {text('Your password', password, setPassword, {
        type: 'password',
        autoComplete: 'new-password',
      })}
      {text('The password again', again, setAgain, {
        type: 'password',
        autoComplete: 'new-password',
      })}
      {mismatch && (
        <p className="text-lg font-semibold text-red">The two passwords are not the same.</p>
      )}
      <Said error={go.error} />
      <button type="submit" className={strong} disabled={!ready || go.isPending}>
        Set up the office
      </button>
    </form>,
  );
}

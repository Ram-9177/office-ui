import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { askForReset, resetWithLink } from '../api';
import { SecretInput } from '../ui/SecretInput';
import { field, Said, strong } from '../ui/words';
import { Register, Stamp } from './SignIn';

/** The sign-in page's frame: the register beside the form on a laptop, a small stamp on a phone. */
function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-paper lg:grid-cols-[1.05fr_1fr]">
      <Register />
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="lg:hidden">
            <Stamp small />
          </div>
          <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl lg:mt-0">{title}</h1>
          {children}
          <p className="mt-6 text-base">
            <Link
              to="/signin"
              className="inline-flex min-h-11 items-center font-semibold text-blue underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}

/**
 * "Forgot your password?" (Sri, 8 Dec 2026): the login name goes to the server, which mails a link to the
 * person's own address if it has one. The answer is the same whatever the name, so nothing is learned here.
 */
export function ForgotScreen() {
  const [login, setLogin] = useState('');
  const ask = useMutation({ mutationFn: () => askForReset(login.trim()) });
  return (
    <Frame title="Forgot your password?">
      <p className="mt-3 text-lg text-muted">
        Type your login name or email. If your login has an email address, a link to choose a new
        password goes to it.
      </p>
      {ask.data !== undefined ? (
        <p role="status" className="mt-6 rounded-xl border-2 border-blue bg-card px-4 py-3 text-lg">
          {ask.data.said}
        </p>
      ) : (
        <form
          className="mt-6 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (login.trim() !== '') ask.mutate();
          }}
        >
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Login name or email
            <input
              className={field}
              autoComplete="username"
              autoCapitalize="none"
              value={login}
              onChange={(event) => setLogin(event.target.value)}
            />
          </label>
          <Said error={ask.error} />
          <button type="submit" className={`${strong} min-h-12`} disabled={ask.isPending}>
            {ask.isPending ? 'Sending…' : 'Send me a link'}
          </button>
        </form>
      )}
    </Frame>
  );
}

/** The link's code travels after the `#`, so it never reaches a server's log; it leaves the address bar at once. */
function codeFromAddress(): string | null {
  const found = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
  if (window.location.hash !== '') window.history.replaceState(null, '', window.location.pathname);
  return found;
}

/** The page the mailed link opens: choose a new password, twice. */
export function ResetScreen() {
  const [token] = useState(codeFromAddress);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const save = useMutation({ mutationFn: () => resetWithLink(token ?? '', password) });
  const mismatch = again !== '' && again !== password;
  if (token === null) {
    return (
      <Frame title="Choose a new password">
        <p role="status" className="mt-4 text-lg">
          Open the link from the mail you were sent. To get a new one, use “Forgot your password?”
          on the sign-in page.
        </p>
      </Frame>
    );
  }
  return (
    <Frame title="Choose a new password">
      {save.data !== undefined ? (
        <p role="status" className="mt-6 rounded-xl border-2 border-blue bg-card px-4 py-3 text-lg">
          {save.data.said}
        </p>
      ) : (
        <form
          className="mt-6 flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <SecretInput
            label="New password (at least 10 letters)"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <SecretInput
            label="The same again"
            autoComplete="new-password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
          />
          {mismatch && (
            <p className="text-lg font-semibold text-red">The two passwords are not the same.</p>
          )}
          <Said error={save.error} />
          <button
            type="submit"
            className={`${strong} min-h-12`}
            disabled={password.length < 10 || again !== password || save.isPending}
          >
            {save.isPending ? 'Saving…' : 'Save my new password'}
          </button>
        </form>
      )}
    </Frame>
  );
}

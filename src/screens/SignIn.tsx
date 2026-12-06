import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { codeOf, noSignal, sentenceOf, setupState, signInFirst, signInWith } from '../api';
import { insideOffice } from '../menu';
import { session } from '../session';
import { field, strong } from '../ui/words';

type Step = 'password' | 'code' | 'change';

/**
 * The office's own sign-in: a login name and a password; then, for whoever set one up, the code of an
 * authenticator app; and, the first time, a password of one's own in place of the one given.
 * The pass it gives is kept in memory only: reloading the page signs the person out.
 */
export function SignInForm({ dev }: { dev: boolean }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [step, setStep] = useState<Step>('password');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [again, setAgain] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  // Batch 16: a server whose office is not set up yet says so here, before anyone types.
  const setup = useQuery({ queryKey: ['setup'], queryFn: setupState });

  const done = (pass: string) => {
    session.signIn(pass);
    void navigate(insideOffice(params.get('returnTo')), { replace: true });
  };
  const withCode = step === 'code' || code !== '' ? { code } : {};
  const go = useMutation({
    mutationFn: () =>
      step === 'change'
        ? signInFirst({ login, password, newPassword, ...withCode })
        : signInWith({ login, password, ...withCode }),
    onSuccess: (signed) => done(signed.pass),
    onError: (error) => {
      const why = codeOf(error);
      if (why === 'CODE_NEEDED') {
        setStep('code');
        setSaid(null);
        return;
      }
      if (why === 'PASSWORD_MUST_CHANGE') {
        setStep('change');
        setSaid(sentenceOf(error) ?? null);
        return;
      }
      setSaid(
        noSignal(error)
          ? 'No signal. The office server cannot be reached. Try again in a moment.'
          : (sentenceOf(error) ?? 'You could not be signed in. Try again.'),
      );
    },
  });
  const mismatch = step === 'change' && again !== '' && again !== newPassword;
  const ready =
    login.trim() !== '' &&
    password !== '' &&
    (step !== 'code' || code.replace(/\s/g, '').length === 6) &&
    (step !== 'change' || (newPassword.length >= 10 && again === newPassword));

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center p-6">
      <p className="font-display text-xl text-muted">Chairman&rsquo;s Office</p>
      <h1 className="mt-1 text-4xl font-bold tracking-tight">
        {step === 'change' ? 'Choose your own password' : 'Sign in to the Chairman’s Office'}
      </h1>
      {setup.data?.setUp === false && (
        <p role="status" className="mt-4 rounded-xl bg-paper px-4 py-3 text-lg font-semibold">
          This office is not set up yet. Open the setup link you were given.
        </p>
      )}
      <form
        className="mt-6 flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setSaid(null);
          go.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Login name
          <input
            className={field}
            autoComplete="username"
            autoCapitalize="none"
            value={login}
            readOnly={step !== 'password'}
            onChange={(event) => setLogin(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          {step === 'change' ? 'The password you were given' : 'Password'}
          <input
            className={field}
            type="password"
            autoComplete="current-password"
            value={password}
            readOnly={step !== 'password'}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {step === 'code' && (
          <label className="flex flex-col gap-1 text-lg font-semibold">
            The six-digit code your authenticator app shows now
            <input
              className={`${field} font-mono tracking-widest`}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
        )}
        {step === 'change' && (
          <>
            <p className="text-lg text-muted">
              At least 10 letters. A few plain words you will remember are good: “monsoon over the
              godavari”.
            </p>
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Your new password
              <input
                className={field}
                type="password"
                autoComplete="new-password"
                autoFocus
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-lg font-semibold">
              The new password again
              <input
                className={field}
                type="password"
                autoComplete="new-password"
                value={again}
                onChange={(event) => setAgain(event.target.value)}
              />
            </label>
            {mismatch && (
              <p className="text-lg font-semibold text-red">
                The two new passwords are not the same.
              </p>
            )}
          </>
        )}
        {said !== null && (
          <p
            role="alert"
            className="rounded-xl bg-red-tint px-4 py-3 text-lg font-semibold text-red"
          >
            {said}
          </p>
        )}
        <button type="submit" className={strong} disabled={!ready || go.isPending}>
          {step === 'change' ? 'Save my password and sign in' : 'Sign in'}
        </button>
        {step !== 'password' && (
          <button
            type="button"
            className="min-h-11 text-lg font-semibold underline"
            onClick={() => {
              setStep('password');
              setPassword('');
              setCode('');
              setNewPassword('');
              setAgain('');
              setSaid(null);
            }}
          >
            Start again
          </button>
        )}
      </form>
      <p className="mt-6 text-base text-muted">
        Forgot your password, or changed your phone? Ask the admin of the office to reset your
        login.
      </p>
      {dev && (
        <p className="mt-4 text-base">
          <Link to="/dev" className="font-semibold underline">
            Development only: pick a made-up person instead
          </Link>
        </p>
      )}
    </main>
  );
}

/** Where a person with no pass lands: the dev page in development, the sign-in everywhere else. */
export const SignIn = ({ dev }: { dev: boolean }) =>
  dev ? <Navigate to="/dev" replace /> : <SignInForm dev={false} />;

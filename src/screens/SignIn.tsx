import { useSession } from '../session';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { codeOf, noSignal, sentenceOf, setupState, signInFirst, signInWith } from '../api';
import { insideOffice } from '../menu';
import { session } from '../session';
import { field, strong } from '../ui/words';
import { SecretInput } from '../ui/SecretInput';

type Step = 'password' | 'code' | 'change';

/**
 * The office's own sign-in: a login name and a password; then, for whoever set one up, the code of an
 * authenticator app; and, the first time, a password of one's own in place of the one given.
 * The pass it gives is kept in memory only: reloading the page signs the person out.
 */
export function SignInForm({ dev }: { dev: boolean }) {
  const { ended } = useSession();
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
  // Only the new password waits for both boxes to match; otherwise the button says what is missing.
  const blocked = step === 'change' && (newPassword.length < 10 || again !== newPassword);
  const missing =
    login.trim() === '' || password === ''
      ? 'Type your login name or email, and your password.'
      : step === 'code' && code.replace(/\s/g, '').length !== 6
        ? 'Type the six digits your authenticator app shows now.'
        : null;

  return (
    <main className="grid min-h-dvh bg-paper lg:grid-cols-[1.05fr_1fr]">
      <Register />
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center gap-3 lg:hidden">
            <Stamp small />
          </div>
          <h1 className="mt-6 text-3xl lg:mt-0 font-bold tracking-tight sm:text-4xl">
            {step === 'change' ? 'Choose your own password' : 'Sign in to the Chairman’s Office'}
          </h1>
          {ended === 'idle' && (
            <p role="status" className="mt-4 rounded-xl bg-paper px-4 py-3 text-lg font-semibold">
              You were signed out after 15 minutes without use, and this page forgot what it showed.
              Sign in again to go on.
            </p>
          )}
          {setup.data?.setUp === false && (
            <p role="status" className="mt-4 rounded-xl bg-paper px-4 py-3 text-lg font-semibold">
              This office is not set up yet. Open the setup link you were given.
            </p>
          )}
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (missing !== null) {
                setSaid(missing);
                return;
              }
              setSaid(null);
              go.mutate();
            }}
          >
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Login name or email
              <input
                className={field}
                autoComplete="username"
                autoCapitalize="none"
                value={login}
                readOnly={step !== 'password'}
                onChange={(event) => {
                  setLogin(event.target.value);
                  if (said === missing) setSaid(null);
                }}
              />
            </label>
            <SecretInput
              label={step === 'change' ? 'The password you were given' : 'Password'}
              className={field}
              autoComplete="current-password"
              value={password}
              readOnly={step !== 'password'}
              onChange={(event) => {
                setPassword(event.target.value);
                if (said === missing) setSaid(null);
              }}
            />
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
                  At least 10 letters. A few plain words you will remember are good: “monsoon over
                  the godavari”.
                </p>
                <SecretInput
                  label="Your new password"
                  className={field}
                  autoComplete="new-password"
                  autoFocus
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
                <SecretInput
                  label="The new password again"
                  className={field}
                  autoComplete="new-password"
                  value={again}
                  onChange={(event) => setAgain(event.target.value)}
                />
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
            <button
              type="submit"
              className={`${strong} mt-2 min-h-12`}
              disabled={blocked || go.isPending}
            >
              {go.isPending
                ? 'Signing in…'
                : step === 'change'
                  ? 'Save my password and sign in'
                  : 'Sign in'}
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
          <p className="mt-6 text-base">
            <Link
              to="/forgot"
              className="inline-flex min-h-11 items-center font-semibold text-blue underline"
            >
              Forgot your password?
            </Link>
          </p>
          <p className="text-base text-muted">
            Changed your phone, or no email address on your record? Ask the admin to reset your
            login.
          </p>
          {dev && (
            <p className="mt-4 text-base">
              <Link to="/dev" className="inline-flex min-h-11 items-center font-semibold underline">
                Development only: pick a made-up person instead
              </Link>
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

/** The round ink stamp the office presses on a Final: the app's mark on the sign-in page. */
export function Stamp({ small = false }: { small?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 -rotate-12 items-center justify-center rounded-full border-[3px] border-stamp font-stamp font-bold tracking-[0.18em] text-stamp uppercase ${
        small ? 'size-14 text-[0.6rem]' : 'size-28 text-lg'
      }`}
    >
      <span className="flex size-[85%] flex-col items-center justify-center rounded-full border border-stamp leading-tight">
        <span>Final</span>
        {!small && <span className="mt-1 text-[0.7rem] font-normal tracking-[0.1em]">6 Dec</span>}
      </span>
    </span>
  );
}

/**
 * A page of the inward register, as the office keeps it: what the app is for, shown rather than said.
 * Made-up lines only; it is a picture and is hidden from screen readers.
 */
export function Register() {
  const lines: [string, string, string][] = [
    ['IN/2026-27/0041', '2 Dec', 'District Collector, Guntur'],
    ['IN/2026-27/0042', '3 Dec', 'State Bank of India, Tenali'],
    ['IN/2026-27/0043', '4 Dec', 'NAAC, Bengaluru'],
    ['IN/2026-27/0044', '5 Dec', 'District Fire Officer'],
    ['IN/2026-27/0045', '6 Dec', 'Board of Trustees'],
  ];
  return (
    <section
      aria-hidden
      className="relative hidden overflow-hidden bg-night lg:flex lg:flex-col lg:justify-center lg:px-14"
    >
      <div className="relative mx-auto w-full max-w-lg -rotate-1 rounded-md bg-sheet px-10 pt-9 pb-12 font-ledger text-pen shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)]">
        <div className="absolute inset-y-0 left-16 w-px bg-rule/60" />
        <p className="pl-10 text-sm tracking-[0.2em] text-pencil uppercase">Inward register</p>
        <ul className="mt-5">
          {lines.map(([number, day, party]) => (
            <li
              key={number}
              className="grid grid-cols-[7.5rem_3rem_1fr] gap-3 border-b border-ruled py-2.5 pl-10 text-[0.95rem]"
            >
              <span className="font-mono text-[0.8rem] text-pencil">{number}</span>
              <span className="text-pencil">{day}</span>
              <span className="truncate">{party}</span>
            </li>
          ))}
        </ul>
        <div className="absolute -right-6 -bottom-8">
          <Stamp />
        </div>
      </div>
      <p className="mx-auto mt-14 max-w-lg text-2xl leading-snug font-semibold text-white">
        Every paper of the office, each version, and where it went.
      </p>
      <p className="mx-auto mt-2 max-w-lg text-lg text-white/75">
        Kept in the office&rsquo;s own Microsoft account. Signed, stamped and dated.
      </p>
    </section>
  );
}

/** Where a person with no pass lands: the dev page in development, the sign-in everywhere else. */
export const SignIn = ({ dev }: { dev: boolean }) =>
  dev ? <Navigate to="/dev" replace /> : <SignInForm dev={false} />;

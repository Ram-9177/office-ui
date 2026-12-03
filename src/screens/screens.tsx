import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { insideOffice } from '../menu';
import { session } from '../session';
import { Loading } from '../ui/states';

/**
 * Where a person lands when there is no pass. The office's own sign-in (a login and a password for each
 * person) is its own batch of the build plan. Until it is built, a pass comes only from the dev page,
 * which exists only in development.
 */
export const SignIn = ({ dev }: { dev: boolean }) =>
  dev ? (
    <Navigate to="/dev" replace />
  ) : (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center p-6">
      <h1 className="font-display text-4xl tracking-tight">
        Sign in to the Chairman&rsquo;s Office
      </h1>
      <p className="mt-3 text-lg text-muted">
        Signing in is not built yet. Ask the admin of the office how to open the app.
      </p>
    </main>
  );

/**
 * `/sso-callback`: where a sign-in hands over the pass, in the part of the address after "#"
 * (`#token=…&returnTo=…`). It reads the pass, takes it out of the address bar at once, and goes on to
 * `returnTo` only if that is a place inside this app.
 */
export function SsoCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    const handed = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    // Out of the address bar and out of the history before anything else happens.
    window.history.replaceState(null, '', window.location.pathname);
    const pass = handed.get('token');
    if (pass !== null && pass !== '') session.signIn(pass);
    void navigate(insideOffice(handed.get('returnTo')), { replace: true });
  }, [navigate]);

  return <Loading what="your sign-in" />;
}

import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { insideOffice } from '../menu';
import { session } from '../session';
import { Loading } from '../ui/states';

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

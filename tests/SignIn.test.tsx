import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { BABU, FARAH, fakeApi, no, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const sent = (url: string) => calls.filter((call) => call.method === 'POST' && call.url === url);
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const LOGIN = {
  id: 'login-1',
  person: { id: BABU.person.id, name: 'Babu' },
  login: 'babu',
  mustChange: false,
  authenticator: 'off' as const,
  locked: false,
  lockedUntil: null,
  off: false,
  passwordSetAt: '2026-11-11T03:00:00.000Z',
  lastSignInAt: null,
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('signing in, outside development', () => {
    it('a name and a password; the pass is kept in memory and the person lands where they asked', async () => {
      office((call) =>
        call.url === '/signin'
          ? { status: 200, data: { pass: 'pass-of-babu', expiresAt: 'x' } }
          : undefined,
      );
      at('/signin?returnTo=%2Finbox');
      render(<App dev={false} />);

      expect(
        await screen.findByRole('heading', { name: 'Sign in to the Chairman’s Office' }),
      ).toBeTruthy();
      const go = screen.getByRole('button', { name: 'Sign in' });
      // The button never looks switched off: pressed too early, it says what is missing.
      expect((go as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(go);
      expect(screen.getByRole('alert').textContent).toBe(
        'Type your login name or email, and your password.',
      );
      expect(sent('/signin')).toHaveLength(0);
      type('Login name or email', 'babu');
      type('Password', 'monsoon over the godavari');
      fireEvent.click(go);

      expect(await screen.findByRole('heading', { name: 'Inbox' })).toBeTruthy();
      expect(sent('/signin')[0]?.body).toEqual({
        login: 'babu',
        password: 'monsoon over the godavari',
      });
      expect(session.get().pass).toBe('pass-of-babu');
      expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
      expect(screen.queryByText(/made-up person/)).toBeNull();
    });

    it('the eye shows the password as typed, and hides it again', async () => {
      at('/signin');
      render(<App dev={false} />);
      await screen.findByRole('heading', { name: 'Sign in to the Chairman’s Office' });
      type('Password', 'monsoon over the godavari');
      const box = screen.getByLabelText<HTMLInputElement>('Password');
      expect(box.type).toBe('password');
      // The eye is not part of the box's label: a screen reader says "Password", nothing more.
      expect(box.labels?.[0]?.querySelector('button')).toBeNull();
      expect(box.labels?.[0]?.textContent).toBe('Password');
      const eye = screen.getByRole('button', { name: 'Show the password' });
      expect(eye.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(eye);
      expect(box.type).toBe('text');
      expect(box.value).toBe('monsoon over the godavari');
      const shut = screen.getByRole('button', { name: 'Hide the password' });
      expect(shut.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(shut);
      expect(box.type).toBe('password');
    });

    it('a wrong try is said in the server’s words; nothing is cleared but the alert', async () => {
      office((call) =>
        call.url === '/signin'
          ? no(401, 'NOT_RIGHT', 'That login name, password or code is not right.')
          : undefined,
      );
      at('/');
      render(<App dev={false} />);
      type(
        await screen.findByText('Login name or email').then(() => 'Login name or email'),
        'babu',
      );
      type('Password', 'wrong');
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

      expect(
        await screen.findByText('That login name, password or code is not right.'),
      ).toBeTruthy();
      expect(screen.getByLabelText<HTMLInputElement>('Login name or email').value).toBe('babu');
      expect(session.get().pass).toBeNull();
    });

    it('with an authenticator, the code is asked for next and sent with the password', async () => {
      office((call) => {
        if (call.url !== '/signin') return undefined;
        return (call.body as { code?: string }).code === undefined
          ? no(401, 'CODE_NEEDED', 'Type the six-digit code your authenticator app shows now.')
          : { status: 200, data: { pass: 'pass-of-babu', expiresAt: 'x' } };
      });
      at('/');
      render(<App dev={false} />);
      type(
        await screen.findByText('Login name or email').then(() => 'Login name or email'),
        'babu',
      );
      type('Password', 'monsoon over the godavari');
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

      const code = await screen.findByLabelText(
        'The six-digit code your authenticator app shows now',
      );
      expect(screen.getByLabelText<HTMLInputElement>('Password').readOnly).toBe(true);
      fireEvent.change(code, { target: { value: '123 456' } });
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

      expect(
        await screen.findByRole('heading', { name: /^Good (morning|afternoon|evening)(, \S+)?$/ }),
      ).toBeTruthy();
      expect(sent('/signin')[1]?.body).toEqual({
        login: 'babu',
        password: 'monsoon over the godavari',
        code: '123 456',
      });
    });

    it('a password given to start with: a new one is chosen, typed twice, and sent in the same step', async () => {
      office((call) => {
        if (call.url === '/signin') {
          return no(
            409,
            'PASSWORD_MUST_CHANGE',
            'This password was given to you to start with. Choose your own password now.',
          );
        }
        if (call.url === '/signin/first')
          return { status: 200, data: { pass: 'pass-of-babu', expiresAt: 'x' } };
        return undefined;
      });
      at('/');
      render(<App dev={false} />);
      type(
        await screen.findByText('Login name or email').then(() => 'Login name or email'),
        'babu',
      );
      type('Password', 'abcd-efgh-jkmn');
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

      expect(await screen.findByRole('heading', { name: 'Choose your own password' })).toBeTruthy();
      const save = screen.getByRole('button', { name: 'Save my password and sign in' });
      type('Your new password', 'monsoon over the godavari');
      type('The new password again', 'monsoon over the godavary');
      expect(screen.getByText('The two new passwords are not the same.')).toBeTruthy();
      expect((save as HTMLButtonElement).disabled).toBe(true);
      type('The new password again', 'monsoon over the godavari');
      fireEvent.click(save);

      expect(
        await screen.findByRole('heading', { name: /^Good (morning|afternoon|evening)(, \S+)?$/ }),
      ).toBeTruthy();
      expect(sent('/signin/first')[0]?.body).toEqual({
        login: 'babu',
        password: 'abcd-efgh-jkmn',
        newPassword: 'monsoon over the godavari',
      });
    });

    it('signing out ends the pass on the server, forgets it here, and goes back to the sign-in', async () => {
      session.signIn('pass-of-babu');
      at('/');
      render(<App dev={false} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

      expect(
        await screen.findByRole('heading', { name: 'Sign in to the Chairman’s Office' }),
      ).toBeTruthy();
      expect(session.get().pass).toBeNull();
      // Every pass of this person ends on the server too, on every device.
      expect(sent('/me/sign-out')).toHaveLength(1);
    });

    it('signs out here even when the server cannot be reached', async () => {
      office((call) =>
        call.url === '/me/sign-out'
          ? { status: 503, data: { error: 'Away', code: 'AWAY' } }
          : undefined,
      );
      session.signIn('pass-of-babu');
      at('/');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
      expect(
        await screen.findByRole('heading', { name: 'Sign in to the Chairman’s Office' }),
      ).toBeTruthy();
      expect(session.get().pass).toBeNull();
    });
  });

  describe('your sign-in', () => {
    it('change your password, and set up the authenticator with the key and a code', async () => {
      office((call) => {
        if (call.url === '/me/login') return { status: 200, data: LOGIN };
        if (call.url === '/me/password') return { status: 200, data: { changed: true } };
        if (call.url === '/me/authenticator') {
          return {
            status: 200,
            data: { key: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', uri: 'otpauth://totp/x' },
          };
        }
        if (call.url === '/me/authenticator/confirm')
          return { status: 200, data: { authenticator: 'on' } };
        return undefined;
      });
      session.signIn('pass-of-babu');
      at('/me/signin');
      render(<App dev={false} />);

      expect(await screen.findByRole('heading', { name: 'Your sign-in' })).toBeTruthy();
      type('Your password now', 'old one here');
      type('New password (at least 10 letters)', 'kites over the krishna');
      type('The new password again', 'kites over the krishna');
      fireEvent.click(screen.getByRole('button', { name: 'Change my password' }));
      expect(
        await screen.findByText('Your password is changed. Use it from your next sign-in.'),
      ).toBeTruthy();
      expect(sent('/me/password')[0]?.body).toEqual({
        current: 'old one here',
        next: 'kites over the krishna',
      });

      fireEvent.click(screen.getByRole('button', { name: 'Set up the authenticator app' }));
      expect((await screen.findByLabelText('Setup key')).textContent).toBe(
        'ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567',
      );
      expect(screen.getByRole('link', { name: 'open it in the app' }).getAttribute('href')).toBe(
        'otpauth://totp/x',
      );
      type('The six-digit code the app shows now', '654321');
      fireEvent.click(screen.getByRole('button', { name: 'Turn the authenticator on' }));
      await waitFor(() =>
        expect(sent('/me/authenticator/confirm')[0]?.body).toEqual({ code: '654321' }),
      );
    });

    it('an admin with no authenticator is sent here from any page, with the reason', async () => {
      office((call) => {
        if (call.url === '/me/login') return { status: 200, data: { ...LOGIN, login: 'farah' } };
        if (call.url === '/people')
          return no(403, 'AUTHENTICATOR_NEEDED', 'Your login needs an authenticator app first.');
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/people');
      render(<App dev={false} />);

      expect(await screen.findByRole('heading', { name: 'Your sign-in' })).toBeTruthy();
      expect((await screen.findByRole('alert')).textContent).toMatch(/Set up an authenticator/);
      expect(window.location.pathname).toBe('/me/signin');
    });

    it('someone with no login of their own is told who gives one', async () => {
      office((call) =>
        call.url === '/me/login' ? { status: 200, data: { login: null } } : undefined,
      );
      session.signIn('pass-of-babu');
      at('/me/signin');
      render(<App dev={false} />);

      expect(await screen.findByText(/You have no login of your own yet/)).toBeTruthy();
    });
  });

  describe('the admin’s logins', () => {
    it('gives a login and shows the first password once; another login can be reset or switched off', async () => {
      office((call) => {
        if (call.url === '/logins' && call.method === 'GET') {
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 100,
              total: 2,
              rows: [
                { ...LOGIN, locked: true, lockedUntil: '2026-11-11T03:30:00.000Z' },
                {
                  ...LOGIN,
                  id: 'login-2',
                  login: 'farah',
                  person: { id: FARAH.person.id, name: 'Ms Farah' },
                },
              ],
            },
          };
        }
        if (call.url === '/people') {
          return {
            status: 200,
            data: { page: 1, pageSize: 100, total: 1, rows: [{ id: 'p-5', name: 'Suresh' }] },
          };
        }
        if (call.url === '/logins' && call.method === 'POST') {
          return {
            status: 201,
            data: {
              ...LOGIN,
              login: 'suresh',
              person: { id: 'p-5', name: 'Suresh' },
              temporaryPassword: 'abcd-efgh-jkmn',
            },
          };
        }
        if (call.url === '/logins/login-1/reset') {
          return { status: 200, data: { ...LOGIN, temporaryPassword: 'wxyz-2345-pqrs' } };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/logins');
      render(<App dev={false} />);

      await screen.findByText('farah');
      const list = screen.getByRole('list', { name: 'Logins of the office' });
      const [babu, farah] = within(list).getAllByRole('listitem');
      expect(within(babu as HTMLElement).getByText(/Resting after five wrong tries/)).toBeTruthy();
      expect(within(farah as HTMLElement).getByText(/This is your own login/)).toBeTruthy();
      expect(within(farah as HTMLElement).queryByText('Reset the password')).toBeNull();
      expect(screen.getByRole('link', { name: 'Logins' })).toBeTruthy();

      await screen.findByRole('option', { name: 'Suresh' });
      type('Person', 'p-5');
      type('Login name (small letters, like babu)', 'suresh');
      fireEvent.click(screen.getByRole('button', { name: 'Give the login' }));
      expect(await screen.findByText('abcd-efgh-jkmn')).toBeTruthy();
      expect(sent('/logins')[0]?.body).toEqual({ userId: 'p-5', login: 'suresh', mail: true });

      fireEvent.click(within(babu as HTMLElement).getByText('Reset the password'));
      fireEvent.click(
        within(babu as HTMLElement).getByLabelText(/Reset the authenticator app too/),
      );
      fireEvent.click(
        within(babu as HTMLElement).getByRole('button', {
          name: 'Reset babu and send a new password',
        }),
      );
      expect(await screen.findByText('wxyz-2345-pqrs')).toBeTruthy();
      expect(sent('/logins/login-1/reset')[0]?.body).toEqual({ authenticator: true, mail: true });
    });

    it('a login sent by mail says where it went and shows no password; one that did not go says why', async () => {
      office((call) => {
        if (call.url === '/logins' && call.method === 'GET')
          return { status: 200, data: { page: 1, pageSize: 50, total: 0, rows: [] } };
        if (call.url === '/people')
          return {
            status: 200,
            data: { page: 1, pageSize: 100, total: 1, rows: [{ id: 'p-5', name: 'Suresh' }] },
          };
        if (call.url === '/logins' && call.method === 'POST') {
          const asked = call.body as { login: string };
          return asked.login === 'suresh'
            ? {
                status: 201,
                data: {
                  ...LOGIN,
                  login: 'suresh',
                  person: { id: 'p-5', name: 'Suresh' },
                  mailedTo: 'suresh@office.example',
                },
              }
            : {
                status: 201,
                data: {
                  ...LOGIN,
                  login: 'suresh2',
                  person: { id: 'p-5', name: 'Suresh' },
                  mailedTo: null,
                  mailProblem:
                    'Suresh has no email address. Add one in People and roles, or hand the password over in person.',
                  temporaryPassword: 'abcd-efgh-jkmn',
                },
              };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/logins');
      render(<App dev={false} />);
      await screen.findByRole('option', { name: 'Suresh' });
      const box = screen.getByLabelText<HTMLInputElement>(
        'Send the login name and first password to their email',
      );
      expect(box.checked).toBe(true);
      type('Person', 'p-5');
      type('Login name (small letters, like babu)', 'suresh');
      fireEvent.click(screen.getByRole('button', { name: 'Give the login' }));
      expect(
        await screen.findByText(
          'Sent to suresh@office.example by email. The password is not shown here.',
        ),
      ).toBeTruthy();
      expect(screen.queryByText(/abcd-efgh/)).toBeNull();

      type('Person', 'p-5');
      type('Login name (small letters, like babu)', 'suresh2');
      fireEvent.click(screen.getByRole('button', { name: 'Give the login' }));
      expect(await screen.findByText('abcd-efgh-jkmn')).toBeTruthy();
      expect(screen.getByText(/Suresh has no email address/)).toBeTruthy();
    });

    it('"Forgot your password?" sends the login name and says what the server said', async () => {
      office((call) =>
        call.url === '/signin/forgot'
          ? {
              status: 202,
              data: {
                said: 'If that login has an email address, a link to choose a new password is on its way. It works once, for 30 minutes.',
              },
            }
          : undefined,
      );
      at('/signin');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('link', { name: 'Forgot your password?' }));
      expect(await screen.findByRole('heading', { name: 'Forgot your password?' })).toBeTruthy();
      type('Login name or email', 'babu');
      fireEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
      expect((await screen.findByRole('status')).textContent).toContain(
        'a link to choose a new password is on its way',
      );
      expect(sent('/signin/forgot')[0]?.body).toEqual({ login: 'babu' });
    });

    it('the mailed link opens a page to choose a new password, with the code taken from the address', async () => {
      office((call) =>
        call.url === '/signin/reset'
          ? { status: 200, data: { said: 'Your password is changed. Sign in with it now.' } }
          : undefined,
      );
      window.history.replaceState(null, '', '/reset#token=made-up-link-code');
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeTruthy();
      // The code leaves the address bar at once.
      expect(window.location.hash).toBe('');
      type('New password (at least 10 letters)', 'rains in vijayawada');
      type('The same again', 'rains in vijayawada');
      fireEvent.click(screen.getByRole('button', { name: 'Save my new password' }));
      expect((await screen.findByRole('status')).textContent).toContain(
        'Your password is changed.',
      );
      expect(sent('/signin/reset')[0]?.body).toEqual({
        token: 'made-up-link-code',
        newPassword: 'rains in vijayawada',
      });
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
    });

    it('office staff have no Logins line', async () => {
      session.signIn('pass-of-babu');
      at('/');
      render(<App dev={false} />);

      expect(await screen.findByRole('link', { name: 'Inbox' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Logins' })).toBeNull();
    });
  });
});

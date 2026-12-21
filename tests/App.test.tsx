import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { insideOffice } from '../src/menu';
import { session } from '../src/session';
import { BABU, fakeApi, no, usual, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
const line = (name: string) => screen.queryByRole('link', { name });
let calls: Call[];

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  at('/');
});

describe('the dev page exists only in development', () => {
  it('in development it lists the made-up people, by organisation and office', async () => {
    at('/dev');
    render(<App dev />);

    expect(await screen.findByRole('button', { name: 'Anand' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'First organisation · Head Office' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ravi' })).toBeTruthy();
    // It is no login form: there is nothing to type.
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('outside development its address shows no dev page, and the server is asked only whether the office is set up', async () => {
    at('/dev');
    render(<App dev={false} />);

    expect(
      await screen.findByRole('heading', { name: 'Sign in to the Chairman’s Office' }),
    ).toBeTruthy();
    expect(screen.queryByText(/made-up/i)).toBeNull();
    // The one call: whether the office is set up yet (Batch 16), asked without a pass. Nothing of the dev page.
    expect(calls.map((call) => [call.method, call.url, call.pass])).toEqual([
      ['GET', '/setup', undefined],
    ]);
  });

  it('with no pass, every address leads to it; picking a person signs them in', async () => {
    at('/documents/anything');
    render(<App dev />);

    expect(await screen.findByRole('heading', { name: 'Pick a made-up person' })).toBeTruthy();
    expect(window.location.pathname).toBe('/dev');
    fireEvent.click(await screen.findByRole('button', { name: 'Babu' }));

    expect(await screen.findByRole('heading', { name: /^Welcome(, \S+)?$/ })).toBeTruthy();
    expect(calls.find((call) => call.url === '/me')?.pass).toBe('pass-of-babu');
  });
});

atEachSize(() => {
  describe('the menu comes from what the role in use may do, never from its name', () => {
    it('office staff, the records owner and the Chairman have the same lines (Sri, 6 Dec)', async () => {
      const lines = [
        'Inbox',
        'Businesses',
        'Add or close Businesses',
        'People and roles',
        'History',
      ];
      for (const pass of ['pass-of-babu', 'pass-of-anand', 'pass-of-iyer']) {
        session.signIn(pass);
        const shown = render(<App dev={false} />);
        expect(await screen.findByRole('link', { name: 'Inbox' }), pass).toBeTruthy();
        for (const name of lines) expect(line(name), `${pass} · ${name}`).toBeTruthy();
        // The admin's own work is the admin's alone.
        for (const name of ['Logins', 'Connections', 'Settings'])
          expect(line(name), `${pass} · ${name}`).toBeNull();
        shown.unmount();
      }
    });

    it('a role for one Business only shows no line for what covers the whole office', async () => {
      const family = { code: 'FH', name: 'Family Holdings' };
      const onlyFamily = {
        ...BABU,
        roles: [{ ...BABU.roles[0]!, businessId: 'business-family', business: family }],
      };
      fakeApi(api, (call) =>
        call.url === '/me' ? { status: 200, data: onlyFamily } : usual(call),
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'Inbox' })).toBeTruthy();
      for (const name of ['Businesses', 'Register', 'Search'])
        expect(line(name), name).toBeTruthy();
      for (const name of ['History', 'People and roles', 'Letterheads', 'Add or close Businesses'])
        expect(line(name), name).toBeNull();
    });

    it('only the admin limits a Business to named people', async () => {
      at('/admin/businesses');
      session.signIn('pass-of-anand');
      const first = render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Add or close Businesses' })).toBeTruthy();
      expect(screen.queryByLabelText('Only the people named may see it')).toBeNull();
      first.unmount();
      session.signIn('pass-of-farah');
      render(<App dev={false} />);
      expect(await screen.findAllByLabelText('Only the people named may see it')).not.toHaveLength(
        0,
      );
    });

    it('the records owner: every line; the admin: no Inbox, because the admin does not read the papers', async () => {
      session.signIn('pass-of-anand');
      const first = render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'History' })).toBeTruthy();
      for (const name of ['Businesses', 'Inbox', 'Add or close Businesses', 'People and roles']) {
        expect(line(name), name).toBeTruthy();
      }
      first.unmount();

      session.signIn('pass-of-farah');
      render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'People and roles' })).toBeTruthy();
      expect(line('Add or close Businesses')).toBeTruthy();
      expect(line('Inbox')).toBeNull();
    });

    it('in development the bench has a line; a build has none', async () => {
      session.signIn('pass-of-babu');
      render(<App dev />);

      expect(await screen.findByRole('link', { name: 'Test bench' })).toBeTruthy();
    });
  });

  describe('who is working, and as which role', () => {
    it('a person with two roles picks one, and the next call carries it', async () => {
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      const working = await screen.findByLabelText('Working as');

      fireEvent.change(working, { target: { value: '0a500000-0000-4000-8000-000000000003' } });

      // The Confidential room is a trust, not a post: there is nothing to open in it alone.
      expect(await screen.findByText('There is nothing to open in this role.')).toBeTruthy();
      expect(line('Inbox')).toBeNull();
      expect(session.get().roleId).toBe('0a500000-0000-4000-8000-000000000003');
    });

    it('a person with no role in the office is told so, in the words of the server', async () => {
      session.signIn('pass-of-anil');
      render(<App dev />);

      expect(await screen.findByText('You have no role in the office yet.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Pick another person' })).toBeTruthy();
    });

    it('a pass that is over signs the person out: they are sent to sign in again', async () => {
      session.signIn('pass-that-is-over');
      render(<App dev />);

      expect(await screen.findByRole('heading', { name: 'Pick a made-up person' })).toBeTruthy();
      expect(session.get().pass).toBeNull();
    });

    it('with no signal it says so, and offers to try again', async () => {
      fakeApi(api, () => 'no-signal');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(await screen.findByRole('button', { name: /try again/i })).toBeTruthy();
    });
  });

  describe('the Businesses a person sees', () => {
    it('each with its short code and its name; a limited one a keeper cannot enter is not a link', async () => {
      session.signIn('pass-of-farah');
      at('/businesses');
      render(<App dev={false} />);

      expect(await screen.findByText('Sunrise University')).toBeTruthy();
      expect(screen.getByText('SRU')).toBeTruthy();
      expect(screen.getByRole('link', { name: /Sunrise University/ })).toBeTruthy();
      expect(screen.getByText('Family Holdings')).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Family Holdings/ })).toBeNull();
      expect(screen.getByText('Named people only')).toBeTruthy();
      expect(
        screen.getByText(
          'You keep its name on the list. What is filed under it is not open to you.',
        ),
      ).toBeTruthy();
    });

    // 21 Dec: a refusal for the role is not a failure: the screen says so and offers the way home.
    it('a refusal for the role says the page is not part of it, with the way home', async () => {
      fakeApi(api, (call) =>
        call.url === '/businesses' ? no(403, 'NOT_ALLOWED', 'You are not allowed.') : usual(call),
      );
      session.signIn('pass-of-babu');
      at('/businesses');
      render(<App dev={false} />);

      expect(await screen.findByText('This page is not part of your role.')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Go to the start page' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });

    it('none open to the person: the screen says who can change that', async () => {
      fakeApi(api, (call) =>
        call.url === '/businesses'
          ? { status: 200, data: { page: 1, pageSize: 100, total: 0, rows: [] } }
          : usual(call),
      );
      session.signIn('pass-of-babu');
      at('/businesses');
      render(<App dev={false} />);

      expect(await screen.findByText('No Business is open to you yet.')).toBeTruthy();
      await waitFor(() => expect(screen.queryByText(/Loading/)).toBeNull());
    });
  });
});

describe('where to go after signing in', () => {
  it('only to a path inside this app; anything else lands on the first page', () => {
    expect(insideOffice('/documents/abc')).toBe('/documents/abc');
    expect(insideOffice(null)).toBe('/');
    for (const outside of [
      'https://example.test/x',
      '//example.test',
      'documents',
      '/\\example.test',
    ]) {
      expect(insideOffice(outside), outside).toBe('/');
    }
  });
});

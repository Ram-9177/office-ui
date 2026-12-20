import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { LoginShown } from '../src/screens/People';
import { session } from '../src/session';
import { fakeApi, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const sent = (method: string, url: string) =>
  calls.filter((call) => call.method === method && call.url === url);

const LAKSHMI = {
  id: 'p-1',
  name: 'Lakshmi',
  email: 'lakshmi@office.in',
  leftAt: null,
  login: { name: 'lakshmi', on: true },
};
const CARD = {
  id: 'p-1',
  name: 'Lakshmi',
  email: 'lakshmi@office.in',
  department: { id: 'd-1', name: 'Internal Audit' },
  leftAt: null,
  login: {
    id: 'l-1',
    person: { id: 'p-1', name: 'Lakshmi' },
    login: 'lakshmi',
    mustChange: true,
    locked: false,
    lockedUntil: null,
    off: false,
    passwordSetAt: '2026-12-05T04:00:00.000Z',
    lastSignInAt: null,
  },
  roles: [
    {
      assignmentId: 'a-1',
      role: 'staff',
      label: 'Office staff',
      business: null,
      startsAt: null,
      endsAt: null,
      live: true,
    },
  ],
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('people: the admin adds a person with a login and roles, and keeps them', () => {
    beforeEach(() => {
      office((call) => {
        if (call.method === 'GET' && call.url === '/people') {
          return { status: 200, data: { page: 1, pageSize: 100, total: 1, rows: [LAKSHMI] } };
        }
        if (call.method === 'GET' && call.url === '/departments') {
          return { status: 200, data: { rows: [{ id: 'd-1', name: 'Internal Audit' }] } };
        }
        if (call.method === 'POST' && call.url === '/people') {
          return {
            status: 201,
            data: {
              id: 'p-2',
              name: 'Gopal',
              login: { ...CARD.login, login: 'gopal', temporaryPassword: 'tea-river-77' },
            },
          };
        }
        if (call.method === 'GET' && call.url === '/people/p-1') return { status: 200, data: CARD };
        if (call.url === '/people/p-1/leave') {
          return { status: 200, data: { ...CARD, leftAt: '2026-12-05T05:00:00.000Z' } };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
    });

    it('lists people with their login, and adds one with a login and two roles in one step', async () => {
      at('/admin/people');
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'People and roles' })).toBeTruthy();
      expect(await screen.findByText('Lakshmi')).toBeTruthy();
      expect(screen.getByText(/Login lakshmi/)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Add a person' }));
      const form = screen.getByRole('region', { name: 'Add a person' });
      fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Gopal' } });
      fireEvent.change(within(form).getByLabelText(/Login name/), { target: { value: 'gopal' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Add another role' }));
      const where = within(form).getAllByLabelText('Where it holds');
      await within(form).findAllByRole('option', { name: /Sunrise University/ });
      fireEvent.change(where[1] as HTMLSelectElement, {
        target: {
          value: (within(where[1] as HTMLElement).getAllByRole('option')[1] as HTMLOptionElement)
            .value,
        },
      });
      fireEvent.change(within(form).getAllByLabelText('Until (optional)')[1] as HTMLInputElement, {
        target: { value: '2027-03-31' },
      });
      fireEvent.click(within(form).getByRole('button', { name: 'Add the person' }));

      expect(await screen.findByText('tea-river-77')).toBeTruthy();
      const body = sent('POST', '/people')[0]?.body as {
        name: string;
        login: string;
        roles: { role: string; businessId: string | null; endsAt?: string }[];
      };
      expect(body.name).toBe('Gopal');
      expect(body.login).toBe('gopal');
      expect(body.roles).toHaveLength(2);
      expect(body.roles[0]).toEqual({ role: 'staff', businessId: null });
      expect(body.roles[1]?.businessId).not.toBeNull();
      expect(body.roles[1]?.endsAt).toBe('2027-03-31T23:59:59+05:30');
    });

    it('adds a person with a name, an email and a mobile: the email is the login, mailed', async () => {
      at('/admin/people');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Add a person' }));
      const form = screen.getByRole('region', { name: 'Add a person' });
      fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Padma' } });
      fireEvent.change(within(form).getByLabelText(/Email/), {
        target: { value: 'padma@office.example' },
      });
      fireEvent.change(within(form).getByLabelText(/Mobile/), {
        target: { value: '+91 98480 12345' },
      });
      expect(within(form).getByLabelText(/leave empty to sign in with the email/)).toBeTruthy();
      expect(
        within(form).getByLabelText<HTMLInputElement>(/Send the login name and first password/)
          .checked,
      ).toBe(true);
      fireEvent.click(within(form).getByRole('button', { name: 'Add the person' }));
      await screen.findByText(/is added/);
      const body = sent('POST', '/people')[0]?.body as Record<string, unknown>;
      expect(body).toMatchObject({
        name: 'Padma',
        email: 'padma@office.example',
        mobile: '+91 98480 12345',
        login: null,
        mail: true,
      });
      expect((body.roles as unknown[]).length).toBe(1);
    });

    it('a person’s page: details, login, roles; marking as left asks first', async () => {
      at('/admin/people/p-1');
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Lakshmi', level: 1 })).toBeTruthy();
      expect(screen.getByRole('region', { name: 'Login' }).textContent).toContain('lakshmi');
      expect(screen.getByRole('region', { name: 'Roles' }).textContent).toContain('Office staff');
      // UAT, 20 Dec: a person with no mobile on record showed "undefined" under their name.
      expect(document.querySelector('main')?.textContent).not.toContain('undefined');

      const leave = screen.getByRole('button', { name: 'Mark as left' });
      expect((leave as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(screen.getByLabelText('Yes, Lakshmi has left'));
      fireEvent.click(leave);
      await screen.findByRole('heading', { name: 'Lakshmi', level: 1 });
      expect(sent('POST', '/people/p-1/leave')).toHaveLength(1);
    });
  });

  describe('people: someone who is not the admin', () => {
    it('the records owner sees no Add a person button', async () => {
      office((call) =>
        call.method === 'GET' && call.url === '/people'
          ? { status: 200, data: { page: 1, pageSize: 100, total: 1, rows: [LAKSHMI] } }
          : undefined,
      );
      session.signIn('pass-of-anand');
      at('/admin/people');
      render(<App dev={false} />);
      expect(await screen.findByText('Lakshmi')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Add a person' })).toBeNull();
    });
  });
});

describe('a login shown once (16 Dec audit)', () => {
  const base = { login: 'padma', mailedTo: null, temporaryPassword: 'M6JW-4RLj-SUfE' };

  it('a mail that did not go is an amber warning, never inside the green of "all done"', () => {
    render(
      <LoginShown
        made={
          {
            ...base,
            mailProblem: 'The mail did not go. Hand the password over in person.',
          } as never
        }
      />,
    );
    const box = screen.getByRole('status');
    expect(box.className).toContain('bg-amber-tint');
    expect(box.className).not.toContain('bg-green-tint');
    expect(within(box).getByText(/The mail did not go/)).toBeTruthy();
    expect(within(box).getByText('M6JW-4RLj-SUfE')).toBeTruthy();
  });

  it('with no problem the box stays green', () => {
    render(<LoginShown made={base as never} />);
    expect(screen.getByRole('status').className).toContain('bg-green-tint');
  });
});

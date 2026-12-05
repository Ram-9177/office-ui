import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { fakeApi, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const TOKEN = 'made-up-setup-token-0123456789abcdef';

let setUp: boolean;
beforeEach(() => {
  session.signOut();
  setUp = false;
  office((call) => {
    if (call.method === 'GET' && call.url === '/setup') {
      return { status: 200, data: { setUp, officeName: setUp ? 'Chairman’s Office' : null } };
    }
    if (call.method === 'POST' && call.url === '/setup') {
      setUp = true;
      return { status: 201, data: { officeName: 'Chairman’s Office', login: 'sri' } };
    }
    return undefined;
  });
});

atEachSize(() => {
  describe('the first-visit setup', () => {
    it('takes the token from the link, out of the address bar at once, and sets up the office', async () => {
      at(`/setup#token=${TOKEN}`);
      render(<App dev={false} />);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Set up the office' }),
      ).toBeTruthy();
      expect(window.location.hash).toBe('');

      type('Name of the organisation', 'St. Mary’s Group');
      type('Name of the office', 'Chairman’s Office');
      type('Your name', 'Sri');
      type('Your login name', 'sri');
      type('Your password', 'monsoon over the godavari');
      type('The password again', 'monsoon over the godav');
      expect(screen.getByText('The two passwords are not the same.')).toBeTruthy();
      const go = screen.getByRole('button', { name: 'Set up the office' });
      expect((go as HTMLButtonElement).disabled).toBe(true);
      type('The password again', 'monsoon over the godavari');
      fireEvent.click(go);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'The office is set up' }),
      ).toBeTruthy();
      expect(calls.find((call) => call.url === '/setup' && call.method === 'POST')?.body).toEqual({
        token: TOKEN,
        organisation: { name: 'St. Mary’s Group' },
        office: { name: 'Chairman’s Office' },
        admin: { name: 'Sri', login: 'sri', password: 'monsoon over the godavari' },
      });
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
    });

    it('without the link, says to open it; no form to fill', async () => {
      at('/setup');
      render(<App dev={false} />);
      expect(await screen.findByText(/Open the setup link you were given/)).toBeTruthy();
      expect(screen.queryByLabelText('Your password')).toBeNull();
    });

    it('once set up, the page only points to sign-in', async () => {
      setUp = true;
      at(`/setup#token=${TOKEN}`);
      render(<App dev={false} />);
      expect(
        await screen.findByRole('heading', { level: 1, name: 'This office is already set up' }),
      ).toBeTruthy();
      expect(screen.queryByLabelText('Your password')).toBeNull();
    });

    it('the sign-in page says when the office is not set up yet', async () => {
      at('/signin');
      render(<App dev={false} />);
      expect(
        await screen.findByText(
          'This office is not set up yet. Open the setup link you were given.',
        ),
      ).toBeTruthy();
    });
  });
});

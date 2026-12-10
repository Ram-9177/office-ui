import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { BABU, fakeApi, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const sent = (method: string, url: string) =>
  calls.find((call) => call.method === method && call.url === url);

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('Vault sync tick and room status', () => {
    it('shows last room sync times and triggers POST /sync/tick', async () => {
      at('/inbox');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'POST' && call.url === '/sync/tick') {
          return {
            status: 200,
            data: {
              arrived: 1,
              changed: 0,
              left: 0,
              versions: 0,
              strays: 0,
              missing: 0,
              read: 1,
              checkedAt: '2026-11-11T03:25:00.000Z',
            },
          };
        }
        return undefined;
      });

      render(<App dev={false} />);
      expect(await screen.findByText(/Synced: inbox/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Bring in Word saves now' }));
      await waitFor(() => expect(sent('POST', '/sync/tick')).toBeTruthy());
      expect(await screen.findByText(/1 new in the Inbox/)).toBeTruthy();
    });

    it('someone who works in one Business only is not offered the office-wide look for Word saves', async () => {
      at('/inbox');
      session.signIn('pass-of-babu');
      const inOneBusiness = {
        ...BABU,
        roles: BABU.roles.map((each) => ({
          ...each,
          businessId: 'business-fh',
          business: { code: 'FH', name: 'Family Holdings' },
        })),
      };
      office((call) => (call.url === '/me' ? { status: 200, data: inOneBusiness } : undefined));

      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Inbox' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Bring in Word saves now' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Look in the Microsoft account' })).toBeNull();
      expect(calls.some((call) => call.url === '/sync/status')).toBe(false);
    });
  });
});

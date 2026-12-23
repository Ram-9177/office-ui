import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, type Connection } from '../src/api';
import { App } from '../src/App';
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
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const NONE = { set: false, opens: false, hint: null, setAt: null, expiresOn: null, daysLeft: null };
const blank = (kind: 'microsoft' | 'ai'): Connection => ({
  kind,
  enabled: false,
  settings: {},
  key: NONE,
  check: null,
  updatedAt: null,
});
const PROVIDERS = [
  { key: 'claude', name: 'Claude', defaultModel: 'claude-haiku-5-5' },
  { key: 'openai', name: 'OpenAI', defaultModel: 'gpt-4o-mini' },
  { key: 'gemini', name: 'Gemini', defaultModel: 'gemini-2.0-flash' },
];
const SECRET = 'made-up~secret~0123456789-SECX';
const pasted = (connection: Connection, more: Partial<Connection> = {}): Connection => ({
  ...connection,
  key: {
    set: true,
    opens: true,
    hint: 'SECX',
    setAt: '2026-12-05T08:00:00.000Z',
    expiresOn: '2027-01-01',
    daysLeft: 26,
  },
  ...more,
});

let microsoft: Connection;
let ai: Connection;
beforeEach(() => {
  session.signOut();
  microsoft = blank('microsoft');
  ai = blank('ai');
  office((call) => {
    if (call.method === 'GET' && call.url === '/connections') {
      return { status: 200, data: { microsoft, ai, providers: PROVIDERS } };
    }
    if (call.method === 'GET' && call.url === '/files/reading')
      return { status: 200, data: READING };
    return undefined;
  });
});

/** Batch 37: 300 GB coming in; how far the reading is, and how full the OneDrive is. */
const READING = {
  papers: { total: 80_000, read: 20_000, noWords: 400, tooBig: 100, waiting: 59_500 },
  readLastHour: 1_200,
  minutesLeft: 2_975,
  space: { usedBytes: 322_122_547_200, totalBytes: 1_099_511_627_776 },
};

atEachSize(() => {
  describe('Admin → Connections', () => {
    it('the admin finds it in the menu; office staff do not', async () => {
      session.signIn('pass-of-farah');
      at('/');
      const { unmount } = render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'Connections' })).toBeTruthy();
      unmount();
      session.signOut();
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      await screen.findAllByRole('link');
      expect(screen.queryByRole('link', { name: 'Connections' })).toBeNull();
    });

    it('adds a Business’s own Microsoft account; it is switched on only after a test that works', async () => {
      let rows: unknown[] = [];
      office((call) => {
        if (call.method === 'GET' && call.url === '/connections') {
          return { status: 200, data: { microsoft, ai, providers: PROVIDERS } };
        }
        if (call.method === 'GET' && call.url === '/mail-accounts')
          return { status: 200, data: { primary: { connected: true, tenantId: 't-1' }, rows } };
        if (call.method === 'POST' && call.url === '/mail-accounts') {
          rows = [
            {
              id: 'acc-1',
              name: 'Sunrise University 365',
              tenantId: 't-2',
              clientId: 'c-2',
              key: { set: true, hint: 'SECX' },
              enabled: false,
              check: null,
            },
          ];
          return { status: 201, data: rows[0] };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/connections');
      render(<App dev={false} />);
      const card = await screen.findByRole('region', { name: 'More Microsoft accounts, for mail' });
      expect(screen.getAllByRole('main')).toHaveLength(1);
      // Every key or secret box has its own eye, to check what was pasted before saving it.
      const boxes = document.querySelectorAll('input[type="password"]').length;
      expect(boxes).toBeGreaterThan(0);
      expect(screen.getAllByRole('button', { name: /^Show the / })).toHaveLength(boxes);
      fireEvent.change(within(card).getByLabelText('Name, as the office calls it'), {
        target: { value: 'Sunrise University 365' },
      });
      fireEvent.change(within(card).getByLabelText('Its tenant id'), { target: { value: 't-2' } });
      fireEvent.change(within(card).getByLabelText('Its client id'), { target: { value: 'c-2' } });
      fireEvent.change(within(card).getByLabelText('Its client secret'), {
        target: { value: SECRET },
      });
      fireEvent.click(within(card).getByRole('button', { name: 'Add the account' }));
      expect(
        await within(card).findByText(/Secret ending SECX · Off · not tested yet/),
      ).toBeTruthy();
      expect(sent('POST', '/mail-accounts')[0]?.body).toEqual({
        name: 'Sunrise University 365',
        tenantId: 't-2',
        clientId: 'c-2',
        secret: SECRET,
      });
      expect(within(card).getByLabelText<HTMLInputElement>('Its client secret').value).toBe('');
      expect(document.body.textContent).not.toContain(SECRET);
      const on = within(card).getByRole<HTMLButtonElement>('button', { name: 'Switch on' });
      expect(on.disabled).toBe(true);
    });

    it('pastes the Microsoft secret, sends it once, and then shows only its last four letters', async () => {
      office((call) => {
        if (call.method === 'GET' && call.url === '/connections') {
          return { status: 200, data: { microsoft, ai, providers: PROVIDERS } };
        }
        if (call.method === 'PUT' && call.url === '/connections/microsoft') {
          microsoft = pasted({ ...microsoft, settings: { tenantId: 't-1', clientId: 'c-1' } }, {});
          return { status: 200, data: microsoft };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/connections');
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { level: 1, name: 'Connections' })).toBeTruthy();
      const card = screen.getByRole('region', { name: 'Microsoft 365' });
      expect(within(card).getByText('No client secret pasted yet.')).toBeTruthy();

      type('Tenant id', 't-1');
      type('Client id', 'c-1');
      type('Client secret', SECRET);
      type('The day the secret expires', '2027-01-01');
      fireEvent.click(within(card).getByRole('button', { name: 'Save' }));

      expect(await within(card).findByText(/••••SECX/)).toBeTruthy();
      expect(sent('PUT', '/connections/microsoft')[0]?.body).toEqual({
        tenantId: 't-1',
        clientId: 'c-1',
        clientSecret: SECRET,
        secretExpiresOn: '2027-01-01',
      });
      // The box is empty again: the secret is never put back on the screen.
      expect(screen.getByLabelText<HTMLInputElement>('Paste a new client secret').value).toBe('');
      expect(document.body.textContent).not.toContain(SECRET);
      // An expiry within 30 days is said in words.
      expect(within(card).getByText(/expires on 1 Jan 2027, in 26 days/)).toBeTruthy();
    });

    it('finds the site’s libraries and picks one', async () => {
      microsoft = pasted({ ...microsoft, settings: { tenantId: 't-1', clientId: 'c-1' } });
      office((call) => {
        if (call.method === 'GET' && call.url === '/connections') {
          return { status: 200, data: { microsoft, ai, providers: PROVIDERS } };
        }
        if (call.url === '/connections/microsoft/site') {
          microsoft = {
            ...microsoft,
            settings: { ...microsoft.settings, siteName: 'Chairman Office' },
          };
          return {
            status: 200,
            data: {
              connection: microsoft,
              libraries: [
                { id: 'drive-1', name: 'Documents' },
                { id: 'drive-2', name: 'Records' },
              ],
            },
          };
        }
        if (call.url === '/connections/microsoft/library') {
          microsoft = {
            ...microsoft,
            settings: { ...microsoft.settings, driveId: 'drive-1', driveName: 'Documents' },
          };
          return { status: 200, data: microsoft };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/connections');
      render(<App dev={false} />);
      await screen.findByRole('heading', { level: 1, name: 'Connections' });
      type('The site’s address', 'https://smru.sharepoint.com/sites/ChairmanOffice');
      fireEvent.click(screen.getByRole('button', { name: 'Find its libraries' }));
      fireEvent.click(await screen.findByRole('radio', { name: 'Documents' }));
      expect(await screen.findByText('Documents', { selector: 'strong' })).toBeTruthy();
      expect(sent('PUT', '/connections/microsoft/library')[0]?.body).toEqual({
        driveId: 'drive-1',
      });
    });

    it('tests, then switches on; a refusal is shown in the server’s own words', async () => {
      ai = pasted({ ...ai, settings: { provider: 'claude', model: 'claude-haiku-5-5' } });
      let tested = false;
      office((call) => {
        if (call.method === 'GET' && call.url === '/connections') {
          return { status: 200, data: { microsoft, ai, providers: PROVIDERS } };
        }
        if (call.url === '/connections/ai/switch' && !tested) {
          return {
            status: 409,
            data: {
              code: 'TEST_FIRST',
              error: 'Test the connection first: it can be switched on once the test passes.',
            },
          };
        }
        if (call.url === '/connections/ai/test') {
          tested = true;
          ai = {
            ...ai,
            check: {
              at: '2026-12-05T08:30:00.000Z',
              ok: true,
              message: 'Connected to Claude (claude-haiku-5-5).',
            },
          };
          return { status: 200, data: ai };
        }
        if (call.url === '/connections/ai/switch') {
          ai = { ...ai, enabled: true };
          return { status: 200, data: ai };
        }
        return undefined;
      });
      session.signIn('pass-of-farah');
      at('/admin/connections');
      render(<App dev={false} />);
      const card = await screen.findByRole('region', { name: 'AI inside the app' });
      fireEvent.click(within(card).getByRole('switch', { name: 'AI inside the app: off' }));
      expect(
        await within(card).findByText(
          'Test the connection first: it can be switched on once the test passes.',
        ),
      ).toBeTruthy();
      fireEvent.click(within(card).getByRole('button', { name: 'Test the connection' }));
      expect(await within(card).findByText(/Test passed at .*Connected to Claude/)).toBeTruthy();
      fireEvent.click(within(card).getByRole('switch', { name: 'AI inside the app: off' }));
      expect(
        await within(card).findByRole('switch', { name: 'AI inside the app: on' }),
      ).toBeTruthy();
      expect(within(card).getByText('On')).toBeTruthy();
    });
  });
});

atEachSize(() => {
  describe('reading the files (Batch 37)', () => {
    it('tells the admin how many files are read, about how long is left, and how full the OneDrive is', async () => {
      session.signIn('pass-of-farah');
      at('/admin/connections');
      render(<App dev={false} />);
      const card = await screen.findByRole('region', {
        name: 'Reading the files, so they can be searched',
      });
      expect(await within(card).findByText(/20,000/)).toBeTruthy();
      expect(card.textContent).toContain('of 80,000 files read');
      expect(card.textContent).toContain('about 2 days');
      expect(card.textContent).toContain('OneDrive: 300 GB used of 1.0 TB (29%)');
      expect(card.textContent).toContain('100 are too big to read');
    });
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, type OfficeSetting } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { fakeApi, no, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/** Admin → Settings: the limits and choices the office's rules use. */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const ROWS: OfficeSetting[] = [
  {
    key: 'ai.confidential',
    label: 'May the AI read papers of the Confidential room (default no)',
    kind: 'yes-no',
    value: false,
    usual: false,
    set: false,
  },
  {
    key: 'mail.most_mb',
    label: 'The largest file, in MB, that is sent by mail through Power Automate (default 20)',
    kind: 'number',
    value: 20,
    usual: 20,
    set: false,
  },
];
const valueOf = (call: Call) => (call.body as { value?: unknown } | undefined)?.value;
const settings = (call: Call): Answer | undefined => {
  if (call.method === 'GET' && call.url === '/settings')
    return { status: 200, data: { rows: ROWS } };
  if (call.method === 'PUT' && call.url === '/settings/mail.most_mb' && valueOf(call) === 500)
    return no(400, 'NOT_ALLOWED_VALUE', 'That value is not allowed for this setting.');
  if (call.method === 'PUT' && call.url.startsWith('/settings/'))
    return { status: 200, data: { key: 'x', value: valueOf(call) } };
  return undefined;
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('Settings', () => {
    it('the admin sees each setting, its value now and its usual value', async () => {
      at('/admin/settings');
      session.signIn('pass-of-farah');
      office(settings);
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeTruthy();
      expect(screen.getByText('Now: No')).toBeTruthy();
      expect(screen.getAllByText(/The usual value/).length).toBe(2);
      expect(screen.getAllByRole('main')).toHaveLength(1);
    });

    it('turns a yes-no setting with one tap, and sends a number as a number', async () => {
      at('/admin/settings');
      session.signIn('pass-of-farah');
      office(settings);
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('switch'));
      fireEvent.change(screen.getByLabelText('Value'), { target: { value: '10' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await new Promise((r) => setTimeout(r, 0));
      expect(calls.find((c) => c.url === '/settings/ai.confidential')?.body).toEqual({
        value: true,
      });
      expect(calls.find((c) => c.url === '/settings/mail.most_mb')?.body).toEqual({ value: 10 });
    });

    it('says the server’s words for a value it does not take', async () => {
      at('/admin/settings');
      session.signIn('pass-of-farah');
      office(settings);
      render(<App dev={false} />);
      fireEvent.change(await screen.findByLabelText('Value'), { target: { value: '500' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('That value is not allowed for this setting.')).toBeTruthy();
    });

    it('is not in the menu of office staff', async () => {
      at('/');
      session.signIn('pass-of-babu');
      office(() => undefined);
      render(<App dev={false} />);
      await screen.findAllByRole('link', { name: /Search/ });
      expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull();
    });
  });
});

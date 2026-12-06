import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { fakeApi, PAPER, SRU, usual, type Answer, type Call } from './support/api';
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
  describe('Mail screen', () => {
    it('shows connected mailboxes, draft-sent-outside notices, and allows connecting, hiding, and filing mail', async () => {
      at('/mail');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === '/mailboxes') {
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 100,
              total: 1,
              rows: [
                {
                  id: 'mb-1',
                  address: 'babu@office.edu',
                  provider: 'standin',
                  visibility: 'office',
                  startDate: '2026-12-01',
                  active: true,
                  owner: { id: 'person-2', name: 'Babu' },
                  lastSyncedAt: '2026-12-04T06:00:00.000Z',
                },
              ],
            },
          };
        }
        if (call.method === 'GET' && call.url === '/mail/notices') {
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 100,
              total: 1,
              rows: [
                {
                  id: 'notice-1',
                  mailId: 'mail-1',
                  documentId: PAPER.id,
                  kind: 'draft_sent_outside',
                  details:
                    'Working paper "Hostel Block DPR" was attached to email "Draft outside" without a stamp.',
                  createdAt: '2026-12-04T06:10:00.000Z',
                },
              ],
            },
          };
        }
        if (call.method === 'GET' && call.url === '/mail') {
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 100,
              total: 1,
              rows: [
                {
                  id: 'mail-1',
                  internetMessageId: '<msg-1@example.edu>',
                  subject: 'UGC grant approval letter',
                  sender: 'grants@ugc.example.edu',
                  recipients: 'babu@office.edu',
                  folder: 'Inbox',
                  sentAt: '2026-12-02T09:00:00.000Z',
                  bodyPreview: 'Please find approved hostel grant enclosed.',
                  bodyText: 'Please find approved hostel grant enclosed.',
                  attachments: [],
                  mailboxCount: 2,
                  visibility: 'office',
                  hidden: false,
                  filedDocumentId: null,
                },
              ],
            },
          };
        }
        if (call.method === 'POST' && call.url === '/mailboxes') {
          return {
            status: 201,
            data: {
              id: 'mb-2',
              address: 'new@office.edu',
              provider: 'standin',
              visibility: 'office',
              startDate: '2026-12-01',
              active: true,
              owner: { id: 'person-2', name: 'Babu' },
              lastSyncedAt: null,
            },
          };
        }
        if (call.method === 'POST' && call.url === '/mailboxes/mb-1/sync') {
          return {
            status: 200,
            data: {
              mailboxId: 'mb-1',
              imported: 0,
              deduplicated: 0,
              outwardAdded: 0,
              draftNotices: 0,
            },
          };
        }
        if (call.method === 'POST' && call.url === '/mail/mail-1/hide') {
          return { status: 200, data: { id: 'mail-1', hidden: true } };
        }
        return undefined;
      });

      render(<App dev={false} />);
      await screen.findByRole('heading', { name: 'Mail' });
      expect(await screen.findByText('babu@office.edu')).toBeTruthy();
      expect(await screen.findByText('UGC grant approval letter')).toBeTruthy();
      expect(screen.getByText('In 2 mailboxes')).toBeTruthy();
      expect(screen.getByText(/Unstamped working drafts sent outside/)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: /Sync now/i }));
      await waitFor(() => expect(sent('POST', '/mailboxes/mb-1/sync')).toBeDefined());

      fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
      await waitFor(() => expect(sent('POST', '/mail/mail-1/hide')).toBeDefined());

      fireEvent.change(screen.getByLabelText('Email address'), {
        target: { value: 'new@office.edu' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Connect mailbox' }));
      await waitFor(() => expect(sent('POST', '/mailboxes')).toBeDefined());
    });

    it('connects a Business mailbox under its own Microsoft account, and says why a mailbox stopped', async () => {
      at('/mail');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === '/mailboxes')
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 100,
              total: 1,
              rows: [
                {
                  id: 'mb-2',
                  address: 'accounts@sru.example',
                  provider: 'microsoft',
                  visibility: 'office',
                  startDate: '2026-12-01',
                  active: true,
                  owner: { id: 'person-2', name: 'Babu' },
                  lastSyncedAt: '2026-12-04T06:00:00.000Z',
                  accountId: 'acc-sru',
                  businessId: SRU.id,
                  lastError: 'Microsoft refused the sign-in: ask the admin to test the account.',
                },
              ],
            },
          };
        if (call.method === 'GET' && call.url === '/mail-accounts/choices')
          return {
            status: 200,
            data: { primary: true, rows: [{ id: 'acc-sru', name: 'Sunrise University 365' }] },
          };
        if (call.method === 'POST' && call.url === '/mailboxes') return { status: 201, data: {} };
        return undefined;
      });
      render(<App dev={false} />);
      expect(
        await screen.findByText(
          'Microsoft refused the sign-in: ask the admin to test the account.',
        ),
      ).toBeTruthy();
      expect(screen.getByText(/A personal Gmail is not read directly/)).toBeTruthy();
      await screen.findByRole('option', { name: 'Sunrise University 365' });
      await screen.findByRole('option', { name: `SRU · ${SRU.name}` });
      fireEvent.change(screen.getByLabelText('Microsoft account'), {
        target: { value: 'acc-sru' },
      });
      fireEvent.change(screen.getByLabelText('Whose mail is it?'), { target: { value: SRU.id } });
      fireEvent.change(screen.getByLabelText('Email address'), {
        target: { value: 'accounts@sru.example' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Connect mailbox' }));
      await waitFor(() => expect(sent('POST', '/mailboxes')).toBeDefined());
      expect(sent('POST', '/mailboxes')?.body).toMatchObject({
        address: 'accounts@sru.example',
        provider: 'microsoft',
        accountId: 'acc-sru',
        businessId: SRU.id,
      });
    });
  });
});

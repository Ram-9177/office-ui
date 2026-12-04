import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, PAPER, usual, type Answer, type Call } from './support/api';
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
  describe('AI doors and research verification', () => {
    it('lets Admin approve tools and switch off connections on /ai', async () => {
      at('/ai');
      session.signIn('pass-of-farah');
      office((call) => {
        if (call.method === 'GET' && call.url === '/ai/apps') {
          return {
            status: 200,
            data: {
              apps: [
                {
                  id: 'app-1',
                  clientKey: 'claude-desktop',
                  name: 'Claude Desktop',
                  enabled: true,
                  createdAt: '2026-11-11T03:00:00.000Z',
                },
              ],
              connections: [
                {
                  id: 'conn-1',
                  appId: 'app-1',
                  user: { id: 'person-2', name: 'Babu' },
                  active: true,
                  revokedAt: null,
                },
              ],
            },
          };
        }
        if (call.method === 'GET' && call.url === '/ai/calls') {
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 100,
              total: 1,
              rows: [
                {
                  id: 'call-1',
                  user: { id: 'person-2', name: 'Babu' },
                  appId: 'app-1',
                  toolName: 'save_note',
                  summary: 'matterId,title,content',
                  allowed: true,
                  createdAt: '2026-11-11T03:10:00.000Z',
                },
              ],
            },
          };
        }
        if (call.method === 'POST' && call.url === '/ai/connections/conn-1/switch') {
          return { status: 200, data: { id: 'conn-1', active: false } };
        }
        if (call.method === 'POST' && call.url === '/ai/apps') {
          return {
            status: 201,
            data: {
              id: 'app-2',
              clientKey: 'codex',
              name: 'Codex',
              enabled: true,
              createdAt: '2026-11-11T03:20:00.000Z',
            },
          };
        }
        return undefined;
      });

      render(<App dev={false} />);
      expect(await screen.findByText('Claude Desktop')).toBeTruthy();
      expect(screen.getByText(/Babu — Claude Desktop/)).toBeTruthy();
      expect(screen.getByText('save_note')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Switch off' }));
      await waitFor(() => expect(sent('POST', '/ai/connections/conn-1/switch')).toBeTruthy());

      fireEvent.change(screen.getByLabelText(/Tool identifier/), { target: { value: 'codex' } });
      fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Codex' } });
      fireEvent.click(screen.getByRole('button', { name: 'Approve tool' }));
      await waitFor(() => expect(sent('POST', '/ai/apps')).toBeTruthy());
    });

    it('shows Unchecked AI research badge on Library notes and marks checked', async () => {
      at(`/documents/${PAPER.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${PAPER.id}`) {
          return {
            status: 200,
            data: {
              ...DRAFT_CARD,
              room: 'library',
              status: 'reference',
              origin: 'ai',
              checked: false,
            },
          };
        }
        if (call.method === 'POST' && call.url === `/documents/${PAPER.id}/check`) {
          return {
            status: 200,
            data: { ...PAPER, room: 'library', status: 'reference', origin: 'ai', checked: true },
          };
        }
        return undefined;
      });

      render(<App dev={false} />);
      expect(await screen.findByText('Unchecked AI research')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Mark research checked' }));
      await waitFor(() => expect(sent('POST', `/documents/${PAPER.id}/check`)).toBeTruthy());
    });
  });
});

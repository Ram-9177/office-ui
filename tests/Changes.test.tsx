import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { fakeApi, FINAL_CARD, PAPER, usual, type Answer, type Call } from './support/api';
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
  describe('Who changed what and comparing versions', () => {
    it('shows Word tracked changes with author filters, version diff, and records Open to edit', async () => {
      at(`/documents/${PAPER.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${PAPER.id}`) {
          return { status: 200, data: FINAL_CARD };
        }
        if (call.method === 'POST' && call.url === `/documents/${PAPER.id}/open-edit`) {
          return {
            status: 201,
            data: { sessionId: 'sess-1', openedAt: '2026-11-11T03:20:00.000Z', editLink: null },
          };
        }
        if (call.method === 'GET' && call.url === `/documents/${PAPER.id}/changes`) {
          return {
            status: 200,
            data: {
              tracked: {
                supported: true,
                totalChanges: 2,
                authors: [
                  { author: 'Ravi', count: 1 },
                  { author: 'Lakshmi', count: 1 },
                ],
                paragraphs: [
                  {
                    index: 1,
                    acceptedText: 'We request 10.2 crore.',
                    originalText: 'We request 9.5 crore.',
                    changes: [
                      {
                        kind: 'ins',
                        author: 'Ravi',
                        date: '2026-11-11T03:18:00.000Z',
                        text: '10.2',
                      },
                    ],
                  },
                  {
                    index: 2,
                    acceptedText: 'Repaid in 32 quarters.',
                    originalText: '',
                    changes: [
                      {
                        kind: 'ins',
                        author: 'Lakshmi',
                        date: '2026-11-11T03:19:00.000Z',
                        text: 'Repaid in 32 quarters.',
                      },
                    ],
                  },
                ],
              },
              sessions: {
                page: 1,
                pageSize: 100,
                total: 1,
                rows: [
                  {
                    id: 'sess-1',
                    user: { id: 'person-2', name: 'Babu' },
                    openedAt: '2026-11-11T03:15:00.000Z',
                  },
                ],
              },
            },
          };
        }
        if (call.method === 'GET' && call.url === `/documents/${PAPER.id}/compare`) {
          return {
            status: 200,
            data: {
              from: { ref: 'v1', label: 'v1', at: '2026-11-11T03:10:00.000Z' },
              to: { ref: 'v2', label: 'v2', at: '2026-11-11T03:17:00.000Z' },
              summary: { same: 0, added: 1, removed: 0, changed: 1 },
              paragraphs: [
                {
                  kind: 'changed',
                  index: 1,
                  before: 'We request 9.5 crore.',
                  after: 'We request 10.2 crore.',
                },
              ],
              trackedAuthors: [{ author: 'Ravi', count: 1 }],
              sessionEditors: ['Babu'],
            },
          };
        }
        return undefined;
      });
      render(<App dev={false} />);

      expect(await screen.findByText('Word tracked changes (2)')).toBeTruthy();
      const sides = screen.getByRole('region', { name: 'Side by side' });
      expect(
        await within(sides).findByText(/1 changed · 1 only on the right · 0 only on the left/),
      ).toBeTruthy();
      expect(within(sides).getByText('We request 9.5 crore.')).toBeTruthy();
      expect(within(sides).getByText('We request 10.2 crore.')).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: 'Ravi (1)' }));
      expect(screen.queryByText(/Deleted|Added · Lakshmi/)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'As it will go out' }));
      expect(screen.queryByText(/Added · Ravi/)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Open to edit' }));
      await waitFor(() => expect(sent('POST', `/documents/${PAPER.id}/open-edit`)).toBeTruthy());
      expect(await screen.findByText(/Edit session recorded/)).toBeTruthy();
    });
  });
});

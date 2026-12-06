import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, PAPER, SRU, usual, type Answer, type Call } from './support/api';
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
  describe('In-app AI assistance', () => {
    it('answers Ask the office on Search with citations', async () => {
      at('/search');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'POST' && call.url === '/ai/ask') {
          return {
            status: 200,
            data: {
              question: 'What is the moratorium period?',
              answer: 'Found 1 matching source [1] SRU · Hostel Block DPR.',
              citations: [
                {
                  kind: 'paper',
                  id: PAPER.id,
                  label: 'SRU · Hostel Block DPR',
                  excerpt: 'Eighteen months moratorium requested.',
                },
              ],
              confidentialExcluded: true,
            },
          };
        }
        return undefined;
      });

      render(<App dev={false} />);
      // The AI search finds papers first; asking a question is its second way.
      fireEvent.click(await screen.findByRole('button', { name: 'Ask a question' }));
      fireEvent.change(await screen.findByLabelText('Ask a question'), {
        target: { value: 'What is the moratorium period?' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
      await waitFor(() => expect(sent('POST', '/ai/ask')).toBeTruthy());
      expect(await screen.findByText(/Found 1 matching source/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'SRU · Hostel Block DPR' })).toBeTruthy();
    });

    it('suggests tags when filing in Inbox', async () => {
      at('/inbox');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'POST' && call.url === '/ai/suggest-tags') {
          return {
            status: 200,
            data: {
              title: 'Sanction Order',
              docType: 'note',
              businessId: SRU.id,
              matterId: null,
              party: 'UGC',
              docDate: '2026-11-05',
              refNo: 'UGC/2026/884',
              summary: 'Grant sanction',
              source: 'standin',
            },
          };
        }
        return undefined;
      });

      render(<App dev={false} />);
      const fileButtons = await screen.findAllByRole('button', { name: 'File it' });
      fireEvent.click(fileButtons[0]!);
      fireEvent.click(await screen.findByRole('button', { name: 'Suggest tags' }));
      await waitFor(() => expect(sent('POST', '/ai/suggest-tags')).toBeTruthy());
      expect(await screen.findByText(/Suggested \(standin\)/)).toBeTruthy();
    });

    it('drafts change note inside Mark Final on Document', async () => {
      at(`/documents/${PAPER.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${PAPER.id}`) {
          return { status: 200, data: DRAFT_CARD };
        }
        if (call.method === 'POST' && call.url === `/ai/summarise-changes`) {
          return {
            status: 200,
            data: {
              documentId: PAPER.id,
              draftNote: 'Hostel Block DPR: 1 paragraph revised by Babu.',
              authors: ['Babu'],
            },
          };
        }
        return undefined;
      });
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Draft change note' }));
      await waitFor(() => expect(sent('POST', '/ai/summarise-changes')).toBeTruthy());
    });
  });
});

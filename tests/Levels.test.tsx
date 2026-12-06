import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/** Batch 20: the AI is picked by level, Low to Topmost, with its cost; it starts at the cheapest. */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const CARD = { ...DRAFT_CARD, ext: 'docx' };
const level = (id: string, label: string, l: string, name: string, says: string, cost: string) => ({
  id,
  label,
  web: true,
  level: l,
  levelName: name,
  says,
  cost,
});
const MODELS = {
  provider: 'claude',
  usual: 'claude-haiku-5-5',
  mostLevel: 'top',
  models: [
    level(
      'claude-haiku-5-5',
      'Claude Haiku 5.5',
      'low',
      'Low',
      'Quick and cheapest: everyday questions',
      '₹',
    ),
    level(
      'claude-sonnet-5-5',
      'Claude Sonnet 5.5',
      'medium',
      'Medium',
      'Careful: drafting and checking',
      '₹₹',
    ),
    level(
      'claude-opus-5-5',
      'Claude Opus 5.5',
      'top',
      'Top',
      'Most careful: legal and money papers',
      '₹₹₹',
    ),
  ],
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('the AI level', () => {
    it('offers Low to Top with their cost, starts at Low, and sends the level picked', async () => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${CARD.id}`)
          return { status: 200, data: CARD };
        if (call.url === '/ai/models') return { status: 200, data: MODELS };
        if (call.url === `/documents/${CARD.id}/ask`)
          return {
            status: 200,
            data: {
              answer: 'Three years.',
              sources: [],
              research: 'paper',
              model: 'claude-opus-5-5',
              sentPaper: true,
            },
          };
        return undefined;
      });
      render(<App dev={false} />);
      const panel = await screen.findByRole('region', { name: 'Ask the AI' });
      const pick = await within(panel).findByLabelText('AI level');
      expect(
        within(pick)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual([
        'Low ₹ · Claude Haiku 5.5',
        'Medium ₹₹ · Claude Sonnet 5.5',
        'Top ₹₹₹ · Claude Opus 5.5',
      ]);
      expect((pick as HTMLSelectElement).value).toBe('claude-haiku-5-5');
      expect(within(panel).getByText('Quick and cheapest: everyday questions')).toBeTruthy();
      expect(within(panel).getByText(/Cost ₹\./)).toBeTruthy();
      fireEvent.change(pick, { target: { value: 'claude-opus-5-5' } });
      expect(within(panel).getByText('Most careful: legal and money papers')).toBeTruthy();
      fireEvent.change(within(panel).getByLabelText('Your question'), {
        target: { value: 'How long is the lease?' },
      });
      fireEvent.click(within(panel).getByRole('button', { name: 'Ask' }));
      await waitFor(() =>
        expect(calls.find((c) => c.url.endsWith('/ask'))?.body).toMatchObject({
          model: 'claude-opus-5-5',
        }),
      );
    });
  });
});

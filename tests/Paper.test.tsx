import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, type Preview, type Today } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, no, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/** Batch 17: reading a paper inside the app, its own history, and the morning page. */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};

const CARD = { ...DRAFT_CARD, ext: 'docx' };
const tag = (name: string, roleLabel: string, version: number, how = 'word') => ({
  name,
  role: 'x',
  roleLabel,
  at: '2026-11-11T03:10:00.000Z',
  how,
  wordAccount: null,
  version,
});
const PREVIEW: Preview = {
  kind: 'tagged',
  sinceVersion: null,
  versions: 2,
  paragraphs: [
    {
      index: 0,
      text: 'To the Registrar',
      status: 'same',
      runs: [{ text: 'To the Registrar', change: 'same' }],
      by: tag('Babu', 'Office staff', 1, 'inbox'),
    },
    {
      index: 1,
      text: 'The rent is 2,40,000 a month.',
      status: 'changed',
      runs: [
        { text: 'The rent is ', change: 'same' },
        { text: '2,20,000', change: 'removed' },
        { text: '2,40,000', change: 'added' },
        { text: ' a month.', change: 'same' },
      ],
      by: tag('Anand', 'Records owner', 2),
    },
    {
      index: null,
      text: 'The Trust may end the lease.',
      status: 'removed',
      runs: [{ text: 'The Trust may end the lease.', change: 'removed' }],
      by: tag('Anand', 'Records owner', 2),
    },
  ],
};
const HISTORY = {
  page: 1,
  pageSize: 50,
  total: 1,
  rows: [
    {
      at: '2026-11-11T03:10:00.000Z',
      who: { id: 'p1', name: 'Anand' },
      role: { key: 'records_owner', label: 'Records owner' },
      what: 'Saved in Word, version 2',
      wordAccount: 'Office Desk 2',
      note: null,
    },
  ],
};
const paperAnswers = (call: Call): Answer | undefined => {
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}`)
    return { status: 200, data: CARD };
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}/preview`)
    return { status: 200, data: PREVIEW };
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}/history`)
    return { status: 200, data: HISTORY };
  return undefined;
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('reading a paper inside the office', () => {
    beforeEach(() => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-babu');
    });

    it('tags every part with its role, and shows the words added and removed', async () => {
      office(paperAnswers);
      render(<App dev={false} />);
      const sheet = await screen.findByRole('article', { name: 'The paper inside the office' });
      expect(within(sheet).getAllByText(/^Records owner · /).length).toBe(2);
      expect(within(sheet).getByText('2,20,000').tagName).toBe('DEL');
      expect(within(sheet).getByText('2,40,000').tagName).toBe('INS');
      expect(within(sheet).getByText('Removed')).toBeTruthy();
    });

    it('as it goes out: no tag, no removed words, nothing of who', async () => {
      office(paperAnswers);
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'As it goes out' }));
      const sheet = await screen.findByRole('article', { name: 'The paper as it goes out' });
      expect(within(sheet).getByText('The rent is 2,40,000 a month.')).toBeTruthy();
      expect(
        within(sheet).queryByText(/Records owner|Anand|2,20,000|The Trust may end/),
      ).toBeNull();
    });

    it('its own history says who, as which role, and the Word account', async () => {
      office(paperAnswers);
      render(<App dev={false} />);
      const side = await screen.findByRole('complementary', { name: 'Who did what' });
      expect(await within(side).findByText('Saved in Word, version 2')).toBeTruthy();
      expect(
        within(side).getByText(/Anand · Records owner · saved in Word by Office Desk 2/),
      ).toBeTruthy();
    });

    it('asks the AI about one paragraph, and changes nothing until the person chooses', async () => {
      office((call) => {
        if (call.method === 'POST' && call.url === `/documents/${CARD.id}/ai-rewrite`)
          return { status: 200, data: { suggestion: 'The monthly rent shall be 2,40,000.' } };
        if (call.method === 'POST' && call.url === `/documents/${CARD.id}/paragraphs`)
          return { status: 201, data: { version: 3 } };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      const sheet = await screen.findByRole('article', { name: 'The paper inside the office' });
      fireEvent.click(within(sheet).getAllByRole('button', { name: 'Ask the AI' })[1]!);
      fireEvent.change(within(sheet).getByLabelText('What should the AI do with this paragraph?'), {
        target: { value: 'Make it formal' },
      });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Ask' }));
      expect(await within(sheet).findByText('The monthly rent shall be 2,40,000.')).toBeTruthy();
      expect(calls.some((c) => c.url.endsWith('/paragraphs'))).toBe(false);
      fireEvent.click(within(sheet).getByRole('button', { name: 'Replace the paragraph' }));
      await screen.findByRole('article', { name: 'The paper inside the office' });
      await new Promise((r) => setTimeout(r, 0));
      expect(calls.find((c) => c.url.endsWith('/paragraphs'))?.body).toEqual({
        index: 1,
        expected: 'The rent is 2,40,000 a month.',
        op: 'replace',
        text: 'The monthly rent shall be 2,40,000.',
        viaAi: true,
      });
    });

    it("says the server's words when the AI is off", async () => {
      office((call) =>
        call.url.endsWith('/ai-rewrite')
          ? no(409, 'AI_OFF', 'The AI is not switched on. An admin switches it on in Connections.')
          : paperAnswers(call),
      );
      render(<App dev={false} />);
      const sheet = await screen.findByRole('article', { name: 'The paper inside the office' });
      fireEvent.click(within(sheet).getAllByRole('button', { name: 'Ask the AI' })[0]!);
      fireEvent.change(within(sheet).getByLabelText('What should the AI do with this paragraph?'), {
        target: { value: 'Shorten' },
      });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Ask' }));
      expect(
        await within(sheet).findByText(
          'The AI is not switched on. An admin switches it on in Connections.',
        ),
      ).toBeTruthy();
    });
  });

  describe('the morning page', () => {
    const TODAY: Today = {
      at: '2026-11-11T03:20:00.000Z',
      fallsDue: [
        {
          id: 'r1',
          number: 'OUT/2026-27/0007',
          party: 'District Collector',
          subject: 'Reply on the land survey',
          due: '2026-11-15',
          direction: 'outward',
          daysLeft: 4,
        },
      ],
      cameIn: [
        {
          id: 'd1',
          title: 'Collector survey notice',
          party: 'Collector',
          at: '2026-11-11T02:00:00.000Z',
          by: 'Babu',
          business: 'SRU',
        },
      ],
      changed: [],
      wentOut: [],
    };

    it('is the first page: what falls due and what came in, each opening its paper', async () => {
      office((call) => (call.url === '/today' ? { status: 200, data: TODAY } : undefined));
      at('/');
      session.signIn('pass-of-iyer');
      render(<App dev={false} />);
      expect(
        await screen.findByRole('heading', { name: /^Good (morning|afternoon|evening)$/ }),
      ).toBeTruthy();
      expect(await screen.findByText('Reply on the land survey')).toBeTruthy();
      expect(screen.getByText('in 4 days')).toBeTruthy();
      expect(
        screen.getByRole('link', { name: 'Collector survey notice' }).getAttribute('href'),
      ).toBe('/documents/d1');
      expect(screen.getByText('No paper changed in the last two days.')).toBeTruthy();
    });
  });
});

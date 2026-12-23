import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, type Preview, type Today } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, giveReason, no, usual, type Answer, type Call } from './support/api';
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

atEachSize((size) => {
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

    it('a tag shows once for a run of paragraphs by the same person, role and time', async () => {
      const same = (index: number, text: string) => ({
        index,
        text,
        status: 'same' as const,
        runs: [{ text, change: 'same' as const }],
        by: tag('Babu', 'Office staff', 1, 'inbox'),
      });
      office((call) =>
        call.url === `/documents/${CARD.id}/preview`
          ? {
              status: 200,
              data: {
                ...PREVIEW,
                paragraphs: [
                  same(0, 'To the Collector'),
                  same(1, 'Sub: the lease'),
                  same(2, 'Yours'),
                ],
              },
            }
          : paperAnswers(call),
      );
      render(<App dev={false} />);
      const sheet = await screen.findByRole('article', { name: 'The paper inside the office' });
      await within(sheet).findByText('Yours');
      const shown = within(sheet)
        .getAllByText(/^Office staff · /)
        .filter((each) => !each.closest('.sr-only'));
      expect(shown.length).toBe(1);
      // A screen reader still hears whose each paragraph is.
      expect(within(sheet).getAllByText(/^Office staff · /).length).toBe(3);
      // Every paragraph keeps its two columns, so the words never slide into the tag's place.
      for (const line of within(sheet).getAllByRole('listitem')) {
        expect(line.children.length).toBe(2);
        expect(line.children[0]?.className).not.toContain('sr-only');
      }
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

    it('words selected in a paragraph: the AI improves only those, and the rest stays', async () => {
      if (size.width < 1024) return;
      office((call) => {
        if (call.url === `/documents/${CARD.id}/ai-rewrite`)
          return { status: 200, data: { suggestion: 'His Majesty' } };
        if (call.url === `/documents/${CARD.id}/paragraphs`)
          return { status: 201, data: { version: 3 } };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      const sheet = await screen.findByRole('article', { name: 'The paper inside the office' });
      const words = within(sheet).getByText('To the Registrar');
      const range = document.createRange();
      range.setStart(words.firstChild!, 7);
      range.setEnd(words.firstChild!, 16);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      fireEvent.mouseUp(words);
      fireEvent.click(await within(sheet).findByRole('button', { name: 'Ask' }));
      fireEvent.click(await within(sheet).findByRole('button', { name: 'Replace the words' }));
      await new Promise((r) => setTimeout(r, 0));
      expect(calls.find((c) => c.url.endsWith('/ai-rewrite'))?.body).toMatchObject({
        passage: 'Registrar',
        ask: 'Improve these words',
      });
      expect(calls.find((c) => c.url.endsWith('/paragraphs'))?.body).toMatchObject({
        op: 'replace',
        text: 'To the His Majesty',
        viaAi: true,
      });
      window.getSelection()?.removeAllRanges();
    });

    it('on a phone the paper is read and shared, never changed', async () => {
      office(paperAnswers);
      render(<App dev={false} />);
      const sheet = await screen.findByRole('article', { name: 'The paper inside the office' });
      fireEvent.click(within(sheet).getAllByRole('button', { name: 'Ask the AI' })[0]!);
      const opened = within(sheet).queryByLabelText('What should the AI do with this paragraph?');
      if (size.width < 1024) expect(opened).toBeNull();
      else expect(opened).not.toBeNull();
    });

    it('asks the AI about one paragraph, and changes nothing until the person chooses', async () => {
      if (size.width < 1024) return;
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
      if (size.width < 1024) return;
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

  describe('improving, downloading and sharing', () => {
    beforeEach(() => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-anand');
    });

    it('improves the whole paper: shown beside it first, saved only when chosen', async () => {
      if (size.width < 1024) return;
      office((call) => {
        if (call.url === '/ai/models')
          return {
            status: 200,
            data: {
              provider: 'claude',
              usual: 'claude-haiku-5-5',
              models: [
                { id: 'claude-haiku-5-5', label: 'Quick (Claude Haiku)' },
                { id: 'claude-opus-5-5', label: 'Most careful (Claude Opus)' },
              ],
            },
          };
        if (call.url === `/documents/${CARD.id}/improve`)
          return {
            status: 200,
            data: {
              before: ['to the registrar'],
              after: { title: 'Lease renewal', paragraphs: ['To the Registrar.'] },
              by: 'ai',
              fingerprint: 'f'.repeat(64),
            },
          };
        if (call.url === `/documents/${CARD.id}/improve/accept`)
          return { status: 201, data: { version: 3 } };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      const bar = await screen.findByRole('group', { name: 'Change the whole paper' });
      fireEvent.change(await within(bar).findByLabelText('AI level'), {
        target: { value: 'claude-opus-5-5' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Improve the whole paper' }));
      const panel = await screen.findByRole('region', { name: 'The paper improved' });
      expect(within(panel).getByText('Improved by the AI')).toBeTruthy();
      expect(calls.find((c) => c.url.endsWith('/improve'))?.body).toEqual({
        model: 'claude-opus-5-5',
      });
      expect(calls.some((c) => c.url.endsWith('/improve/accept'))).toBe(false);
      fireEvent.click(within(panel).getByRole('button', { name: 'Use this, as a new version' }));
      await new Promise((r) => setTimeout(r, 0));
      expect(calls.find((c) => c.url.endsWith('/improve/accept'))?.body).toEqual({
        laid: { title: 'Lease renewal', paragraphs: ['To the Registrar.'] },
        fingerprint: 'f'.repeat(64),
        viaAi: true,
      });
    });

    it('changes the whole paper the way the person asks', async () => {
      if (size.width < 1024) return;
      office((call) => {
        if (call.url === '/ai/models')
          return {
            status: 200,
            data: {
              provider: 'claude',
              usual: 'claude-haiku-5-5',
              models: [{ id: 'claude-haiku-5-5', label: 'Quick (Claude Haiku)', web: true }],
            },
          };
        if (call.url === `/documents/${CARD.id}/improve`)
          return {
            status: 200,
            data: {
              before: ['to the registrar'],
              after: { title: 'Lease renewal', paragraphs: ['To the Registrar.'] },
              by: 'ai',
              fingerprint: 'f'.repeat(64),
            },
          };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      fireEvent.change(await screen.findByLabelText(/What should change in the whole paper/), {
        target: { value: '  Make it shorter  ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Change the whole paper' }));
      await screen.findByRole('region', { name: 'The paper improved' });
      expect(calls.find((c) => c.url.endsWith('/improve'))?.body).toEqual({
        ask: 'Make it shorter',
      });
    });

    it('asks the AI beside the paper: where to look, the model, and the sources', async () => {
      office((call) => {
        if (call.url === '/ai/models')
          return {
            status: 200,
            data: {
              provider: 'claude',
              usual: 'claude-haiku-5-5',
              models: [
                { id: 'claude-haiku-5-5', label: 'Quick (Claude Haiku)', web: true },
                { id: 'old-model', label: 'Old model', web: false },
              ],
            },
          };
        if (call.url === `/documents/${CARD.id}/ask`)
          return {
            status: 200,
            data: {
              answer: 'The lease runs for three years.',
              sources: [
                { kind: 'web', title: 'Rent rules (made up)', url: 'https://example.org/rent' },
                { kind: 'paper', title: 'SRU · Hostel Block DPR', id: CARD.id },
                { kind: 'mail', title: 'Lease follow-up' },
              ],
              research: 'web',
              model: 'claude-haiku-5-5',
              sentPaper: false,
            },
          };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      const panel = await screen.findByRole('region', { name: 'Ask the AI' });
      const ask = within(panel).getByRole<HTMLButtonElement>('button', { name: 'Ask' });
      expect(ask.disabled).toBe(true);
      // A model that cannot search the web cannot be asked to.
      fireEvent.change(within(panel).getByLabelText('AI level'), {
        target: { value: 'old-model' },
      });
      expect(within(panel).getByLabelText<HTMLInputElement>('Deep research').disabled).toBe(true);
      fireEvent.change(within(panel).getByLabelText('AI level'), {
        target: { value: 'claude-haiku-5-5' },
      });
      fireEvent.click(within(panel).getByLabelText('The web, quickly'));
      fireEvent.change(within(panel).getByLabelText('Your question'), {
        target: { value: 'How long does the lease run?' },
      });
      fireEvent.click(ask);
      expect(await within(panel).findByText('The lease runs for three years.')).toBeTruthy();
      expect(calls.find((c) => c.url.endsWith('/ask'))?.body).toEqual({
        question: 'How long does the lease run?',
        research: 'web',
        model: 'claude-haiku-5-5',
      });
      const web = within(panel).getByRole('link', { name: 'Rent rules (made up)' });
      expect(web.getAttribute('target')).toBe('_blank');
      expect(within(panel).getByRole('link', { name: 'SRU · Hostel Block DPR' })).toBeTruthy();
      expect(within(panel).getByText('Mail: Lease follow-up')).toBeTruthy();
      expect(within(panel).getByText(/the paper’s words did not/)).toBeTruthy();
    });

    it('downloads on the letterhead picked, and shares the app’s own link on WhatsApp', async () => {
      office((call) => {
        if (call.url === '/letterheads')
          return {
            status: 200,
            data: {
              rows: [{ id: 'lh-1', name: 'Made-up Trust', addedAt: '2026-11-11T03:00:00.000Z' }],
            },
          };
        if (call.url === `/documents/${CARD.id}/download`)
          return {
            status: 201,
            data: new Blob(['%PDF']),
            headers: { 'content-disposition': 'attachment; filename="x.pdf"' },
          };
        if (call.url === `/documents/${CARD.id}/shared`) return { status: 201, data: null };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Send out' }));
      const pick = await screen.findByLabelText('Letterhead');
      await within(pick).findByRole('option', { name: 'Made-up Trust' });
      fireEvent.change(pick, { target: { value: 'lh-1' } });
      // Nothing leaves before the reason is given.
      const out = screen.getByRole('region', { name: 'Send it out' });
      expect(within(out).getByRole('button', { name: 'Download' })).toHaveProperty(
        'disabled',
        true,
      );
      expect(within(out).getByRole('button', { name: 'Print' })).toHaveProperty('disabled', true);
      expect(within(out).getByText(/Pick why it is going out/)).toBeTruthy();
      await giveReason(screen, fireEvent);
      fireEvent.click(within(out).getByRole('button', { name: 'Download' }));
      await new Promise((r) => setTimeout(r, 0));
      expect(calls.find((c) => c.url.endsWith('/download'))?.body).toEqual({
        letterheadId: 'lh-1',
        format: 'pdf',
        reason: { pick: 'To the bank', note: 'SBI Guntur, loan file' },
        align: null,
      });
      const whatsapp = within(out).getByRole('link', { name: 'WhatsApp' });
      expect(decodeURIComponent(whatsapp.getAttribute('href') ?? '')).toContain(
        `/documents/${CARD.id}`,
      );
      fireEvent.click(whatsapp);
      await new Promise((r) => setTimeout(r, 0));
      expect(calls.find((c) => c.url.endsWith('/shared'))?.body).toEqual({
        how: 'whatsapp',
        reason: { pick: 'To the bank', note: 'SBI Guntur, loan file' },
      });
    });

    it('a download shows at once in "Who did what", without opening the paper again', async () => {
      office((call) => {
        if (call.url === `/documents/${CARD.id}/download`)
          return {
            status: 201,
            data: new Blob(['%PDF']),
            headers: { 'content-disposition': 'attachment; filename="x.pdf"' },
          };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      await screen.findByRole('complementary', { name: 'Who did what' });
      const asked = () =>
        calls.filter((c) => c.method === 'GET' && c.url === `/documents/${CARD.id}/history`).length;
      fireEvent.click(await screen.findByRole('button', { name: 'Send out' }));
      await giveReason(screen, fireEvent);
      const before = asked();
      const out = screen.getByRole('region', { name: 'Send it out' });
      fireEvent.click(within(out).getByRole('button', { name: 'Download' }));
      for (let i = 0; i < 20 && asked() === before; i += 1)
        await new Promise((r) => setTimeout(r, 10));
      expect(asked()).toBeGreaterThan(before);
    });

    it('fits the paper to the letterhead: the plan can be changed line by line, seen, then printed as seen', async () => {
      office((call) => {
        if (call.url === '/letterheads')
          return {
            status: 200,
            data: {
              rows: [{ id: 'lh-1', name: 'Made-up Trust', addedAt: '2026-11-11T03:00:00.000Z' }],
            },
          };
        if (call.url === `/documents/${CARD.id}/fit-plan`)
          return {
            status: 200,
            data: {
              paragraphs: ['To the Registrar', '', 'The rent is 2,40,000 a month.'],
              align: ['center', null, 'justify'],
              by: 'rules',
              note: null,
            },
          };
        if (call.url === `/documents/${CARD.id}/fit-look`)
          return { status: 200, data: new Blob(['%PDF']) };
        if (call.url === `/documents/${CARD.id}/download`)
          return { status: 201, data: new Blob(['%PDF']) };
        return paperAnswers(call);
      });
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Send out' }));
      const out = await screen.findByRole('region', { name: 'Send it out' });
      const pick = within(out).getByLabelText('Letterhead');
      await within(pick).findByRole('option', { name: 'Made-up Trust' });
      fireEvent.change(pick, { target: { value: 'lh-1' } });
      fireEvent.click(within(out).getByLabelText('Fit and align by the office’s rules'));
      const plan = await within(out).findByRole('list', { name: 'Each paragraph’s place' });
      expect(calls.find((c) => c.url.endsWith('/fit-plan'))?.body).toEqual({ useAi: false });
      // The empty paragraph is not offered; the first becomes left, by the person's choice.
      expect(within(plan).getAllByRole('combobox')).toHaveLength(2);
      fireEvent.change(within(plan).getByLabelText('Paragraph 1'), { target: { value: 'left' } });
      fireEvent.click(within(out).getByRole('button', { name: 'See how it prints' }));
      expect(await within(out).findByTitle('How it will print')).toBeTruthy();
      expect(calls.find((c) => c.url.endsWith('/fit-look'))?.body).toEqual({
        letterheadId: 'lh-1',
        align: ['left', null, 'justify'],
      });
      await giveReason(screen, fireEvent);
      fireEvent.click(within(out).getByRole('button', { name: 'Print' }));
      expect(await within(out).findByTitle('Printing')).toBeTruthy();
      expect(calls.find((c) => c.url.endsWith('/download'))?.body).toEqual({
        letterheadId: 'lh-1',
        format: 'pdf',
        reason: { pick: 'To the bank', note: 'SBI Guntur, loan file' },
        align: ['left', null, 'justify'],
        printing: true,
      });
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
      // A title is part of how a person is called: "Dr Iyer", never "Dr" alone.
      expect(
        await screen.findByRole('heading', {
          name: /^Welcome, Dr Iyer$/,
        }),
      ).toBeTruthy();
      expect(await screen.findByText('Reply on the land survey')).toBeTruthy();
      expect(screen.getByText('in 4 days')).toBeTruthy();
      expect(
        screen.getByRole('link', { name: 'Collector survey notice' }).getAttribute('href'),
      ).toBe('/documents/d1');
      expect(screen.getByText('No paper changed in the last two days.')).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Left open by you' })).toBeNull();
    });

    it('counts in its tiles every line the server counted, not only the lines it lists (6 Dec)', async () => {
      office((call) =>
        call.url === '/today'
          ? {
              status: 200,
              data: {
                ...TODAY,
                totals: { cameIn: 37, changed: 12, wentOut: 9, fallsDue: 14, fallsDueThisWeek: 5 },
              },
            }
          : undefined,
      );
      at('/');
      session.signIn('pass-of-iyer');
      render(<App dev={false} />);
      const tiles = await screen.findByRole('list', { name: 'At a glance' });
      expect(within(tiles).getByText('37')).toBeTruthy();
      expect(within(tiles).getByText('5')).toBeTruthy();
      expect(within(tiles).getByText('14 in the next 30 days')).toBeTruthy();
    });

    it('reminds the person of a paper they left open without a closing note', async () => {
      office((call) =>
        call.url === '/today'
          ? {
              status: 200,
              data: {
                ...TODAY,
                leftOpen: [
                  { id: 'd9', title: 'Lease renewal', openedAt: '2026-11-10T09:00:00.000Z' },
                ],
              },
            }
          : undefined,
      );
      at('/');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      const left = await screen.findByRole('region', { name: 'Left open by you' });
      expect(within(left).getByRole('link', { name: 'Lease renewal' }).getAttribute('href')).toBe(
        '/documents/d9',
      );
    });

    // 21 Dec (Sri: friendly, the Kitchen's way): one line under the greeting says what waits today.
    it('says in one line what waits for the person today', async () => {
      office((call) =>
        call.url === '/today'
          ? {
              status: 200,
              data: {
                ...TODAY,
                totals: { cameIn: 3, changed: 0, wentOut: 2, fallsDue: 4, fallsDueThisWeek: 2 },
                leftOpen: [
                  { id: 'd9', title: 'Lease renewal', openedAt: '2026-11-10T09:00:00.000Z' },
                ],
              },
            }
          : undefined,
      );
      at('/');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      expect(
        await screen.findByText(
          '2 fall due this week · 1 paper you opened waits for a closing note',
        ),
      ).toBeTruthy();
    });

    it('says plainly when nothing waits', async () => {
      office((call) =>
        call.url === '/today'
          ? {
              status: 200,
              data: {
                ...TODAY,
                fallsDue: [],
                totals: { cameIn: 0, changed: 0, wentOut: 0, fallsDue: 0, fallsDueThisWeek: 0 },
                leftOpen: [],
              },
            }
          : undefined,
      );
      at('/');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      expect(
        await screen.findByText('✓ Nothing falls due this week, and no paper is left open.'),
      ).toBeTruthy();
    });
  });
});

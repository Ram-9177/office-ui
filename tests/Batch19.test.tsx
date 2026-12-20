import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Preview } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import {
  DPR_MATTER,
  DRAFT_CARD,
  fakeApi,
  FINAL_CARD,
  HIT,
  usual,
  type Answer,
  type Call,
} from './support/api';
import { atEachSize } from './support/sizes';

/**
 * Batch 19 on the screen: what changed since you last looked; voice notes, dictation and questions by
 * voice; two papers side by side, a paragraph brought in, the AI asked about the two; the reason on a
 * stamped print.
 */
const recorded = vi.hoisted(() => ({ started: 0, cancelled: 0 }));
vi.mock('../src/voice', () => ({
  NoMicrophone: class NoMicrophone extends Error {},
  startRecording: () => {
    recorded.started += 1;
    return Promise.resolve({
      stop: () => Promise.resolve(new Blob(['RIFF....WAVE'], { type: 'audio/wav' })),
      cancel: () => {
        recorded.cancelled += 1;
      },
    });
  },
}));

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const CARD = {
  ...DRAFT_CARD,
  ext: 'docx',
  versions: [3, 2, 1].map((n) => ({ ...DRAFT_CARD.versions[0]!, n })),
};
const tag = (version: number) => ({
  name: 'Babu',
  role: 'staff',
  roleLabel: 'Office staff',
  at: '2026-11-11T03:10:00.000Z',
  how: 'preview',
  wordAccount: null,
  version,
});
const PREVIEW: Preview = {
  kind: 'tagged',
  sinceVersion: null,
  versions: 3,
  lastSeen: { version: 2, at: '2026-11-10T04:00:00.000Z' },
  paragraphs: [
    {
      index: 0,
      text: 'The rent is 2,50,000 a month.',
      status: 'changed',
      runs: [{ text: 'The rent is 2,50,000 a month.', change: 'added' }],
      by: tag(3),
    },
  ],
};
const answers = (call: Call): Answer | undefined => {
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}`)
    return { status: 200, data: CARD };
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}/preview`)
    return { status: 200, data: PREVIEW };
  return undefined;
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  recorded.started = 0;
  recorded.cancelled = 0;
});

atEachSize(() => {
  describe('what changed since you last looked', () => {
    beforeEach(() => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-babu');
    });

    it('says so, marks only those on a tap, and keeps where the person has now read to', async () => {
      office(answers);
      render(<App dev={false} />);
      const status = await screen.findByText(/Changed since you last looked \(version 2,/);
      await waitFor(() =>
        expect(calls.find((c) => c.url === `/documents/${CARD.id}/seen`)?.body).toEqual({
          version: 3,
        }),
      );
      fireEvent.click(within(status).getByRole('button', { name: 'Show only what changed' }));
      await waitFor(() =>
        expect(
          calls.some((c) => c.url === `/documents/${CARD.id}/preview` && c.params?.since === 2),
        ).toBe(true),
      );
      expect(
        await screen.findByText(/Marked: what changed after version 2, up to version 3/),
      ).toBeTruthy();
      // Any earlier version can be picked, and back to the last Final.
      const mark = screen.getByLabelText('Mark the changes');
      expect(
        within(mark).getByRole('option', { name: 'Since you last looked (version 2)' }),
      ).toBeTruthy();
      fireEvent.change(mark, { target: { value: '1' } });
      await waitFor(() =>
        expect(
          calls.some((c) => c.url === `/documents/${CARD.id}/preview` && c.params?.since === 1),
        ).toBe(true),
      );
    });
  });

  describe('voice', () => {
    beforeEach(() => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-babu');
    });
    const HEARD = {
      seconds: 4,
      language: 'te',
      text: 'అద్దె 2,50,000 కి renewal చేయండి [unclear].',
      english: 'Renew at 2,50,000 [unclear].',
    };

    it('records a note in Telugu, lets the person correct it, and keeps it as checked', async () => {
      office((call) => {
        if (call.url === '/voice/hear')
          return { status: 201, data: { clipId: 'clip-1', ...HEARD } };
        if (call.method === 'POST' && call.url === `/documents/${CARD.id}/voice-notes`)
          return { status: 201, data: { id: 'n1', at: '2026-11-11T03:30:00.000Z' } };
        return answers(call);
      });
      render(<App dev={false} />);
      const notes = await screen.findByRole('region', { name: 'Voice notes' });
      const language = await within(notes).findByLabelText('Language');
      await within(language).findByRole('option', { name: 'Telugu' });
      fireEvent.change(language, { target: { value: 'te' } });
      fireEvent.click(within(notes).getByRole('button', { name: 'Leave a voice note' }));
      expect(await within(notes).findByText(/Recording 0:00 of 5:00/)).toBeTruthy();
      fireEvent.click(within(notes).getByRole('button', { name: 'Stop and write it down' }));
      const said = await within(notes).findByLabelText(/What you said/);
      expect((said as HTMLTextAreaElement).value).toBe(HEARD.text);
      expect(said.getAttribute('lang')).toBe('te');
      expect(
        within(notes).getByText(/could not make out a word where it says \[unclear\]/),
      ).toBeTruthy();
      const hear = calls.find((c) => c.url === '/voice/hear');
      expect(hear?.params).toEqual({ for: 'note', language: 'te', documentId: CARD.id });
      fireEvent.change(said, { target: { value: 'అద్దె 2,50,000 కి renewal చేయండి Friday.' } });
      fireEvent.click(within(notes).getByRole('button', { name: 'Keep the note' }));
      await waitFor(() =>
        expect(
          calls.find((c) => c.method === 'POST' && c.url.endsWith('/voice-notes'))?.body,
        ).toEqual({
          clipId: 'clip-1',
          text: 'అద్దె 2,50,000 కి renewal చేయండి Friday.',
          english: HEARD.english,
        }),
      );
    });

    it('a cancelled recording sends nothing', async () => {
      office(answers);
      render(<App dev={false} />);
      const notes = await screen.findByRole('region', { name: 'Voice notes' });
      fireEvent.click(await within(notes).findByRole('button', { name: 'Leave a voice note' }));
      fireEvent.click(await within(notes).findByRole('button', { name: 'Cancel' }));
      expect(recorded.cancelled).toBe(1);
      expect(calls.some((c) => c.url === '/voice/hear')).toBe(false);
    });

    it('with the AI unable to listen, says why before anyone records, and offers no microphone', async () => {
      office((call) =>
        call.url === '/voice/settings'
          ? {
              status: 200,
              data: {
                on: false,
                provider: 'claude',
                why: 'Voice needs the office’s AI to be Gemini or OpenAI: Claude cannot listen to sound.',
                mostMinutes: 5,
                languages: [],
              },
            }
          : answers(call),
      );
      render(<App dev={false} />);
      const notes = await screen.findByRole('region', { name: 'Voice notes' });
      expect(await within(notes).findByText(/Claude cannot listen to sound/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Leave a voice note|Ask by voice/ })).toBeNull();
    });

    it('asks the AI by voice: the words spoken become the question, and nothing is kept', async () => {
      office((call) => {
        if (call.url === '/ai/models')
          return {
            status: 200,
            data: {
              provider: 'gemini',
              usual: 'gemini-3.8-flash',
              models: [{ id: 'gemini-3.8-flash', label: 'Quick', web: true }],
            },
          };
        if (call.url === '/voice/hear')
          return { status: 200, data: { clipId: null, ...HEARD, text: 'ఈ lease ఎప్పటి వరకు?' } };
        return answers(call);
      });
      render(<App dev={false} />);
      const panel = await screen.findByRole('region', { name: 'Ask the AI' });
      fireEvent.click(await within(panel).findByRole('button', { name: 'Ask by voice' }));
      fireEvent.click(await within(panel).findByRole('button', { name: 'Stop and write it down' }));
      await waitFor(() =>
        expect(within(panel).getByLabelText<HTMLTextAreaElement>('Your question').value).toBe(
          'ఈ lease ఎప్పటి వరకు?',
        ),
      );
      expect(calls.find((c) => c.url === '/voice/hear')?.params).toMatchObject({ for: 'ask' });
    });
  });

  describe('side by side', () => {
    beforeEach(() => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-babu');
    });
    const OTHER = { ...DRAFT_CARD, id: 'doc-other', title: 'Their offer for the hostel' };
    const compare = (fromDoc?: string): Answer => ({
      status: 200,
      data: {
        from: {
          ref: 'working',
          label: 'Working file',
          at: '2026-11-11T03:10:00.000Z',
          paper: fromDoc === undefined ? null : { id: OTHER.id, title: OTHER.title },
        },
        to: { ref: 'working', label: 'Working file', at: '2026-11-11T03:17:00.000Z' },
        summary: { same: 1, added: 0, removed: 1, changed: 1 },
        paragraphs: [
          { kind: 'same', index: 0, before: 'To the Registrar', after: 'To the Registrar' },
          {
            kind: 'changed',
            index: 1,
            before: 'The rent is 2,60,000 a month.',
            after: 'The rent is 2,50,000 a month.',
          },
          { kind: 'removed', index: 2, before: 'The lease runs for five years.', after: null },
        ],
        trackedAuthors: [],
        sessionEditors: ['Babu'],
      },
    });

    it('going back to "Another version of this paper" opens on the version before the newest, where the changes are (16 Dec audit)', async () => {
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${CARD.id}`)
          return { status: 200, data: CARD };
        if (call.url === `/documents/${CARD.id}/compare`) return compare();
        if (call.url === `/documents/${CARD.id}/changes`)
          return {
            status: 200,
            data: {
              tracked: { supported: false, paragraphs: [], authors: [], totalChanges: 0 },
              sessions: { page: 1, pageSize: 100, total: 0, rows: [] },
            },
          };
        return undefined;
      });
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Another paper' }));
      fireEvent.click(screen.getByRole('button', { name: 'Another version of this paper' }));
      const left = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'Left' });
      // Three versions: version 2 against the working file shows what the last save changed.
      await waitFor(() => expect(left.value).toBe('v2'));
    });

    it('compares with another paper found by search; brings a paragraph in; asks the AI about the two', async () => {
      office((call) => {
        if (call.url === '/search')
          return {
            status: 200,
            data: {
              q: 'offer',
              page: 1,
              pageSize: 20,
              total: 1,
              rows: [{ ...HIT, id: OTHER.id, title: OTHER.title }],
              register: { total: 0, rows: [] },
            },
          };
        if (call.method === 'GET' && call.url === `/documents/${OTHER.id}`)
          return { status: 200, data: OTHER };
        if (call.url === `/documents/${CARD.id}/compare`)
          return compare(call.params?.fromDoc as string | undefined);
        if (call.url === `/documents/${CARD.id}/paragraphs`)
          return { status: 201, data: { version: 4 } };
        if (call.url === `/documents/${CARD.id}/compare/ask`)
          return {
            status: 200,
            data: {
              answer: '[2] Their rent is 2,60,000; ours is 2,50,000.',
              model: 'claude-haiku-5-5',
            },
          };
        if (call.url === `/documents/${CARD.id}/changes`)
          return {
            status: 200,
            data: {
              tracked: { supported: false, paragraphs: [], authors: [], totalChanges: 0 },
              sessions: { page: 1, pageSize: 100, total: 0, rows: [] },
            },
          };
        return answers(call);
      });
      render(<App dev={false} />);
      const sides = await screen.findByRole('region', { name: 'Side by side' });
      fireEvent.click(within(sides).getByRole('button', { name: 'Another paper' }));
      fireEvent.change(within(sides).getByLabelText('Find the other paper'), {
        target: { value: 'offer' },
      });
      fireEvent.click(
        await within(sides).findByRole('button', { name: /Their offer for the hostel/ }),
      );
      expect(
        await within(sides).findByRole('link', { name: 'Their offer for the hostel' }),
      ).toBeTruthy();
      await waitFor(() =>
        expect(
          calls.some(
            (c) => c.url === `/documents/${CARD.id}/compare` && c.params?.fromDoc === OTHER.id,
          ),
        ).toBe(true),
      );
      const rows = await within(sides).findByRole('list', { name: 'Paragraphs side by side' });
      expect(within(rows).getByText('The rent is 2,60,000 a month.')).toBeTruthy();
      // Only the differences.
      fireEvent.click(within(sides).getByLabelText('Only the differences'));
      expect(within(rows).queryByText('To the Registrar')).toBeNull();
      // Their wording for the rent, into our working paper.
      fireEvent.click(within(rows).getByRole('button', { name: 'Use this wording' }));
      await waitFor(() =>
        expect(calls.find((c) => c.url.endsWith('/paragraphs'))?.body).toEqual({
          op: 'replace',
          index: 1,
          expected: 'The rent is 2,50,000 a month.',
          text: 'The rent is 2,60,000 a month.',
        }),
      );
      // A paragraph only they have goes after ours.
      fireEvent.click(within(rows).getByRole('button', { name: 'Bring it in here' }));
      await waitFor(() =>
        expect(calls.filter((c) => c.url.endsWith('/paragraphs'))[1]?.body).toEqual({
          op: 'add',
          index: 1,
          expected: 'The rent is 2,50,000 a month.',
          text: 'The lease runs for five years.',
        }),
      );
      fireEvent.click(within(sides).getByRole('button', { name: 'Ask' }));
      expect(
        await within(sides).findByText(/Their rent is 2,60,000; ours is 2,50,000/),
      ).toBeTruthy();
      expect(calls.find((c) => c.url.endsWith('/compare/ask'))?.body).toEqual({
        from: 'working',
        to: 'working',
        fromDoc: OTHER.id,
      });
    });
  });

  describe('a clean copy for outside asks why too (UAT, 20 Dec)', () => {
    it('makes the copy only once a reason and a note are given, and sends them', async () => {
      at(`/documents/${FINAL_CARD.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${FINAL_CARD.id}`)
          return { status: 200, data: FINAL_CARD };
        if (call.url === '/revisions/rev-2/copy') return { status: 201, data: new Blob(['PK']) };
        return undefined;
      });
      render(<App dev={false} />);
      const opens = await screen.findAllByRole('button', { name: 'Make a clean copy for outside' });
      fireEvent.click(opens[0]!);
      expect(calls.some((c) => c.url === '/revisions/rev-2/copy')).toBe(false);
      const line = opens[0]!.closest('li')!;
      const makeIt = await within(line).findByRole('button', { name: 'Make the clean copy' });
      expect(makeIt).toHaveProperty('disabled', true);
      const reason = within(line).getByLabelText('Reason');
      await within(reason).findByRole('option', { name: 'To the bank' });
      fireEvent.change(reason, { target: { value: 'To the bank' } });
      fireEvent.change(within(line).getByLabelText('A short note: to whom, or for what'), {
        target: { value: 'SBI Tenali, for the loan file' },
      });
      fireEvent.click(makeIt);
      await waitFor(() =>
        expect(calls.find((c) => c.url === '/revisions/rev-2/copy')?.body).toEqual({
          reason: { pick: 'To the bank', note: 'SBI Tenali, for the loan file' },
        }),
      );
    });
  });

  describe('a stamped print asks why', () => {
    it('prints only once a reason and a note are given', async () => {
      at(`/documents/${FINAL_CARD.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${FINAL_CARD.id}`)
          return { status: 200, data: FINAL_CARD };
        if (call.url === '/revisions/rev-2/print')
          return {
            status: 201,
            data: { id: 'pr-1', code: 'ABC', fileName: 'x.pdf', pageCount: 2 },
          };
        if (call.url === '/prints/pr-1/content') return { status: 200, data: new Blob(['%PDF']) };
        return undefined;
      });
      render(<App dev={false} />);
      const opens = await screen.findAllByRole('button', { name: 'Print with a code' });
      fireEvent.click(opens[0]!);
      const line = opens[0]!.closest('li')!;
      const printIt = await within(line).findByRole('button', { name: 'Print it' });
      expect(printIt).toHaveProperty('disabled', true);
      const reason = within(line).getByLabelText('Reason');
      await within(reason).findByRole('option', { name: 'For signature' });
      fireEvent.change(reason, { target: { value: 'For signature' } });
      // Walk, 10 Dec: a greyed-out button says why it waits.
      expect(within(line).getByText(/write a short note/)).toBeTruthy();
      fireEvent.change(within(line).getByLabelText('A short note: to whom, or for what'), {
        target: { value: 'Chairman sir to sign' },
      });
      expect(within(line).queryByText(/write a short note/)).toBeNull();
      fireEvent.click(printIt);
      await waitFor(() =>
        expect(calls.find((c) => c.url === '/revisions/rev-2/print')?.body).toEqual({
          reason: { pick: 'For signature', note: 'Chairman sir to sign' },
        }),
      );
    });
  });

  describe('voice notes on a Matter', () => {
    it('shows the notes left there, in the language spoken or in English', async () => {
      at(`/matters/${DPR_MATTER.id}`);
      session.signIn('pass-of-babu');
      office((call) =>
        call.url === `/matters/${DPR_MATTER.id}/voice-notes`
          ? {
              status: 200,
              data: {
                page: 1,
                pageSize: 50,
                total: 1,
                rows: [
                  {
                    id: 'n1',
                    clipId: 'clip-9',
                    by: { id: 'person-1', name: 'Anand' },
                    role: 'chairman',
                    roleLabel: 'Chairman',
                    language: 'hi',
                    languageName: 'Hindi',
                    text: 'बैंक को शुक्रवार तक भेजो।',
                    english: 'Send it to the bank by Friday.',
                    seconds: 6,
                    at: '2026-11-11T03:30:00.000Z',
                  },
                ],
              },
            }
          : undefined,
      );
      render(<App dev={false} />);
      const notes = await screen.findByRole('region', { name: 'Voice notes' });
      expect(await within(notes).findByText('बैंक को शुक्रवार तक भेजो।')).toBeTruthy();
      expect(within(notes).getByText(/Anand \(Chairman\) · .* · Hindi · 6 s/)).toBeTruthy();
      fireEvent.click(within(notes).getByRole('button', { name: 'Show in English' }));
      expect(within(notes).getByText('Send it to the bank by Friday.')).toBeTruthy();
    });
  });
});

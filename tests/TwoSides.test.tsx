import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  PLAIN_PAGE,
  type EditorPaper,
  type LiveTrace,
  type Tag,
  type TrailStep,
} from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, no, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/**
 * Batch 35: the editor with two sides. Writing and output (the print, the trace, the history trail),
 * and two papers side by side, each with its own save.
 */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};

const CARD = { ...DRAFT_CARD, ext: 'docx' };
const OTHER_ID = '0b9a8c1e-0000-4000-8000-0000000000aa';
const say = (...lines: string[]) => ({
  type: 'doc',
  content: lines.map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] })),
});
const PAPER: EditorPaper = {
  id: CARD.id,
  title: CARD.title,
  version: 3,
  canSave: true,
  doc: say('To the District Fire Officer', 'Sub: Fire NOC for the new block'),
  page: PLAIN_PAGE,
  warnings: [],
};
const OTHER: EditorPaper = {
  id: OTHER_ID,
  title: 'Reply to the Collector',
  version: 7,
  canSave: true,
  doc: say('To the Collector', 'Sub: hostel land at Chebrolu'),
  page: PLAIN_PAGE,
  warnings: [],
};

const tag = (over: Partial<Tag>): Tag => ({
  name: 'Babu',
  role: 'office_staff',
  roleLabel: 'Office staff',
  at: '2026-12-10T05:00:00.000Z',
  how: 'app',
  wordAccount: null,
  version: 1,
  ...over,
});
const TRACE: LiveTrace = {
  someoneSaved: false,
  newest: { version: 3, by: tag({ version: 3 }) },
  unsaved: { added: 0, changed: 1, removed: 1 },
  sinceVersion: null,
  openChanges: 0,
  paragraphs: [
    {
      index: 0,
      text: 'To the District Fire Officer',
      status: 'same',
      runs: [{ text: 'To the District Fire Officer', change: 'same' }],
      by: tag({ name: 'Suresh', roleLabel: 'Records owner' }),
    },
    {
      index: 1,
      text: 'Sub: Fire NOC for the new block, Guntur',
      status: 'changed',
      runs: [
        { text: 'Sub: Fire NOC for the new block', change: 'same' },
        { text: ', Guntur', change: 'added' },
      ],
      by: tag({ name: 'Babu', how: 'unsaved', version: 4 }),
    },
    {
      index: null,
      text: 'We ask for an early visit.',
      status: 'removed',
      runs: [{ text: 'We ask for an early visit.', change: 'removed' }],
      by: tag({ name: 'Babu', how: 'unsaved', version: 4 }),
    },
  ],
};
const trailStep = (step: number): TrailStep => ({
  kind: 'tagged',
  steps: 3,
  step: {
    step,
    version: step,
    by: tag({ name: step === 2 ? 'Suresh' : 'Babu', version: step }),
    note: step === 2 ? 'Named the place' : null,
    summary: null,
  },
  paragraphs: [
    {
      index: 0,
      text: `Words at version ${step}`,
      status: step === 1 ? 'same' : 'added',
      runs: [{ text: `Words at version ${step}`, change: step === 1 ? 'same' : 'added' }],
      by: tag({ version: step }),
    },
  ],
});

/** The server, as these tests need it: both papers, the print, the trace, the trail, the search. */
const server =
  (over: (call: Call) => Answer | undefined = () => undefined) =>
  (call: Call): Answer | undefined => {
    const own = over(call);
    if (own !== undefined) return own;
    if (call.method === 'GET' && call.url === `/documents/${CARD.id}/editable`)
      return { status: 200, data: PAPER };
    if (call.method === 'GET' && call.url === `/documents/${OTHER_ID}/editable`)
      return { status: 200, data: OTHER };
    if (call.method === 'POST' && call.url.endsWith('/editable/pdf'))
      return { status: 200, data: new Blob(['%PDF-1.7'], { type: 'application/pdf' }) };
    if (call.method === 'POST' && call.url === '/inbox/written/pdf')
      return { status: 200, data: new Blob(['%PDF-1.7'], { type: 'application/pdf' }) };
    if (call.method === 'POST' && call.url.endsWith('/editable/trace'))
      return { status: 200, data: TRACE };
    if (call.method === 'GET' && call.url.endsWith('/trail')) {
      const step = (call.params?.step as number | undefined) ?? 3;
      return { status: 200, data: trailStep(step) };
    }
    if (call.method === 'GET' && call.url === '/letterheads')
      return {
        status: 200,
        data: { rows: [{ id: 'lh-1', name: 'Chairman’s letterhead' }] },
      };
    if (call.method === 'GET' && call.url === '/search')
      return {
        status: 200,
        data: {
          page: 1,
          pageSize: 20,
          total: 2,
          rows: [{ ...hit(CARD.id, CARD.title) }, { ...hit(OTHER_ID, 'Reply to the Collector') }],
        },
      };
    return undefined;
  };
const hit = (id: string, title: string) => ({
  id,
  title,
  ext: 'docx',
  docTypeLabel: 'Letter',
  room: 'working',
  status: 'draft',
  currentRevision: null,
  party: null,
  refNo: null,
  business: { id: 'b', code: 'SRU', name: 'St. Mary’s' },
  matter: { id: 'm', title: 'Hostel DPR' },
  snippet: null,
  updatedAt: '2026-12-10T05:00:00.000Z',
});

const open = async (layout: 'Writing and output' | 'Two papers') => {
  at(`/documents/${CARD.id}/write`);
  render(<App dev={false} />);
  await screen.findByRole('textbox', { name: 'The paper' });
  fireEvent.click(screen.getByRole('button', { name: layout }));
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  session.signIn('pass-of-babu');
  window.localStorage.clear();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:print-${(n += 1)}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => window.localStorage.clear());

atEachSize((size) => {
  const wide = size.width >= 1024;
  /** On a narrow screen one side shows at a time: this turns to the right-hand one. */
  const toRight = (name: string) => {
    if (!wide) fireEvent.click(screen.getByRole('button', { name }));
  };

  describe('writing and output', () => {
    it('offers three layouts, and opens on one page as before', async () => {
      office(server());
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      const group = screen.getByRole('group', { name: 'Lay out the editor' });
      for (const each of ['One page', 'Writing and output', 'Two papers']) {
        expect(within(group).getByRole('button', { name: each })).toBeTruthy();
      }
      expect(
        within(group).getByRole('button', { name: 'One page' }).getAttribute('aria-pressed'),
      ).toBe('true');
      expect(calls.some((c) => c.url.endsWith('/editable/pdf'))).toBe(false);
    });

    it('shows the page as it will print, made from what is typed and not saved', async () => {
      office(server());
      await open('Writing and output');
      toRight('Output and trace');
      const frame = await screen.findByTitle(`${PAPER.title}, as it will print`);
      expect(frame.getAttribute('src')).toMatch(/^blob:print-/);
      const sent = calls.find((c) => c.url.endsWith('/editable/pdf'))?.body as {
        doc: object;
        letterheadId: string | null;
      };
      expect(JSON.stringify(sent.doc)).toContain('Sub: Fire NOC for the new block');
      expect(sent.letterheadId).toBeNull();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(document.querySelectorAll('main')).toHaveLength(1);
    });

    it('asks again a moment after the writing changes, and on a letterhead when one is picked', async () => {
      office(server());
      await open('Writing and output');
      await waitFor(() => expect(calls.some((c) => c.url.endsWith('/editable/pdf'))).toBe(true));
      const before = calls.filter((c) => c.url.endsWith('/editable/pdf')).length;
      if (!wide) fireEvent.click(screen.getByRole('button', { name: 'Writing' }));
      fireEvent.click(screen.getAllByRole('tab', { name: 'Insert' })[0]!);
      fireEvent.click(screen.getAllByRole('button', { name: 'Start a new page' })[0]!);
      await waitFor(
        () =>
          expect(calls.filter((c) => c.url.endsWith('/editable/pdf')).length).toBeGreaterThan(
            before,
          ),
        { timeout: 4000 },
      );
      const last = calls.filter((c) => c.url.endsWith('/editable/pdf')).at(-1)?.body;
      expect(JSON.stringify(last)).toContain('pageBreak');

      toRight('Output and trace');
      const heads = await screen.findByLabelText('Letterhead');
      await waitFor(() => expect((heads as HTMLSelectElement).disabled).toBe(false));
      fireEvent.change(heads, { target: { value: 'lh-1' } });
      await waitFor(
        () =>
          expect(
            calls.some(
              (c) =>
                c.url.endsWith('/editable/pdf') &&
                (c.body as { letterheadId: string | null }).letterheadId === 'lh-1',
            ),
          ).toBe(true),
        { timeout: 4000 },
      );
    }, 15_000);

    it('a print the server cannot make is said in its own words', async () => {
      office(
        server((call) =>
          call.url.endsWith('/editable/pdf')
            ? no(
                409,
                'NO_PDF_HERE',
                'A PDF of this kind of file cannot be made here. Send it as it is.',
              )
            : undefined,
        ),
      );
      await open('Writing and output');
      toRight('Output and trace');
      expect(
        await screen.findByText(
          'A PDF of this kind of file cannot be made here. Send it as it is.',
        ),
      ).toBeTruthy();
    });

    it('saving stays beside the output, moves the version on, and the trace follows it', async () => {
      office(
        server((call) =>
          call.method === 'PUT' && call.url === `/documents/${CARD.id}/editable`
            ? { status: 201, data: { version: 4 } }
            : undefined,
        ),
      );
      await open('Writing and output');
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      expect(await screen.findByText('Saved as version 4.')).toBeTruthy();
      expect(window.location.pathname).toBe(`/documents/${CARD.id}/write`);
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'Trace' }));
      await waitFor(() =>
        expect(
          calls.some(
            (c) =>
              c.url.endsWith('/editable/trace') &&
              (c.body as { baseVersion: number }).baseVersion === 4,
          ),
        ).toBe(true),
      );
    });

    it('a second save in a row stands on the version the first one made', async () => {
      let next = 4;
      office(
        server((call) =>
          call.method === 'PUT' && call.url === `/documents/${CARD.id}/editable`
            ? { status: 201, data: { version: next++ } }
            : undefined,
        ),
      );
      await open('Writing and output');
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await screen.findByText('Saved as version 4.');
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await screen.findByText('Saved as version 5.');
      const puts = calls
        .filter((c) => c.method === 'PUT')
        .map((c) => (c.body as { baseVersion: number }).baseVersion);
      expect(puts).toEqual([3, 4]);
    });

    it('the layout chosen is the one it opens with next time in this visit, and nothing is kept in the browser', async () => {
      office(server());
      await open('Writing and output');
      cleanup();
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      expect(
        screen.getByRole('button', { name: 'Writing and output' }).getAttribute('aria-pressed'),
      ).toBe('true');
      expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    });
  });

  describe('the trace', () => {
    it('shows what is not saved yet, word by word, and who wrote the rest', async () => {
      office(server());
      await open('Writing and output');
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'Trace' }));
      expect(await screen.findByText('Not saved yet: 1 changed, 1 removed.')).toBeTruthy();
      const sent = calls.find((c) => c.url.endsWith('/editable/trace'))?.body as {
        baseVersion: number;
      };
      expect(sent.baseVersion).toBe(3);
      expect(screen.getByText(', Guntur').tagName).toBe('INS');
      expect(screen.getByText('We ask for an early visit.').tagName).toBe('DEL');
      expect(screen.getByText(/Suresh/)).toBeTruthy();
      expect(screen.getAllByText('Not saved yet').length).toBeGreaterThan(0);
    });

    it('changes and names can each be switched off', async () => {
      office(server());
      await open('Writing and output');
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'Trace' }));
      await screen.findByText('Not saved yet: 1 changed, 1 removed.');
      fireEvent.click(screen.getByLabelText('Who wrote each paragraph'));
      expect(screen.queryByText(/Suresh/)).toBeNull();
      fireEvent.click(screen.getByLabelText('Show changes'));
      expect(screen.queryByText('We ask for an early visit.')).toBeNull();
      expect(screen.getByText('Sub: Fire NOC for the new block, Guntur')).toBeTruthy();
      expect(document.querySelector('ins')).toBeNull();
    });

    it('says at once when someone saved after the paper was opened', async () => {
      office(
        server((call) =>
          call.url.endsWith('/editable/trace')
            ? {
                status: 200,
                data: {
                  ...TRACE,
                  someoneSaved: true,
                  newest: { version: 4, by: tag({ name: 'Suresh', version: 4 }) },
                  paragraphs: [],
                },
              }
            : undefined,
        ),
      );
      await open('Writing and output');
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'Trace' }));
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain('Suresh saved version 4');
      expect(alert.textContent).toContain('Your save will be refused');
    });

    it('with no signal, says so and offers to try again', async () => {
      office(server((call) => (call.url.endsWith('/editable/trace') ? 'no-signal' : undefined)));
      await open('Writing and output');
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'Trace' }));
      expect(await screen.findByRole('button', { name: /try again/i })).toBeTruthy();
    });
  });

  describe('the history trail', () => {
    it('opens at the newest version and steps back with who saved it and their note', async () => {
      office(server());
      await open('Writing and output');
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'History trail' }));
      expect(await screen.findByText('Version 3')).toBeTruthy();
      expect(screen.getByText('Step 3 of 3')).toBeTruthy();
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Version after' }).disabled,
      ).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Version before' }));
      expect(await screen.findByText('Version 2')).toBeTruthy();
      expect(screen.getByText('Their note: “Named the place”')).toBeTruthy();
      expect(calls.some((c) => c.url.endsWith('/trail') && c.params?.step === 2)).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'First version' }));
      expect(await screen.findByText('The paper as it was first saved.')).toBeTruthy();
    });

    it('plays from the first version to the newest', async () => {
      office(server());
      await open('Writing and output');
      toRight('Output and trace');
      fireEvent.click(screen.getByRole('button', { name: 'History trail' }));
      await screen.findByText('Version 3');
      fireEvent.click(screen.getByRole('button', { name: 'First version' }));
      await screen.findByText('Version 1');
      fireEvent.click(screen.getByRole('button', { name: 'Play from here' }));
      expect(await screen.findByText('Version 2', {}, { timeout: 4000 })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
      expect(screen.getByRole('button', { name: 'Play from here' })).toBeTruthy();
    }, 10_000);
  });

  describe('two papers', () => {
    it('finds the other paper, opens it beside this one, and each saves on its own', async () => {
      office(
        server((call) =>
          call.method === 'PUT' && call.url === `/documents/${OTHER_ID}/editable`
            ? { status: 201, data: { version: 8 } }
            : undefined,
        ),
      );
      await open('Two papers');
      toRight('The other paper');
      fireEvent.change(screen.getByLabelText('Find the paper to write beside this one'), {
        target: { value: 'Collector' },
      });
      const found = await screen.findByRole('list', { name: 'Papers found' });
      // The paper already open is never offered for the other side.
      expect(within(found).queryByText(CARD.title)).toBeNull();
      fireEvent.click(within(found).getByRole('button', { name: /Reply to the Collector/ }));
      await screen.findByText('Sub: hostel land at Chebrolu');
      // Both stay open; on a narrow screen one of them is behind the side switch.
      expect(screen.getAllByRole('textbox', { name: 'The paper', hidden: true })).toHaveLength(2);
      expect(screen.getAllByRole('toolbar', { name: 'Writing tools', hidden: true })).toHaveLength(
        2,
      );

      const other = screen.getByRole('region', { name: 'The other paper' });
      fireEvent.click(within(other).getByRole('button', { name: 'Save as a new version' }));
      expect(await within(other).findByText('Saved as version 8.')).toBeTruthy();
      const put = calls.filter((c) => c.method === 'PUT');
      expect(put).toHaveLength(1);
      expect(put[0]?.url).toBe(`/documents/${OTHER_ID}/editable`);
      expect((put[0]?.body as { baseVersion: number }).baseVersion).toBe(7);
      expect(window.location.pathname).toBe(`/documents/${CARD.id}/write`);
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    });

    it('each side has its own views: write, output, trace and history trail', async () => {
      office(server());
      await open('Two papers');
      const mine = screen.getByRole('region', { name: 'This paper' });
      for (const each of ['Write', 'Output', 'Trace', 'History trail']) {
        expect(within(mine).getByRole('button', { name: each })).toBeTruthy();
      }
      if (!wide) fireEvent.click(screen.getByRole('button', { name: 'This paper' }));
      fireEvent.click(within(mine).getByRole('button', { name: 'Output' }));
      await waitFor(() =>
        expect(calls.some((c) => c.url === `/documents/${CARD.id}/editable/pdf`)).toBe(true),
      );
    });

    it('switching layout away and back keeps the other paper open', async () => {
      office(server());
      await open('Two papers');
      toRight('The other paper');
      fireEvent.change(screen.getByLabelText('Find the paper to write beside this one'), {
        target: { value: 'Collector' },
      });
      fireEvent.click(
        within(await screen.findByRole('list', { name: 'Papers found' })).getByRole('button', {
          name: /Reply to the Collector/,
        }),
      );
      await screen.findByText('Sub: hostel land at Chebrolu');
      fireEvent.click(screen.getByRole('button', { name: 'One page' }));
      fireEvent.click(screen.getByRole('button', { name: 'Two papers' }));
      expect(screen.getAllByRole('textbox', { name: 'The paper', hidden: true })).toHaveLength(2);
      expect(screen.getByText('Sub: hostel land at Chebrolu')).toBeTruthy();
      expect(calls.filter((c) => c.url === `/documents/${OTHER_ID}/editable`)).toHaveLength(1);
    });
  });

  describe('opening the editor again', () => {
    it('reads the paper afresh, never an old copy, so a save stands on the newest version', async () => {
      let newest = 3;
      office(
        server((call) => {
          if (call.method === 'GET' && call.url === `/documents/${CARD.id}/editable`)
            return { status: 200, data: { ...PAPER, version: newest } };
          if (call.method === 'PUT') return { status: 201, data: { version: newest + 1 } };
          return undefined;
        }),
      );
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      // Away to the paper, someone saves twice meanwhile, and back.
      act(() => {
        window.history.pushState({}, '', `/documents/${CARD.id}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      newest = 5;
      act(() => {
        window.history.pushState({}, '', `/documents/${CARD.id}/write`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(await screen.findByText(/· version 5/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      expect(
        (calls.find((c) => c.method === 'PUT')?.body as { baseVersion: number }).baseVersion,
      ).toBe(5);
    });
  });

  describe('a new paper', () => {
    it('can be written beside its print before it is saved', async () => {
      office(server());
      at('/write');
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      const group = screen.getByRole('group', { name: 'Lay out the editor' });
      expect(within(group).queryByRole('button', { name: 'Two papers' })).toBeNull();
      fireEvent.click(within(group).getByRole('button', { name: 'Writing and output' }));
      await waitFor(() => expect(calls.some((c) => c.url === '/inbox/written/pdf')).toBe(true));
      toRight('Output');
      expect(await screen.findByTitle('New paper, as it will print')).toBeTruthy();
    });
  });
});

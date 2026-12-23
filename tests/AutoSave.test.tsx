import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, PLAIN_PAGE, type EditorDraft, type EditorPaper } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, usual, type Answer, type Call } from './support/api';

/** Auto-save (Sri, 16 Dec 2026): what is typed is kept as the person's own draft, on the server. */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const CARD = { ...DRAFT_CARD, ext: 'docx' };
const words = (...lines: string[]) => ({
  type: 'doc',
  content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});
const PAPER: EditorPaper = {
  id: CARD.id,
  title: CARD.title,
  version: 3,
  canSave: true,
  doc: words('To the District Fire Officer'),
  page: PLAIN_PAGE,
  warnings: [],
};
const AT = '2026-12-16T04:20:00.000Z'; // 09:50 in India
const office = (draft: EditorDraft | null, also?: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => {
    const mine = also?.(call);
    if (mine !== undefined) return mine;
    const url = call.url;
    if (call.method === 'GET' && url === `/documents/${CARD.id}/editable`)
      return { status: 200, data: PAPER };
    if (call.method === 'GET' && (url === `/documents/${CARD.id}/draft` || url === '/drafts/new'))
      return { status: 200, data: { draft } };
    if (call.method === 'PUT' && (url === `/documents/${CARD.id}/draft` || url === '/drafts/new'))
      return { status: 200, data: { savedAt: AT } };
    if (call.method === 'DELETE') return { status: 200, data: { draft: null } };
    if (call.method === 'PUT' && url === `/documents/${CARD.id}/editable`)
      return { status: 201, data: { version: 4 } };
    return usual(call);
  });
};
const kept = (url: string) => calls.filter((c) => c.method === 'PUT' && c.url === url);
const LATER = { timeout: 5_000 };
/** Batch 36: the ribbon. A tool lives on its tab, as in Word. */
const tab = (name: 'Home' | 'Insert' | 'Layout' | 'View') =>
  fireEvent.click(screen.getAllByRole('tab', { name })[0]!);

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  session.signIn('pass-of-babu');
});

describe('auto-save while writing a paper', () => {
  it('keeps a draft a moment after a change, on the version open, and says so', async () => {
    office(null);
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    await screen.findByRole('textbox', { name: 'The paper' });
    expect(screen.getByText(/kept as your draft a few seconds after you stop/)).toBeTruthy();
    expect(kept(`/documents/${CARD.id}/draft`)).toHaveLength(0);
    const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
    tab('Insert');
    fireEvent.click(within(bar).getByRole('button', { name: 'Line across' }));
    await waitFor(() => expect(kept(`/documents/${CARD.id}/draft`)).toHaveLength(1), LATER);
    const sent = kept(`/documents/${CARD.id}/draft`)[0]?.body as {
      baseVersion: number;
      doc: object;
    };
    expect(sent.baseVersion).toBe(3);
    expect(JSON.stringify(sent.doc)).toContain('horizontalRule');
    expect(await screen.findByText(/Draft kept at 09:50\. Only you see it\./)).toBeTruthy();
  });

  it('a change of the page counts too', async () => {
    office(null);
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    await screen.findByRole('textbox', { name: 'The paper' });
    tab('Layout');
    fireEvent.change(screen.getByLabelText('Way up'), { target: { value: 'landscape' } });
    await waitFor(() => expect(kept(`/documents/${CARD.id}/draft`)).toHaveLength(1), LATER);
    expect(kept(`/documents/${CARD.id}/draft`)[0]?.body).toMatchObject({
      page: { orientation: 'landscape' },
    });
  });

  it('opens with the draft when it was written on this version, and can throw it away', async () => {
    office({ baseVersion: 3, doc: words('My unsaved words'), page: PLAIN_PAGE, savedAt: AT });
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    const sheet = await screen.findByRole('textbox', { name: 'The paper' });
    expect(within(sheet).getByText('My unsaved words')).toBeTruthy();
    expect(screen.getByText(/Your unsaved work from 09:50 is back/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Throw it away' }));
    await waitFor(() =>
      expect(within(sheet).getByText('To the District Fire Officer')).toBeTruthy(),
    );
    expect(
      calls.some((c) => c.method === 'DELETE' && c.url === `/documents/${CARD.id}/draft`),
    ).toBe(true);
    expect(screen.queryByText(/is back/)).toBeNull();
  });

  it('a draft on an older version waits: the paper opens as saved, and the person chooses', async () => {
    office({ baseVersion: 2, doc: words('Old unsaved words'), page: PLAIN_PAGE, savedAt: AT });
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    const sheet = await screen.findByRole('textbox', { name: 'The paper' });
    expect(within(sheet).getByText('To the District Fire Officer')).toBeTruthy();
    expect(screen.getByText(/Someone has saved version 3 since/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bring my work back' }));
    expect(await within(sheet).findByText('Old unsaved words')).toBeTruthy();
    // Kept again at once, on the version open now.
    await waitFor(() =>
      expect(kept(`/documents/${CARD.id}/draft`).at(-1)?.body).toMatchObject({ baseVersion: 3 }),
    );
  });

  it('saving a version waits for any draft on its way, and keeps no draft after it', async () => {
    office(null);
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    await screen.findByRole('textbox', { name: 'The paper' });
    const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
    tab('Insert');
    fireEvent.click(within(bar).getByRole('button', { name: 'Line across' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/editable'))).toBe(true),
    );
    const order = calls.filter((c) => c.method === 'PUT').map((c) => c.url);
    const version = order.indexOf(`/documents/${CARD.id}/editable`);
    await new Promise((done) => setTimeout(done, 2_600));
    expect(calls.filter((c) => c.method === 'PUT').slice(version + 1)).toHaveLength(0);
  });

  it('when the draft cannot be kept, it says so plainly and tries again', async () => {
    office(null, (call) =>
      call.method === 'PUT' && call.url === `/documents/${CARD.id}/draft` ? 'no-signal' : undefined,
    );
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    await screen.findByRole('textbox', { name: 'The paper' });
    const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
    tab('Insert');
    fireEvent.click(within(bar).getByRole('button', { name: 'Line across' }));
    expect(
      await screen.findByText(
        /Your draft could not be kept: there is no signal\. It tries again by itself/,
        {},
        LATER,
      ),
    ).toBeTruthy();
  });

  it('a stamped copy keeps no draft', async () => {
    office(null, (call) =>
      call.method === 'GET' && call.url === `/documents/${CARD.id}/editable`
        ? { status: 200, data: { ...PAPER, canSave: false } }
        : undefined,
    );
    at(`/documents/${CARD.id}/write`);
    render(<App dev={false} />);
    await screen.findByRole('textbox', { name: 'The paper' });
    expect(screen.queryByText(/kept as your draft/)).toBeNull();
  });
});

describe('auto-save while writing a new paper', () => {
  it('brings back the paper being written, title too, and keeps the title as it changes', async () => {
    office({
      title: 'Circular on exams',
      doc: words('All staff are informed'),
      page: PLAIN_PAGE,
      savedAt: AT,
    });
    at('/write');
    render(<App dev={false} />);
    const sheet = await screen.findByRole('textbox', { name: 'The paper' });
    expect(within(sheet).getByText('All staff are informed')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Title of the paper').value).toBe(
      'Circular on exams',
    );
    expect(screen.getByText(/The paper you were writing at 09:50 is back/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Title of the paper'), {
      target: { value: 'Circular on the exams' },
    });
    await waitFor(() => expect(kept('/drafts/new')).toHaveLength(1), LATER);
    expect(kept('/drafts/new')[0]?.body).toMatchObject({ title: 'Circular on the exams' });
  });

  it('"Start afresh" throws the draft away and empties the page', async () => {
    office({
      title: 'Circular on exams',
      doc: words('All staff are informed'),
      page: PLAIN_PAGE,
      savedAt: AT,
    });
    at('/write');
    render(<App dev={false} />);
    const sheet = await screen.findByRole('textbox', { name: 'The paper' });
    fireEvent.click(screen.getByRole('button', { name: 'Start afresh' }));
    await waitFor(() => expect(within(sheet).queryByText('All staff are informed')).toBeNull());
    expect(screen.getByLabelText<HTMLInputElement>('Title of the paper').value).toBe('');
    expect(calls.some((c) => c.method === 'DELETE' && c.url === '/drafts/new')).toBe(true);
  });
});

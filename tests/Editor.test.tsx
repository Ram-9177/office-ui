import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, PLAIN_PAGE, type EditorPaper } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, no, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/** Batch 32: the office's own editor, with no Word needed. */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};

const CARD = { ...DRAFT_CARD, ext: 'docx' };
const PAPER: EditorPaper = {
  id: CARD.id,
  title: CARD.title,
  version: 3,
  canSave: true,
  doc: {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Fire NOC' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'To the District Fire Officer' }] },
    ],
  },
  page: PLAIN_PAGE,
  warnings: [],
};
const opens = (paper: EditorPaper) => (call: Call) =>
  call.method === 'GET' && call.url === `/documents/${CARD.id}/editable`
    ? { status: 200, data: paper }
    : undefined;

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  session.signIn('pass-of-babu');
});

atEachSize(() => {
  describe('writing in the app', () => {
    it('opens the paper with its words and every writing tool, each with its name', async () => {
      office(opens(PAPER));
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Write in the app' })).toBeTruthy();
      const sheet = await screen.findByRole('textbox', { name: 'The paper' });
      expect(within(sheet).getByText('To the District Fire Officer')).toBeTruthy();
      const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
      for (const tool of [
        'Bold',
        'Italic',
        'Underline',
        'Align left',
        'Centre',
        'Align right',
        'Justify',
        'Bulleted list',
        'Numbered list',
        'Insert a table',
        'Start a new page',
        'Undo',
        'Redo',
      ]) {
        expect(within(bar).getByRole('button', { name: tool })).toBeTruthy();
      }
      expect(within(bar).getByLabelText('Style')).toBeTruthy();
      expect(within(bar).getByLabelText('Font size')).toBeTruthy();
    });

    it('tells the others "writing" while it is open, and shows who else is on the paper (UAT, 20 Dec)', async () => {
      office((call) => {
        if (call.method === 'POST' && call.url === `/documents/${CARD.id}/here`)
          return {
            status: 200,
            data: {
              others: [
                {
                  name: 'Suresh',
                  role: 'Office staff',
                  paragraph: null,
                  mode: 'reading',
                  since: '2026-12-20T02:20:00.000Z',
                },
              ],
            },
          };
        return opens(PAPER)(call);
      });
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      await waitFor(() => {
        const said = calls.find(
          (c) => c.method === 'POST' && c.url === `/documents/${CARD.id}/here`,
        );
        expect(said?.body).toMatchObject({ mode: 'editing' });
      });
      const here = await screen.findByRole('list', { name: 'Here now' });
      expect(within(here).getByText('Suresh')).toBeTruthy();
    });

    it('saves as a new version on top of the version it opened, with the note', async () => {
      office((call) => {
        if (call.method === 'PUT' && call.url === `/documents/${CARD.id}/editable`)
          return { status: 201, data: { version: 4 } };
        return opens(PAPER)(call);
      });
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.change(screen.getByLabelText('What changed, in a few words (optional)'), {
        target: { value: 'Added the date' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await waitFor(() =>
        expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/editable'))).toBe(true),
      );
      const sent = calls.find((c) => c.method === 'PUT')?.body as {
        baseVersion: number;
        note: string;
        doc: { content: unknown[] };
      };
      expect(sent.baseVersion).toBe(3);
      expect(sent.note).toBe('Added the date');
      expect(JSON.stringify(sent.doc)).toContain('To the District Fire Officer');
    });

    it('opens with the paper’s page, shows its top and bottom lines, and saves the page set', async () => {
      office((call) => {
        if (call.method === 'PUT' && call.url === `/documents/${CARD.id}/editable`)
          return { status: 201, data: { version: 4 } };
        return opens({
          ...PAPER,
          page: { ...PLAIN_PAGE, header: 'Confidential', footer: 'St. Mary’s Group' },
        })(call);
      });
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      expect(screen.getByText('Confidential')).toBeTruthy();
      expect(screen.getByText('St. Mary’s Group')).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Way up'), { target: { value: 'landscape' } });
      fireEvent.change(screen.getByLabelText('Margins'), { target: { value: 'narrow' } });
      fireEvent.click(screen.getByLabelText('Number the pages (Page 1 of 3)'));
      expect(screen.getByText('St. Mary’s Group · Page 1 of …')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      const sent = calls.find((c) => c.method === 'PUT')?.body as { page: unknown };
      expect(sent.page).toEqual({
        size: 'A4',
        orientation: 'landscape',
        margins: 'narrow',
        header: 'Confidential',
        footer: 'St. Mary’s Group',
        pageNumbers: true,
      });
    });

    it('a new page goes into the paper and is saved as a page break', async () => {
      office((call) => {
        if (call.method === 'PUT') return { status: 201, data: { version: 4 } };
        return opens(PAPER)(call);
      });
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      const sheet = await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.click(screen.getByRole('button', { name: 'Start a new page' }));
      expect(within(sheet).getByRole('separator', { name: 'New page' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      // The break is followed by a line to write on, so the next letter typed does not replace it.
      expect(JSON.stringify(calls.find((c) => c.method === 'PUT')?.body)).toContain(
        '{"type":"pageBreak"},{"type":"paragraph"',
      );
    });

    it('a stamped copy shows its page setup but cannot change it', async () => {
      office(opens({ ...PAPER, canSave: false }));
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      expect(screen.getByLabelText<HTMLSelectElement>('Paper size').disabled).toBe(true);
    });

    it('when someone saved meanwhile, says so in the server’s words and keeps the writing', async () => {
      office((call) => {
        if (call.method === 'PUT')
          return no(
            409,
            'SOMEONE_SAVED',
            'Someone saved this paper after you opened it. Copy your changes, open it again, and add them.',
          );
        return opens(PAPER)(call);
      });
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      expect((await screen.findByRole('alert')).textContent).toMatch(/Someone saved this paper/);
      expect(screen.getByText('To the District Fire Officer')).toBeTruthy();
    });

    it('warns before saving over parts the editor does not show', async () => {
      office(
        opens({
          ...PAPER,
          warnings: [
            'Pictures in this paper are not shown in the editor yet. Saving here leaves them out.',
          ],
        }),
      );
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      expect(await screen.findByText(/Pictures in this paper are not shown/)).toBeTruthy();
    });

    it('a stamped copy is shown, never offered for saving', async () => {
      office(opens({ ...PAPER, canSave: false }));
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      expect(await screen.findByText(/This is a stamped copy/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Save as a new version' })).toBeNull();
    });
  });

  describe('a new paper written in the app', () => {
    it('needs a title, then goes to the Inbox as a Word file', async () => {
      office((call) =>
        call.method === 'POST' && call.url === '/inbox/written'
          ? { status: 201, data: { id: 'a1' } }
          : undefined,
      );
      at('/write');
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Write a new paper' })).toBeTruthy();
      const save = screen.getByRole('button', { name: 'Save to my Inbox' });
      expect((save as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(screen.getByLabelText('Title of the paper'), {
        target: { value: 'Letter to the Collector' },
      });
      fireEvent.click(screen.getByLabelText('Keep it to myself until it is filed'));
      fireEvent.click(save);
      await waitFor(() => expect(window.location.pathname).toBe('/inbox'));
      const sent = calls.find((c) => c.url === '/inbox/written')?.body as {
        title: string;
        private: boolean;
        doc: { type: string };
      };
      expect(sent).toMatchObject({
        title: 'Letter to the Collector',
        private: true,
        page: PLAIN_PAGE,
      });
      expect(sent.doc.type).toBe('doc');
    });

    it('the Inbox offers it to whoever may add to the Inbox', async () => {
      at('/inbox');
      render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'Write a new paper' })).toBeTruthy();
    });
  });

  describe('the way in from a paper', () => {
    it('a working Word paper offers "Write in the app"; a PDF does not', async () => {
      office((call) =>
        call.method === 'GET' && call.url === `/documents/${CARD.id}`
          ? { status: 200, data: CARD }
          : undefined,
      );
      at(`/documents/${CARD.id}`);
      const { unmount } = render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'Write in the app' })).toBeTruthy();
      unmount();

      office((call) =>
        call.method === 'GET' && call.url === `/documents/${CARD.id}`
          ? { status: 200, data: { ...CARD, ext: 'pdf' } }
          : undefined,
      );
      render(<App dev={false} />);
      await screen.findByRole('heading', { name: CARD.title });
      expect(screen.queryByRole('link', { name: 'Write in the app' })).toBeNull();
    });
  });
});

/** Batch 34: pictures and signatures. */
const PNG_BYTES = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADklEQVR4nGP4z8DAwMAAAw8BAJ8OWYEAAAAASUVORK5CYII=',
  ),
  (c) => c.charCodeAt(0),
);
const choose = (bytes: Uint8Array<ArrayBuffer>, name: string, type: string) => {
  fireEvent.change(screen.getByLabelText('Choose a picture'), {
    target: { files: [new File([bytes], name, { type })] },
  });
};

atEachSize(() => {
  describe('pictures and signatures', () => {
    const saving = (call: Call) =>
      call.method === 'PUT' ? { status: 201, data: { version: 4 } } : opens(PAPER)(call);

    it('a PNG chosen goes into the paper and is saved inside it, never as a link', async () => {
      office(saving);
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      const sheet = await screen.findByRole('textbox', { name: 'The paper' });
      expect(screen.getByRole('button', { name: 'Add a picture' })).toBeTruthy();
      choose(PNG_BYTES, 'seal.png', 'image/png');
      const img = await within(sheet).findByRole('img', { name: 'Picture' });
      expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
      fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      const sent = JSON.stringify(calls.find((c) => c.method === 'PUT')?.body);
      expect(sent).toContain('"type":"image"');
      expect(sent).toContain('"width":24');
    });

    it('a file that is not a PNG or a JPEG is refused with a sentence, whatever its name', async () => {
      office(saving);
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      choose(new TextEncoder().encode('<svg onload="alert(1)"/>'), 'seal.png', 'image/png');
      expect((await screen.findByRole('alert')).textContent).toBe(
        'Only a PNG or a JPEG picture can be added.',
      );
      expect(screen.queryByRole('img', { name: 'Picture' })).toBeNull();
    });

    it('a picture over 5 MB is refused before it is read', async () => {
      office(saving);
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      const big = new Uint8Array(5 * 1024 * 1024 + 1);
      big.set(PNG_BYTES);
      choose(big, 'big.png', 'image/png');
      expect((await screen.findByRole('alert')).textContent).toContain('at most 5 MB');
    });

    it('a picture in the paper opens with its size, words and place to change', async () => {
      office((call) =>
        opens({
          ...PAPER,
          doc: {
            type: 'doc',
            content: [
              {
                type: 'image',
                attrs: {
                  src: `data:image/png;base64,${btoa(String.fromCharCode(...PNG_BYTES))}`,
                  width: 320,
                  alt: 'The seal',
                },
              },
            ],
          },
        })(call),
      );
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      const sheet = await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.click(within(sheet).getByRole('img', { name: 'The seal' }));
      expect(await screen.findByLabelText('Picture size')).toBeTruthy();
      expect(
        screen.getByLabelText<HTMLInputElement>(
          'Words for the picture, read aloud to people who cannot see it',
        ).value,
      ).toBe('The seal');
      expect(screen.getByRole('button', { name: 'Remove the picture' })).toBeTruthy();
    });

    it('the signature pad opens, cannot be used blank, and cancels', async () => {
      office(saving);
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.click(screen.getByRole('button', { name: 'Add a signature' }));
      const pad = await screen.findByRole('dialog', { name: 'Add a signature' });
      expect(within(pad).getByLabelText('Sign here')).toBeTruthy();
      expect(
        within(pad).getByRole<HTMLButtonElement>('button', { name: 'Use this signature' }).disabled,
      ).toBe(true);
      fireEvent.click(within(pad).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

/** Batch 35: side by side while writing. */
atEachSize(() => {
  describe('side by side', () => {
    it('beside the writing, the changes from the version opened follow the typing', async () => {
      office(opens(PAPER));
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.click(screen.getByRole('radio', { name: 'Beside it: the changes' }));
      const pane = await screen.findByRole('region', { name: 'Changes from version 3' });
      expect(within(pane).getByRole('status').textContent).toBe('No changes yet from version 3.');
      const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
      fireEvent.click(within(bar).getByRole('button', { name: 'Line across' }));
      await waitFor(() =>
        expect(within(pane).getByRole('status').textContent).toBe('1 change from version 3'),
      );
      expect(within(pane).getByText('Added:')).toBeTruthy();
    });

    it('beside the writing, the pages as they print, with the top and bottom lines', async () => {
      office(
        opens({ ...PAPER, page: { ...PLAIN_PAGE, header: 'Confidential', pageNumbers: true } }),
      );
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.click(screen.getByRole('radio', { name: 'Beside it: as it prints' }));
      const page = await screen.findByRole('article', { name: 'Page 1 of 1' });
      expect(within(page).getByText('Fire NOC')).toBeTruthy();
      expect(within(page).getByText('Confidential')).toBeTruthy();
      expect(within(page).getByText('Page 1 of 1')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Start a new page' }));
      expect(await screen.findByRole('article', { name: 'Page 2 of 2' })).toBeTruthy();
      fireEvent.click(screen.getByRole('radio', { name: 'Writing only' }));
      expect(screen.queryByRole('article')).toBeNull();
    });

    it('a new paper offers the printed pages beside it, and no changes (there is nothing before it)', async () => {
      at('/write');
      render(<App dev={false} />);
      await screen.findByRole('heading', { name: 'Write a new paper' });
      expect(screen.getByRole('radio', { name: 'Beside it: as it prints' })).toBeTruthy();
      expect(screen.queryByRole('radio', { name: 'Beside it: the changes' })).toBeNull();
    });
  });
});

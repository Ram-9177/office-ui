import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, PLAIN_PAGE, type EditorPaper } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { Editor } from '@tiptap/core';
import { EXTENSIONS } from '../src/screens/Editor';
import { fontOf, hexOf, lineHeightOf } from '../src/screens/word';
import { DRAFT_CARD, fakeApi, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/**
 * Batch 36 (Sri, 11 Dec 2026): Word's main features in the editor, and the fuller Word layout around the
 * page: the ribbon, find and replace, the navigation pane, the status bar, zoom and full screen.
 */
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
const server = (call: Call): Answer | undefined => {
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}/editable`)
    return { status: 200, data: PAPER };
  if (call.method === 'PUT') return { status: 201, data: { version: 4 } };
  return undefined;
};
const tab = (name: 'Home' | 'Insert' | 'Layout' | 'View') =>
  fireEvent.click(screen.getAllByRole('tab', { name })[0]!);

/** Opens the paper, and chooses all its words, as Ctrl+A does. */
async function openAndChooseAll() {
  office(server);
  at(`/documents/${CARD.id}/write`);
  render(<App dev={false} />);
  const sheet = await screen.findByRole('textbox', { name: 'The paper' });
  fireEvent.keyDown(sheet, { key: 'a', ctrlKey: true });
  return sheet;
}
async function saved(): Promise<string> {
  fireEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
  await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
  return JSON.stringify(calls.find((c) => c.method === 'PUT')?.body);
}

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  session.signIn('pass-of-babu');
  window.localStorage.clear();
});

atEachSize(() => {
  describe('the ribbon', () => {
    it('has Word’s tabs, with Undo and Redo always there', async () => {
      await openAndChooseAll();
      const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
      const tabs = within(bar)
        .getAllByRole('tab')
        .map((t) => t.textContent);
      expect(tabs).toEqual(['Home', 'Insert', 'Layout', 'View']);
      expect(within(bar).getByRole('tab', { name: 'Home' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      for (const each of ['Home', 'Insert', 'Layout', 'View'] as const) {
        tab(each);
        expect(within(bar).getByRole('tabpanel', { name: each })).toBeTruthy();
        expect(within(bar).getByRole('button', { name: 'Undo' })).toBeTruthy();
        expect(within(bar).getByRole('button', { name: 'Redo' })).toBeTruthy();
      }
    });

    it('Home holds Word’s main text and paragraph tools, each with its name', async () => {
      await openAndChooseAll();
      const bar = screen.getByRole('toolbar', { name: 'Writing tools' });
      for (const tool of [
        'Strikethrough',
        'Superscript (Ctrl+.)',
        'Subscript (Ctrl+,)',
        'Text colour',
        'Highlighter',
        'Clear formatting',
        'Decrease indent',
        'Increase indent',
        'Find and replace (Ctrl+F)',
      ]) {
        expect(within(bar).getByRole('button', { name: tool })).toBeTruthy();
      }
      for (const label of ['Style', 'Font', 'Font size', 'Line spacing']) {
        expect(within(bar).getByLabelText(label)).toBeTruthy();
      }
    });

    it('the paper is spell checked, in Indian English', async () => {
      const sheet = await openAndChooseAll();
      expect(sheet.getAttribute('spellcheck')).toBe('true');
      expect(sheet.getAttribute('lang')).toBe('en-IN');
    });
  });

  describe('Word’s main features, saved into the Word file', () => {
    it('strikethrough, superscript and subscript', async () => {
      await openAndChooseAll();
      fireEvent.click(screen.getByRole('button', { name: 'Strikethrough' }));
      fireEvent.click(screen.getByRole('button', { name: 'Superscript (Ctrl+.)' }));
      const body = await saved();
      expect(body).toContain('{"type":"strike"}');
      expect(body).toContain('{"type":"superscript"}');
    });

    it('a text colour and the highlighter, from Word’s own colours', async () => {
      await openAndChooseAll();
      fireEvent.click(screen.getByRole('button', { name: 'Text colour' }));
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Text colour' })).getByRole('button', {
          name: 'Dark red',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Highlighter' }));
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Highlighter' })).getByRole('button', {
          name: 'Yellow',
        }),
      );
      const body = await saved();
      expect(body).toContain('"color":"#c00000"');
      expect(body).toContain('"backgroundColor":"#ffff00"');
    });

    it('the font, line spacing and indent', async () => {
      await openAndChooseAll();
      fireEvent.change(screen.getByLabelText('Font'), { target: { value: 'Times New Roman' } });
      fireEvent.change(screen.getByLabelText('Line spacing'), { target: { value: '1.5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Increase indent' }));
      fireEvent.click(screen.getByRole('button', { name: 'Increase indent' }));
      fireEvent.click(screen.getByRole('button', { name: 'Decrease indent' }));
      const body = await saved();
      expect(body).toContain('"fontFamily":"Times New Roman"');
      expect(body).toContain('"lineHeight":"1.5"');
      expect(body).toContain('"indent":1');
    });

    it('clear formatting takes them all off again', async () => {
      await openAndChooseAll();
      fireEvent.click(screen.getByRole('button', { name: 'Strikethrough' }));
      fireEvent.change(screen.getByLabelText('Line spacing'), { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Clear formatting' }));
      const body = await saved();
      expect(body).not.toContain('strike');
      expect(body).not.toContain('"lineHeight":"2"');
    });

    it('a symbol and today’s date go in from Insert', async () => {
      await openAndChooseAll();
      tab('Insert');
      fireEvent.click(screen.getByRole('button', { name: 'Symbol' }));
      fireEvent.click(screen.getByRole('button', { name: 'Rupee sign' }));
      fireEvent.click(screen.getByRole('button', { name: 'Today’s date' }));
      const body = await saved();
      expect(body).toContain('₹');
      expect(body).toMatch(/\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/);
    });
  });

  describe('find and replace', () => {
    it('Ctrl+F finds every place, and says how many', async () => {
      const sheet = await openAndChooseAll();
      fireEvent.keyDown(sheet, { key: 'f', ctrlKey: true });
      const bar = screen.getByRole('search', { name: 'Find and replace' });
      fireEvent.change(within(bar).getByLabelText('Find'), { target: { value: 'fire' } });
      expect(await within(bar).findByText('1 of 2')).toBeTruthy();
      expect(sheet.querySelectorAll('.office-find')).toHaveLength(2);
      fireEvent.click(within(bar).getByRole('button', { name: 'Next match' }));
      expect(within(bar).getByText('2 of 2')).toBeTruthy();
      fireEvent.click(within(bar).getByLabelText('Match case'));
      expect(within(bar).getByText('Not found')).toBeTruthy();
      fireEvent.click(within(bar).getByRole('button', { name: 'Close find' }));
      expect(screen.queryByRole('search', { name: 'Find and replace' })).toBeNull();
      expect(sheet.querySelectorAll('.office-find')).toHaveLength(0);
    });

    it('Ctrl+H replaces one, or all, and the save carries the new words', async () => {
      const sheet = await openAndChooseAll();
      fireEvent.keyDown(sheet, { key: 'h', ctrlKey: true });
      const bar = screen.getByRole('search', { name: 'Find and replace' });
      fireEvent.change(within(bar).getByLabelText('Find'), { target: { value: 'Fire' } });
      fireEvent.change(within(bar).getByLabelText('Replace with'), {
        target: { value: 'Fire Safety' },
      });
      fireEvent.click(within(bar).getByRole('button', { name: 'Replace all' }));
      const body = await saved();
      expect(body).toContain('Fire Safety NOC');
      expect(body).toContain('District Fire Safety Officer');
    });
  });

  describe('replace, one at a time', () => {
    it('goes on to the very next place, never skipping one', async () => {
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${CARD.id}/editable`)
          return {
            status: 200,
            data: {
              ...PAPER,
              doc: {
                type: 'doc',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Fire one. Fire two. Fire three.' }],
                  },
                ],
              },
            },
          };
        return server(call);
      });
      at(`/documents/${CARD.id}/write`);
      render(<App dev={false} />);
      const sheet = await screen.findByRole('textbox', { name: 'The paper' });
      fireEvent.keyDown(sheet, { key: 'h', ctrlKey: true });
      const bar = screen.getByRole('search', { name: 'Find and replace' });
      fireEvent.change(within(bar).getByLabelText('Find'), { target: { value: 'Fire' } });
      fireEvent.change(within(bar).getByLabelText('Replace with'), { target: { value: 'Water' } });
      fireEvent.click(within(bar).getByRole('button', { name: 'Replace' }));
      expect(sheet.textContent).toBe('Water one. Fire two. Fire three.');
      expect(within(bar).getByText('1 of 2')).toBeTruthy();
      fireEvent.click(within(bar).getByRole('button', { name: 'Replace' }));
      expect(sheet.textContent).toBe('Water one. Water two. Fire three.');
    });
  });

  describe('around the page', () => {
    it('the status bar counts the words and characters', async () => {
      await openAndChooseAll();
      expect(screen.getByText('7 words · 37 characters')).toBeTruthy();
    });

    it('zoom makes the page bigger or smaller, from 50 % to 200 %', async () => {
      await openAndChooseAll();
      fireEvent.click(screen.getAllByRole('button', { name: 'Zoom in' })[0]!);
      expect(screen.getAllByText('110 %').length).toBeGreaterThan(0);
      fireEvent.change(screen.getByLabelText('Zoom'), { target: { value: '200' } });
      expect(
        (screen.getAllByRole('button', { name: 'Zoom in' })[0] as HTMLButtonElement).disabled,
      ).toBe(true);
    });

    it('the navigation pane lists the headings', async () => {
      await openAndChooseAll();
      tab('View');
      fireEvent.click(screen.getByRole('button', { name: 'Navigation pane' }));
      const nav = screen.getByRole('navigation', { name: 'Headings in the paper' });
      expect(within(nav).getByRole('button', { name: 'Fire NOC' })).toBeTruthy();
    });

    it('full screen puts the page above everything, and Esc leaves', async () => {
      await openAndChooseAll();
      tab('View');
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(screen.getByRole('region', { name: 'Full screen' })).toBeTruthy();
      // The screen keeps one title of its own; the paper's own Heading 1 is part of the paper.
      const own = screen
        .getAllByRole('heading', { level: 1 })
        .filter((h) => h.closest('[role="textbox"]') === null);
      expect(own).toHaveLength(1);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('region', { name: 'Full screen' })).toBeNull();
    });
  });
});

describe('what is pasted in is made to fit the lists the server keeps', () => {
  it.each([
    ['rgb(192, 0, 0)', '#c00000'],
    ['#ABC', '#aabbcc'],
    ['#7030A0', '#7030a0'],
    ['rgba(0, 0, 0, 0)', null],
    ['red', null],
    ['url(javascript:x)', null],
  ])('a colour %s becomes %s', (pasted, kept) => {
    expect(hexOf(pasted)).toBe(kept);
  });
  it.each([
    ['"Times New Roman", serif', 'Times New Roman'],
    ['calibri', 'Calibri'],
    ['Comic Sans MS', null],
  ])('a font %s becomes %s', (pasted, kept) => {
    expect(fontOf(pasted)).toBe(kept);
  });
  it.each([
    ['150%', '1.5'],
    ['1.15', '1.15'],
    ['107%', null],
    ['3', null],
  ])('a line height %s becomes %s', (pasted, kept) => {
    expect(lineHeightOf(pasted)).toBe(kept);
  });
});

describe('pasting from a web page or Word', () => {
  /** What the editor makes of pasted HTML: the same rules as a real paste. */
  const pasted = (html: string) => {
    const editor = new Editor({ extensions: EXTENSIONS, content: html });
    const json = JSON.stringify(editor.getJSON());
    editor.destroy();
    return json;
  };

  it('a coloured span brings no empty font size, so the save is never refused', () => {
    const json = pasted('<p><span style="color: rgb(0, 112, 192)">blue words</span></p>');
    expect(json).toContain('"color":"#0070c0"');
    expect(json).not.toContain('"fontSize":""');
  });

  it.each([
    ['12pt', '12pt'],
    ['16px', '12pt'],
    ['18.6667px', '14pt'],
    ['13pt', null],
    ['large', null],
  ])('a font size %s becomes %s', (size, kept) => {
    const json = pasted(`<p><span style="font-size: ${size}">words</span></p>`);
    if (kept === null) expect(json).not.toMatch(/"fontSize":"/);
    else expect(json).toContain(`"fontSize":"${kept}"`);
  });
});

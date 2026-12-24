import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, type AssistantMessage } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { blocksOf, paperOf } from '../src/screens/assistantText';
import { timeLeft } from '../src/screens/Connections';
import { sizeWords } from '../src/ui/words';
import { fakeApi, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/** Batch 37: the Assistant, full Claude inside the office app (Sri: instead of the Claude app). */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const USAGE = {
  spentPaise: 31_200,
  budgetPaise: 200_000,
  minePaise: 4_000,
  connected: true,
  usual: 'claude-haiku-5-5',
  models: [
    {
      id: 'claude-haiku-5-5',
      label: 'Claude Haiku 5.5',
      level: 'low',
      levelName: 'Low',
      cost: '₹',
    },
    {
      id: 'claude-sonnet-5-5',
      label: 'Claude Sonnet 5.5',
      level: 'medium',
      levelName: 'Medium',
      cost: '₹₹',
    },
  ],
};
const answer = (text: string): AssistantMessage => ({
  id: 'm-2',
  speaker: 'assistant',
  text,
  added: [],
  level: 'low',
  costPaise: 4,
  at: '2026-12-23T10:00:00.000Z',
});
const CHAT = {
  id: 'chat-1',
  title: 'Letter to the bank',
  messages: [
    {
      ...answer('Write a letter to the bank.'),
      id: 'm-1',
      speaker: 'person' as const,
      level: null,
      costPaise: 0,
    },
    answer('**Subject:** Hostel loan statement\n\n- Account 4417\n- For 2025-26'),
  ],
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('the Assistant', () => {
    it('is in the menu, shows the month’s cost against the budget, and the ready-made starts', async () => {
      at('/assistant');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.url === '/assistant/usage') return { status: 200, data: USAGE };
        if (call.url === '/assistant/chats')
          return { status: 200, data: { page: 1, pageSize: 50, total: 0, rows: [] } };
        return undefined;
      });
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { level: 1, name: 'Assistant' })).toBeTruthy();
      // One main, the shell's (23 Dec walk: the screen had a second one).
      expect(screen.getAllByRole('main')).toHaveLength(1);
      expect(screen.getAllByRole('link', { name: /Assistant/ }).length).toBeGreaterThan(0);
      expect(screen.getByText(/This month/).textContent).toContain('₹2,000');
      fireEvent.click(screen.getByRole('button', { name: 'Translate into Telugu' }));
      expect(screen.getByLabelText<HTMLTextAreaElement>('Your question').value).toContain('Telugu');
    });

    it('asks on Low by default, with the paper added, and shows the answer with what it cost', async () => {
      at('/assistant');
      session.signIn('pass-of-babu');
      let asked = false;
      office((call) => {
        if (call.url === '/assistant/usage') return { status: 200, data: USAGE };
        if (call.url === '/assistant/chats')
          return {
            status: 200,
            data: {
              page: 1,
              pageSize: 50,
              total: asked ? 1 : 0,
              rows: asked
                ? [{ id: 'chat-1', title: CHAT.title, lastAt: '2026-12-23T10:00:00.000Z' }]
                : [],
            },
          };
        if (call.url === '/search')
          return {
            status: 200,
            data: {
              q: 'loan',
              page: 1,
              pageSize: 20,
              total: 1,
              register: { total: 0, rows: [] },
              rows: [
                {
                  id: 'paper-1',
                  title: 'Hostel loan sanction',
                  ext: 'pdf',
                  room: 'records',
                  status: 'record',
                  currentRevision: 'Rev 1',
                  party: null,
                  refNo: null,
                  business: { id: 'b', code: 'SRU', name: 'Uni' },
                  matter: { id: 'm', title: 'Banking' },
                  snippet: null,
                  updatedAt: '2026-12-01T00:00:00.000Z',
                },
              ],
            },
          };
        if (call.method === 'POST' && call.url === '/assistant/ask') {
          asked = true;
          return {
            status: 200,
            data: { chatId: 'chat-1', title: CHAT.title, answer: CHAT.messages[1] },
          };
        }
        if (call.url === '/assistant/chats/chat-1') return { status: 200, data: CHAT };
        return undefined;
      });
      render(<App dev={false} />);
      fireEvent.change(await screen.findByLabelText('Your question'), {
        target: { value: 'Write a letter to the bank.' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Add a paper' }));
      fireEvent.change(screen.getByLabelText('Find the paper'), { target: { value: 'loan' } });
      fireEvent.click(screen.getByRole('button', { name: 'Look for it' }));
      fireEvent.click(await screen.findByRole('button', { name: /Hostel loan sanction/ }));
      expect(
        within(screen.getByRole('list', { name: 'Added to the question' })).getByText(
          /Hostel loan sanction · SRU/,
        ),
      ).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
      await waitFor(() => expect(calls.some((c) => c.url === '/assistant/ask')).toBe(true));
      expect(calls.find((c) => c.url === '/assistant/ask')?.body).toEqual({
        text: 'Write a letter to the bank.',
        model: 'claude-haiku-5-5',
        paperIds: ['paper-1'],
        fileIds: [],
      });
      // The answer, its bold and its list shown as such, never as raw marks.
      expect(await screen.findByText('Subject:')).toBeTruthy();
      expect(screen.getByText('Account 4417').tagName).toBe('LI');
      expect(screen.getByText(/about ₹0\.04/)).toBeTruthy();
      // Into the office's own editor, ready to change: the AI saves nothing itself.
      fireEvent.click(screen.getByRole('button', { name: 'Make this a Word paper' }));
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Write a new paper' }),
      ).toBeTruthy();
      expect(screen.getByRole('textbox', { name: 'The paper' }).textContent).toContain(
        'Hostel loan statement',
      );
      expect(screen.getByText(/The Assistant's answer is here/)).toBeTruthy();
      expect(calls.some((c) => c.method === 'POST' && c.url.startsWith('/write'))).toBe(false);
    });

    it('a search result whose words are not read yet says so', async () => {
      at('/search?q=gate');
      session.signIn('pass-of-babu');
      office((call) =>
        call.url === '/search'
          ? {
              status: 200,
              data: {
                q: 'gate',
                page: 1,
                pageSize: 20,
                total: 1,
                register: { total: 0, rows: [] },
                rows: [
                  {
                    id: 'paper-9',
                    title: 'Zebra crossing',
                    ext: 'pdf',
                    room: 'legacy',
                    status: 'reference',
                    currentRevision: null,
                    party: null,
                    refNo: null,
                    business: { id: 'b', code: 'SRU', name: 'Uni' },
                    matter: { id: 'm', title: 'Old files' },
                    snippet: null,
                    wordsRead: false,
                    updatedAt: '2026-12-01T00:00:00.000Z',
                  },
                ],
              },
            }
          : undefined,
      );
      render(<App dev={false} />);
      expect(await screen.findByText(/Its words are not read yet/)).toBeTruthy();
    });

    it('keeps working after an answer in a browser whose scrolling answers with a promise (23 Dec walk)', async () => {
      const before = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      try {
        at('/assistant?chat=chat-1');
        session.signIn('pass-of-babu');
        office((call) => {
          if (call.url === '/assistant/usage') return { status: 200, data: USAGE };
          if (call.url === '/assistant/chats')
            return { status: 200, data: { page: 1, pageSize: 50, total: 0, rows: [] } };
          if (call.url === '/assistant/chats/chat-1') return { status: 200, data: CHAT };
          return undefined;
        });
        const { unmount } = render(<App dev={false} />);
        expect(await screen.findByText('Account 4417')).toBeTruthy();
        expect(() => unmount()).not.toThrow();
      } finally {
        if (before === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
        else Object.defineProperty(Element.prototype, 'scrollIntoView', before);
      }
    });

    it('says so plainly when no AI is connected', async () => {
      at('/assistant');
      session.signIn('pass-of-babu');
      office((call) =>
        call.url === '/assistant/usage'
          ? { status: 200, data: { ...USAGE, connected: false, models: [] } }
          : undefined,
      );
      render(<App dev={false} />);
      expect(
        await screen.findByRole('heading', {
          level: 1,
          name: 'The Assistant is not connected yet.',
        }),
      ).toBeTruthy();
    });

    it('shows the server’s own words when the month’s budget is used up', async () => {
      at('/assistant');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.url === '/assistant/usage') return { status: 200, data: USAGE };
        if (call.url === '/assistant/chats')
          return { status: 200, data: { page: 1, pageSize: 50, total: 0, rows: [] } };
        if (call.url === '/assistant/ask')
          return {
            status: 429,
            data: { code: 'AI_BUDGET', error: "This month's AI budget of ₹2,000 is used up." },
          };
        return undefined;
      });
      render(<App dev={false} />);
      fireEvent.change(await screen.findByLabelText('Your question'), {
        target: { value: 'One more' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
      expect((await screen.findByRole('alert')).textContent).toContain(
        'budget of ₹2,000 is used up',
      );
    });
  });
});

describe('the answer as text and as a paper', () => {
  it('reads headings, lists and paragraphs, and keeps bold in the Word paper', () => {
    expect(blocksOf('# Title\nLine one\nline two\n\n- a\n- b\n1. c')).toEqual([
      { kind: 'heading', text: 'Title' },
      { kind: 'paragraph', text: 'Line one\nline two' },
      { kind: 'list', ordered: false, items: ['a', 'b'] },
      { kind: 'list', ordered: true, items: ['c'] },
    ]);
    expect(paperOf('Dear **Sir**,')).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Dear ' },
            { type: 'text', text: 'Sir', marks: [{ type: 'bold' }] },
            { type: 'text', text: ',' },
          ],
        },
      ],
    });
  });

  it('says sizes and time left in plain words', () => {
    expect(sizeWords(322_122_547_200)).toBe('300 GB');
    expect(sizeWords(1_099_511_627_776)).toBe('1.0 TB');
    expect(timeLeft(45)).toBe('45 minutes');
    expect(timeLeft(300)).toBe('5 hours');
    expect(timeLeft(4320)).toBe('3 days');
  });
});

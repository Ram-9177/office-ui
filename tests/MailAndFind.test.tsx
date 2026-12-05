import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, type Connection, type FoundByAi, type Preview } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, no, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

/** Batch 17: mail through Power Automate, who is working now, closing notes, summaries, find it for me. */
const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const settle = () => new Promise((r) => setTimeout(r, 0));

const CARD = {
  ...DRAFT_CARD,
  ext: 'docx',
  versions: DRAFT_CARD.versions.map((v, i) =>
    i === 0 ? { ...v, summary: 'Asks the Registrar to renew the lease for five years.' } : v,
  ),
};
const tag = {
  name: 'Anand',
  role: 'records_owner',
  roleLabel: 'Records owner',
  at: '2026-11-11T03:10:00.000Z',
  how: 'word',
  wordAccount: null,
  version: 2,
};
const PREVIEW: Preview = {
  kind: 'tagged',
  sinceVersion: null,
  versions: 2,
  summaries: [
    { version: 2, summary: 'Asks the Registrar to renew the lease for five years.', tag },
  ],
  paragraphs: [
    {
      index: 0,
      text: 'To the Registrar',
      status: 'same',
      runs: [{ text: 'To the Registrar', change: 'same' }],
      by: tag,
    },
  ],
};
let editing: {
  sessionId: string;
  name: string;
  role: string | null;
  since: string;
  mine: boolean;
}[];
const paper = (call: Call): Answer | undefined => {
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}`)
    return { status: 200, data: CARD };
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}/preview`)
    return { status: 200, data: PREVIEW };
  if (call.method === 'GET' && call.url === `/documents/${CARD.id}/editing`)
    return { status: 200, data: { rows: editing } };
  if (call.method === 'POST' && call.url === `/documents/${CARD.id}/close-edit`) {
    editing = [];
    return { status: 201, data: null };
  }
  if (call.method === 'POST' && call.url === `/documents/${CARD.id}/mail`)
    return { status: 201, data: { register: 'OUT/2026-27/0007' } };
  return undefined;
};

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
  editing = [];
});

atEachSize(() => {
  describe('on a paper', () => {
    beforeEach(() => {
      at(`/documents/${CARD.id}`);
      session.signIn('pass-of-babu');
    });

    it('says what the paper says, by version, in the preview and in the versions', async () => {
      office(paper);
      render(<App dev={false} />);
      expect(await screen.findByText(/Version 2, saved by Anand \(Records owner\)/)).toBeTruthy();
      expect(screen.getAllByText(/renew the lease for five years/).length).toBeGreaterThanOrEqual(
        2,
      );
      expect(screen.getByText(/Version 2, saved by Anand \(Records owner\)/)).toBeTruthy();
    });

    it('shows who is working on it now, with their role', async () => {
      editing = [
        {
          sessionId: 's1',
          name: 'Anand',
          role: 'Records owner',
          since: '2026-11-11T04:30:00.000Z',
          mine: false,
        },
      ];
      office(paper);
      render(<App dev={false} />);
      const now = await screen.findByLabelText('Working on it now');
      expect(within(now).getByText('Anand')).toBeTruthy();
      expect(within(now).getByText(/Records owner/)).toBeTruthy();
      expect(within(now).queryByLabelText(/Finished\?/)).toBeNull();
    });

    it('the person working on it finishes with a note, which is sent as written', async () => {
      editing = [
        {
          sessionId: 's2',
          name: 'Babu',
          role: 'Office staff',
          since: '2026-11-11T04:30:00.000Z',
          mine: true,
        },
      ];
      office(paper);
      render(<App dev={false} />);
      const now = await screen.findByLabelText('Working on it now');
      expect(within(now).getByText('You')).toBeTruthy();
      fireEvent.change(within(now).getByLabelText(/Finished\?/), {
        target: { value: 'Changed the rent line.' },
      });
      fireEvent.click(within(now).getByRole('button', { name: 'Finish, with this note' }));
      await settle();
      expect(calls.find((c) => c.url.endsWith('/close-edit'))?.body).toEqual({
        note: 'Changed the rent line.',
      });
    });

    it('sends the paper by mail through the office flow, and says the register line', async () => {
      office(paper);
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Send by mail' }));
      const form = screen.getByRole('form', { name: 'Send by mail' });
      fireEvent.change(within(form).getByLabelText(/^To/), {
        target: { value: 'registrar@made-up.example, dean@made-up.example' },
      });
      fireEvent.change(within(form).getByLabelText(/for the register/), {
        target: { value: 'The Registrar' },
      });
      fireEvent.click(within(form).getByRole('button', { name: 'Send' }));
      expect(await within(form).findByText(/OUT\/2026-27\/0007/)).toBeTruthy();
      expect(calls.find((c) => c.url.endsWith('/mail'))?.body).toMatchObject({
        to: ['registrar@made-up.example', 'dean@made-up.example'],
        receiver: 'The Registrar',
        format: 'pdf',
        letterheadId: null,
      });
    });

    it('says the server’s words when mail is not connected', async () => {
      office((call) =>
        call.url === `/documents/${CARD.id}/mail`
          ? no(
              409,
              'NO_FLOW',
              'Mail is not connected yet. An admin connects Power Automate in Connections.',
            )
          : paper(call),
      );
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Send by mail' }));
      const form = screen.getByRole('form', { name: 'Send by mail' });
      fireEvent.change(within(form).getByLabelText(/^To/), {
        target: { value: 'a@made-up.example' },
      });
      fireEvent.change(within(form).getByLabelText(/for the register/), { target: { value: 'A' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Send' }));
      expect(await within(form).findByText(/An admin connects Power Automate/)).toBeTruthy();
    });
  });

  describe('find it for me', () => {
    beforeEach(() => {
      at('/search');
      session.signIn('pass-of-babu');
    });

    it('shows what it looked for, its answer, and each paper and mail with a summary', async () => {
      const found: FoundByAi = {
        question: 'girls hostel',
        lookedFor: ['girls hostel', 'hostel block'],
        by: 'ai',
        answer: 'The trust approved a hostel block for 400 girls [P1].',
        papers: [
          {
            ref: 'P1',
            id: CARD.id,
            title: 'Hostel block extension',
            business: 'UNI',
            room: 'working',
            final: null,
            summary: 'Approves a 400-girl hostel block.',
            readByAi: true,
          },
        ],
        mails: [
          {
            ref: 'M1',
            id: 'm1',
            subject: 'Hostel estimate',
            sender: 'engineer@made-up.example',
            sentAt: '2026-11-10T05:00:00.000Z',
            summary: 'Sends the estimate of the hostel block.',
          },
        ],
      };
      office((call) => (call.url === '/ai/find' ? { status: 200, data: found } : undefined));
      render(<App dev={false} />);
      fireEvent.change(await screen.findByLabelText('What do you need?'), {
        target: { value: 'girls hostel' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Find it' }));
      expect(
        await screen.findByText('The trust approved a hostel block for 400 girls [P1].'),
      ).toBeTruthy();
      expect(screen.getByText(/“hostel block”/)).toBeTruthy();
      const papers = screen.getByRole('region', { name: 'Papers found' });
      expect(within(papers).getByRole('link', { name: /Hostel block extension/ })).toBeTruthy();
      expect(within(papers).getByText('Approves a 400-girl hostel block.')).toBeTruthy();
      expect(within(papers).getByText('[P1]')).toBeTruthy();
      const mails = screen.getByRole('region', { name: 'Mails found' });
      expect(within(mails).getByText('Sends the estimate of the hostel block.')).toBeTruthy();
    });
  });
});

describe('Connections: mail through Power Automate', () => {
  const NONE = {
    set: false,
    opens: false,
    hint: null,
    setAt: null,
    expiresOn: null,
    daysLeft: null,
  };
  const blank = (kind: 'microsoft' | 'ai' | 'flow'): Connection => ({
    kind,
    enabled: false,
    settings: {},
    key: NONE,
    check: null,
    updatedAt: null,
  });

  it('the admin pastes the flow address; it is sent once and the box is emptied', async () => {
    at('/admin/connections');
    session.signIn('pass-of-farah');
    const ADDRESS =
      'https://prod-01.centralindia.logic.azure.com/workflows/made-up/invoke?sig=made-up';
    office((call) => {
      if (call.method === 'GET' && call.url === '/connections')
        return {
          status: 200,
          data: {
            microsoft: blank('microsoft'),
            ai: blank('ai'),
            flow: blank('flow'),
            providers: [{ key: 'claude', name: 'Claude', defaultModel: 'claude-haiku-5-5' }],
          },
        };
      if (call.method === 'PUT' && call.url === '/connections/flow')
        return {
          status: 200,
          data: { ...blank('flow'), key: { ...NONE, set: true, opens: true, hint: 'e-up' } },
        };
      return undefined;
    });
    render(<App dev={false} />);
    const box = await screen.findByLabelText('Flow address');
    fireEvent.change(box, { target: { value: ADDRESS } });
    const card = box.closest('section') ?? document.body;
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }));
    await settle();
    expect(calls.find((c) => c.url === '/connections/flow')?.body).toEqual({ address: ADDRESS });
    expect(await screen.findByText(/flow address pasted/i)).toBeTruthy();
    expect(screen.queryByDisplayValue(ADDRESS)).toBeNull();
  });
});

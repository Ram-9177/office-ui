import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import {
  ARRIVAL,
  DPR_MATTER,
  DRAFT_CARD,
  fakeApi,
  FINAL_CARD,
  no,
  PAPER,
  SRU,
  usual,
  type Answer,
  type Call,
} from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
/** The usual answers, with some calls answered by the test itself. */
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const sent = (method: string, url: string) =>
  calls.find((call) => call.method === method && call.url === url);

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('the Inbox', () => {
    beforeEach(() => {
      at('/inbox');
      session.signIn('pass-of-babu');
    });

    it('shows what waits, who dropped it, and what Word saved with nobody named', async () => {
      render(<App dev={false} />);

      expect(await screen.findByText('SRU hostel DPR final v3.docx')).toBeTruthy();
      expect(screen.getByText(/dropped by Babu/)).toBeTruthy();
      expect(screen.getByText('Loan request letter to bank.docx')).toBeTruthy();
      expect(screen.getByText(/saved on the shared account/)).toBeTruthy();
      expect(screen.getAllByText(/20 KB/)).toHaveLength(2);
    });

    it('filing offers the title and the Business the app suggests, and sends what the person confirms', async () => {
      office((call) =>
        call.method === 'POST' && call.url === `/inbox/${ARRIVAL.id}/file`
          ? { status: 201, data: PAPER }
          : undefined,
      );
      render(<App dev={false} />);
      const row = (await screen.findByText(ARRIVAL.name)).closest<HTMLElement>('li')!;
      fireEvent.click(within(row).getByRole('button', { name: 'File it' }));

      const title = await within(row).findByLabelText(/Title of the paper/);
      expect((title as HTMLInputElement).value).toBe('Hostel DPR');
      await within(row).findByRole('option', { name: /Sunrise University/ });
      expect(within(row).getByLabelText<HTMLSelectElement>('Business').value).toBe(SRU.id);
      // The Confidential room is offered: Babu is named for it, whichever role he is working in.
      expect(within(row).getByLabelText(/Confidential/)).toBeTruthy();

      await within(row).findByRole('option', { name: 'Hostel Block DPR' });
      fireEvent.change(within(row).getByLabelText('Matter'), { target: { value: DPR_MATTER.id } });
      fireEvent.change(title, { target: { value: 'Hostel Block DPR' } });
      fireEvent.change(within(row).getByLabelText('Kind of paper'), { target: { value: 'dpr' } });
      fireEvent.click(within(row).getByRole('button', { name: 'File this paper' }));

      expect(await screen.findByText(/Filed as “Hostel Block DPR”/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Open the paper' }).getAttribute('href')).toBe(
        `/documents/${PAPER.id}`,
      );
      expect(sent('POST', `/inbox/${ARRIVAL.id}/file`)?.body).toEqual({
        matterId: DPR_MATTER.id,
        room: 'working',
        title: 'Hostel Block DPR',
        docType: 'dpr',
        party: null,
        docDate: null,
        refNo: null,
      });
    });

    it('a title the server refuses is said in the server’s words, and nothing is lost from the form', async () => {
      office((call) =>
        call.method === 'POST' && call.url === `/inbox/${ARRIVAL.id}/file`
          ? no(
              400,
              'TITLE_HAS_STATE',
              'Leave "final" out of the title. Final is a stamp, not part of the name.',
            )
          : undefined,
      );
      render(<App dev={false} />);
      const row = (await screen.findByText(ARRIVAL.name)).closest<HTMLElement>('li')!;
      fireEvent.click(within(row).getByRole('button', { name: 'File it' }));
      await within(row).findByRole('option', { name: 'Hostel Block DPR' });
      fireEvent.change(within(row).getByLabelText('Matter'), { target: { value: DPR_MATTER.id } });
      fireEvent.change(within(row).getByLabelText(/Title of the paper/), {
        target: { value: 'Hostel DPR final' },
      });
      fireEvent.click(within(row).getByRole('button', { name: 'File this paper' }));

      expect(
        await screen.findByText(
          'Leave "final" out of the title. Final is a stamp, not part of the name.',
        ),
      ).toBeTruthy();
      expect(within(row).getByLabelText<HTMLInputElement>(/Title of the paper/).value).toBe(
        'Hostel DPR final',
      );
    });

    it('a look in the shared account says what it found, in words', async () => {
      office((call) =>
        call.method === 'POST' && call.url === '/inbox/look'
          ? {
              status: 200,
              data: { arrived: 2, changed: 0, left: 0, versions: 1, strays: 0, missing: 0 },
            }
          : undefined,
      );
      render(<App dev={false} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Look in the Microsoft account' }));

      expect(
        await screen.findByText('Found: 2 new in the Inbox; 1 new version of working papers.'),
      ).toBeTruthy();
    });
  });

  describe('the file card of a paper', () => {
    beforeEach(() => at(`/documents/${PAPER.id}`));

    it('a draft says so in pencil, and its first stamp is a revision with a change note', async () => {
      office((call) =>
        call.method === 'POST' && call.url === `/documents/${PAPER.id}/stamp`
          ? { status: 201, data: { ...PAPER, status: 'final', currentRevision: '1' } }
          : undefined,
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(await screen.findByRole('heading', { name: 'Hostel Block DPR' })).toBeTruthy();
      expect(screen.getByText('Draft')).toBeTruthy();
      expect(screen.getByText('This paper has not been marked Final yet.')).toBeTruthy();
      // Before the first final there is nothing to correct: the size of the change is not asked.
      expect(screen.queryByText('How big is the change?')).toBeNull();
      const press = screen.getByRole('button', { name: 'Mark Final' });
      expect((press as HTMLButtonElement).disabled).toBe(true);
      // UAT, 20 Dec: the grey button says why it waits.
      expect(screen.getByText('Write what changed, then Mark Final.')).toBeTruthy();

      fireEvent.change(screen.getByLabelText('What changed, in one line'), {
        target: { value: 'First final, for the board' },
      });
      fireEvent.click(press);

      await waitFor(() =>
        expect(sent('POST', `/documents/${PAPER.id}/stamp`)?.body).toEqual({
          size: 'revision',
          changeNote: 'First final, for the board',
          onWhoseWord: null,
        }),
      );
    });

    it('a final shows its stamp, which copy is current, which was replaced and which was withdrawn', async () => {
      office((call) =>
        call.method === 'GET' && call.url === `/documents/${PAPER.id}`
          ? { status: 200, data: FINAL_CARD }
          : undefined,
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(await screen.findByText('Final · Rev 2')).toBeTruthy();
      expect(
        screen.getByText(/The working file has changed since Rev 2\. What went out is still Rev 2/),
      ).toBeTruthy();
      const copies = screen.getByRole('region', { name: 'Stamped copies' });
      const [current, withdrawn, old] = within(copies).getAllByRole('listitem');
      expect(within(current as HTMLElement).getByText('The current final')).toBeTruthy();
      expect(within(current as HTMLElement).getByText(/on the word of Chairman sir/)).toBeTruthy();
      expect(within(withdrawn as HTMLElement).getByText(/Wrong annexure attached/)).toBeTruthy();
      expect(
        within(old as HTMLElement).getByText('Superseded: a newer final replaced it'),
      ).toBeTruthy();
      // Only the current final goes outside.
      expect(
        within(copies).getAllByRole('button', { name: 'Make a clean copy for outside' }),
      ).toHaveLength(1);
      expect(
        within(current as HTMLElement).getByRole('button', {
          name: 'Make a clean copy for outside',
        }),
      ).toBeTruthy();
      // Babu withdraws what he stamped himself, and not what Suresh stamped; a withdrawn copy offers nothing.
      expect(within(current as HTMLElement).getByText('Withdraw this stamped copy')).toBeTruthy();
      expect(within(withdrawn as HTMLElement).queryByText('Withdraw this stamped copy')).toBeNull();
      // With a final in hand, the next stamp asks how big the change is.
      expect(screen.getByText('How big is the change?')).toBeTruthy();
      expect(screen.getByText(/saved in Word, by nobody the app knows/)).toBeTruthy();
    });

    it('the Chairman works on a paper like everyone (Sri, 6 Dec): stamp, save, change the tags', async () => {
      session.signIn('pass-of-iyer');
      render(<App dev={false} />);

      expect(await screen.findByRole('heading', { name: 'Hostel Block DPR' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Save a copy to this computer' })).toBeTruthy();
      for (const name of ['Mark Final', 'Change the title or the tags']) {
        expect(screen.getByRole('button', { name }), name).toBeTruthy();
      }
      expect(screen.getByText('Save my work as the next version')).toBeTruthy();
    });

    it('a paper that cannot be opened says so, without saying whether it exists', async () => {
      office((call) =>
        call.url === `/documents/${PAPER.id}`
          ? no(404, 'NOT_FOUND', 'There is no such paper.')
          : undefined,
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(
        await screen.findByRole('heading', { name: 'This paper could not be opened.' }),
      ).toBeTruthy();
      expect(screen.getByText('It may have been deleted, or it is not open to you.')).toBeTruthy();
    });

    it('the tags can be changed by whoever may edit: only what the form holds is sent', async () => {
      office((call) =>
        call.method === 'PATCH'
          ? { status: 200, data: { ...DRAFT_CARD, party: 'The Registrar' } }
          : undefined,
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Change the title or the tags' }));
      fireEvent.change(screen.getByLabelText('From or to (the party)'), {
        target: { value: 'The Registrar' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save the tags' }));

      await waitFor(() =>
        expect(sent('PATCH', `/documents/${PAPER.id}`)?.body).toEqual({
          title: 'Hostel Block DPR',
          docType: 'dpr',
          party: 'The Registrar',
          docDate: null,
          refNo: null,
          summary: null,
        }),
      );
    });
  });
});

describe('a Matter', () => {
  it('lists its papers room by room, each with its state in words', async () => {
    at(`/matters/${DPR_MATTER.id}`);
    session.signIn('pass-of-babu');
    render(<App dev={false} />);

    const working = await screen.findByRole('region', { name: 'Working' });
    expect(
      within(working)
        .getByRole('link', { name: /Hostel Block DPR/ })
        .getAttribute('href'),
    ).toBe(`/documents/${PAPER.id}`);
    expect(within(working).getByText('Draft')).toBeTruthy();
    // Renaming, closing and merging: everyone but the admin (Sri, 6 Dec), office staff too.
    expect(screen.getByText('Rename this Matter')).toBeTruthy();
  });
});

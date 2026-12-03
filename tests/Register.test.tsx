import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import {
  fakeApi,
  FINAL_CARD,
  LINE,
  no,
  PAPER,
  SRU,
  usual,
  WENT,
  type Answer,
  type Call,
} from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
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
  describe('the register', () => {
    beforeEach(() => at('/register'));

    it('shows the inward lines first, each with its number, its day and who wrote it', async () => {
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(await screen.findByText('IN/2026-27/0007')).toBeTruthy();
      expect(screen.getByText('10 Nov 2026')).toBeTruthy();
      expect(screen.getByText('The Registrar')).toBeTruthy();
      expect(screen.getByText(/By post · kept at Almirah 2 · written by Babu/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Register' })).toBeTruthy();
    });

    it('the outward register says which stamped copy went, for the office’s eyes only', async () => {
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Outward: what went out' }));

      expect(await screen.findByText('OUT/2026-27/0002')).toBeTruthy();
      expect(screen.getByText(/Rev 1, inside the office only/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Open the paper' }).getAttribute('href')).toBe(
        `/documents/${PAPER.id}`,
      );
      await waitFor(() =>
        expect(calls.filter((call) => call.url === '/register').at(-1)?.params).toMatchObject({
          direction: 'outward',
          page: 1,
        }),
      );
    });

    it('a new line is sent as it was typed, and the number the server gave is shown', async () => {
      office((call) =>
        call.method === 'POST' && call.url === '/register'
          ? { status: 201, data: { ...LINE, number: 'IN/2026-27/0008' } }
          : undefined,
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByText('Write a new inward line'));
      const write = screen.getByRole('button', { name: 'Write the line and give it a number' });
      expect((write as HTMLButtonElement).disabled).toBe(true);

      await screen.findByRole('option', { name: /Sunrise University/ });
      await screen.findByRole('option', { name: 'By post' });
      fireEvent.change(screen.getByLabelText('Business'), { target: { value: SRU.id } });
      fireEvent.change(screen.getByLabelText('Who it came from'), { target: { value: 'UGC' } });
      fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Annual return' } });
      fireEvent.change(screen.getByLabelText('How it travelled'), { target: { value: 'post' } });
      fireEvent.click(write);

      expect(await screen.findByText('Written as IN/2026-27/0008.')).toBeTruthy();
      expect(sent('POST', '/register')?.body).toEqual({
        direction: 'inward',
        businessId: SRU.id,
        // The day starts at today in India, as the server told it: never the device's own day.
        entryDate: '2026-11-11',
        party: 'UGC',
        subject: 'Annual return',
        mode: 'post',
        theirRef: null,
        dueDate: null,
        keptAt: null,
      });
    });

    it('a refusal is said in the server’s words', async () => {
      office((call) =>
        call.method === 'POST' && call.url === '/register'
          ? no(400, 'DATE_AHEAD', 'That day has not come yet. Give the day the paper came or went.')
          : undefined,
      );
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByText('Write a new inward line'));
      await screen.findByRole('option', { name: /Sunrise University/ });
      fireEvent.change(screen.getByLabelText('Business'), { target: { value: SRU.id } });
      fireEvent.change(screen.getByLabelText('Who it came from'), { target: { value: 'UGC' } });
      fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Annual return' } });
      fireEvent.click(screen.getByRole('button', { name: 'Write the line and give it a number' }));

      expect(
        await screen.findByText('That day has not come yet. Give the day the paper came or went.'),
      ).toBeTruthy();
    });

    it('whoever wrote a line may strike it with a reason; another person’s line is the records owner’s to strike', async () => {
      office((call) =>
        call.method === 'POST' && call.url === `/register/${LINE.id}/strike`
          ? { status: 200, data: LINE }
          : undefined,
      );
      session.signIn('pass-of-babu');
      const first = render(<App dev={false} />);
      fireEvent.click(await screen.findByText('Strike this line'));
      const strike = screen.getByRole('button', { name: 'Strike IN/2026-27/0007' });
      expect((strike as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(screen.getByLabelText('Why is it struck?'), {
        target: { value: 'Entered twice' },
      });
      fireEvent.click(strike);
      await waitFor(() =>
        expect(sent('POST', `/register/${LINE.id}/strike`)?.body).toEqual({
          reason: 'Entered twice',
        }),
      );
      // Suresh wrote the outward line: Babu is not offered to strike it.
      fireEvent.click(screen.getByRole('button', { name: 'Outward: what went out' }));
      await screen.findByText('OUT/2026-27/0002');
      expect(screen.queryByText('Strike this line')).toBeNull();
      first.unmount();

      session.signIn('pass-of-anand');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Outward: what went out' }));
      await screen.findByText('OUT/2026-27/0002');
      expect(screen.getByText('Strike this line')).toBeTruthy();
    });

    it('a struck line stays, crossed out, with its reason, and offers nothing more', async () => {
      office((call) =>
        call.method === 'GET' && call.url === '/register'
          ? {
              status: 200,
              data: {
                page: 1,
                pageSize: 25,
                total: 1,
                rows: [{ ...LINE, struck: { at: LINE.enteredAt, reason: 'Entered twice' } }],
              },
            }
          : undefined,
      );
      session.signIn('pass-of-anand');
      render(<App dev={false} />);

      expect(await screen.findByText('Struck: Entered twice')).toBeTruthy();
      expect(screen.getByText('IN/2026-27/0007').className).toContain('line-through');
      expect(screen.queryByText('Strike this line')).toBeNull();
      expect(screen.queryByText('Add their number or the proof')).toBeNull();
    });

    it('the Chairman reads the register and is offered nothing to write', async () => {
      session.signIn('pass-of-iyer');
      render(<App dev={false} />);

      expect(await screen.findByText('IN/2026-27/0007')).toBeTruthy();
      expect(screen.queryByText('Write a new inward line')).toBeNull();
      expect(screen.queryByText('Add their number or the proof')).toBeNull();
      expect(screen.queryByText('Strike this line')).toBeNull();
    });

    it('the admin has no Register line in the menu, and the address shows the server’s refusal', async () => {
      session.signIn('pass-of-farah');
      render(<App dev={false} />);

      expect(await screen.findByText('The register could not be loaded.')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
    });

    it('an empty register says so; with no signal it says that', async () => {
      office((call) =>
        call.url === '/register'
          ? { status: 200, data: { page: 1, pageSize: 25, total: 0, rows: [] } }
          : undefined,
      );
      session.signIn('pass-of-babu');
      const first = render(<App dev={false} />);
      expect(
        await screen.findByText('No line has been written in this register yet.'),
      ).toBeTruthy();
      first.unmount();

      fakeApi(api, (call) => (call.url === '/register' ? 'no-signal' : usual(call)));
      render(<App dev={false} />);
      expect(await screen.findByRole('button', { name: /try again/i })).toBeTruthy();
    });
  });

  describe('where each final went, on the file card', () => {
    beforeEach(() => {
      at(`/documents/${PAPER.id}`);
      office((call) =>
        call.method === 'GET' && call.url === `/documents/${PAPER.id}`
          ? { status: 200, data: FINAL_CARD }
          : call.method === 'POST' && call.url === '/revisions/rev-2/went'
            ? { status: 201, data: { ...WENT, number: 'OUT/2026-27/0003', revision: '2' } }
            : undefined,
      );
    });

    it('flags whoever still holds an old final, and lists under each copy where it went', async () => {
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(
        await screen.findByText(
          /The bank, loans desk still holds Rev 1, sent on 11 Nov 2026\. The current final has not gone to them\./,
        ),
      ).toBeTruthy();
      const old = screen.getByRole('list', { name: 'Where Rev 1 went' });
      expect(within(old).getByText('OUT/2026-27/0002')).toBeTruthy();
      expect(within(old).getByText(/By hand · taken by Babu/)).toBeTruthy();
      expect(
        within(screen.getByRole('list', { name: 'Where Rev 2 went' })).queryAllByRole('listitem'),
      ).toEqual([]);
      // A withdrawn copy went nowhere: it has no such list.
      expect(screen.queryByRole('list', { name: 'Where Rev 1.1 went' })).toBeNull();
    });

    it('recording where the current final went sends what was typed', async () => {
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      fireEvent.click(await screen.findByText('Record where Rev 2 went'));
      const copies = screen.getByRole('region', { name: 'Stamped copies' });
      const [current] = within(copies).getAllByRole('listitem');
      const form = within(current as HTMLElement);
      await form.findAllByRole('option', { name: 'By email' });

      fireEvent.change(form.getAllByLabelText('Who received it')[0] as HTMLElement, {
        target: { value: 'The bank, loans desk' },
      });
      fireEvent.change(form.getAllByLabelText('How it went')[0] as HTMLElement, {
        target: { value: 'email' },
      });
      fireEvent.click(
        form.getAllByRole('button', {
          name: 'Record it in the outward register',
        })[0] as HTMLElement,
      );

      expect(
        await screen.findByText('Written in the outward register as OUT/2026-27/0003.'),
      ).toBeTruthy();
      expect(sent('POST', '/revisions/rev-2/went')?.body).toEqual({
        receiver: 'The bank, loans desk',
        sentOn: '2026-11-11',
        mode: 'email',
        takenBy: null,
        theirRef: null,
        proof: null,
      });
    });

    it('a copy that has gone out is not offered for withdrawal; the Chairman is offered nothing to record', async () => {
      session.signIn('pass-of-anand');
      const first = render(<App dev={false} />);
      await screen.findByRole('list', { name: 'Where Rev 1 went' });
      const copies = screen.getByRole('region', { name: 'Stamped copies' });
      const cards = within(copies)
        .getAllByRole('listitem')
        .filter((each) => each.parentElement?.parentElement === copies);
      expect(cards).toHaveLength(3);
      expect(within(cards[0] as HTMLElement).getByText('Withdraw this stamped copy')).toBeTruthy();
      expect(within(cards[2] as HTMLElement).queryByText('Withdraw this stamped copy')).toBeNull();
      first.unmount();

      session.signIn('pass-of-iyer');
      render(<App dev={false} />);
      await screen.findByRole('list', { name: 'Where Rev 1 went' });
      expect(screen.queryByText(/Record where Rev/)).toBeNull();
      expect(screen.queryByText('Add their number or the proof')).toBeNull();
    });
  });
});

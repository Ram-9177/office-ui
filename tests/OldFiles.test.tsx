import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { BANKING, fakeApi, no, PAPER, SRU, usual, type Answer, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const office = (own: (call: Call) => Answer | undefined) => {
  calls = fakeApi(api, (call) => own(call) ?? usual(call));
};
const sent = (method: string, url: string) =>
  calls.filter((call) => call.method === method && call.url === url);
const old = (id: string, title: string, more: object = {}) => ({
  ...PAPER,
  id,
  title,
  room: 'legacy',
  status: 'legacy',
  businessCode: 'SRU',
  ...more,
});
const page = (rows: unknown[]) => ({
  status: 200,
  data: { page: 1, pageSize: 50, total: rows.length, rows },
});

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('old files', () => {
    beforeEach(() => {
      office((call) => {
        if (call.url === '/legacy' && call.method === 'GET') {
          return page([
            old('o-1', '2019 › Bank › Loan letter'),
            old('o-2', '2019 › Bank › Sanction'),
          ]);
        }
        if (call.url === '/legacy/look')
          return { status: 200, data: { listed: 2, skipped: 1, read: 2 } };
        if (call.url === '/twins') {
          return page([
            {
              fingerprint: 'f'.repeat(64),
              papers: [
                { ...old('t-1', 'Circular'), matterTitle: 'Old files', mayPutAside: true },
                { ...old('t-2', 'Circular copy'), matterTitle: 'Old files', mayPutAside: true },
              ],
            },
            {
              fingerprint: 'e'.repeat(64),
              papers: [
                { ...old('s-1', 'Stamped copy'), matterTitle: 'Old files', mayPutAside: true },
                {
                  ...PAPER,
                  id: 's-2',
                  title: 'Stamped paper',
                  businessCode: 'SRU',
                  matterTitle: 'Banking',
                  mayPutAside: false,
                },
              ],
            },
          ]);
        }
        if (call.url === '/twins/merge') return { status: 200, data: { putAside: ['t-2'] } };
        if (call.url === '/documents/o-2/refile') {
          return no(409, 'TITLE_TAKEN', 'A paper of this name is already in this Matter.');
        }
        if (call.url.endsWith('/refile')) return { status: 200, data: PAPER };
        return undefined;
      });
      session.signIn('pass-of-anand');
      at('/old-files');
    });

    it('looks in Legacy for the Business picked, and says what it found', async () => {
      render(<App dev={false} />);
      expect(await screen.findByRole('heading', { name: 'Old files' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Old files' })).toBeTruthy();
      const look = screen.getByRole('button', { name: 'Look for old files' });
      expect((look as HTMLButtonElement).disabled).toBe(true);

      await screen.findAllByRole('option', { name: /Sunrise University/ });
      fireEvent.change(screen.getByLabelText('Business for the rest'), {
        target: { value: SRU.id },
      });
      fireEvent.click(look);

      expect(
        await screen.findByText(/Listed 2 new files; read the words of 2; 1 left out/),
      ).toBeTruthy();
      expect(sent('POST', '/legacy/look')[0]?.body).toEqual({ businessId: SRU.id });
    });

    it('files the picked files into one Matter, and says which could not go, in the server’s words', async () => {
      render(<App dev={false} />);
      const list = await screen.findByRole('region', { name: 'Old files waiting to be filed' });
      await within(list).findByText('2019 › Bank › Loan letter.docx');
      fireEvent.click(within(list).getByLabelText('Pick 2019 › Bank › Loan letter'));
      fireEvent.click(within(list).getByLabelText('Pick 2019 › Bank › Sanction'));
      expect(screen.getByText('2 picked.')).toBeTruthy();
      // A second tap takes a file off the list again.
      fireEvent.click(within(list).getByLabelText('Pick 2019 › Bank › Sanction'));
      expect(screen.getByText('1 picked.')).toBeTruthy();
      fireEvent.click(within(list).getByLabelText('Pick 2019 › Bank › Sanction'));

      const business = screen.getAllByLabelText('Business').at(-1) as HTMLSelectElement;
      fireEvent.change(business, { target: { value: SRU.id } });
      await screen.findByRole('option', { name: BANKING.title });
      fireEvent.change(screen.getByLabelText('Matter'), { target: { value: BANKING.id } });
      fireEvent.change(screen.getByLabelText('Room'), { target: { value: 'library' } });
      fireEvent.click(screen.getByRole('button', { name: 'File 2 into this Matter' }));

      expect(await screen.findByText('Filed 1.')).toBeTruthy();
      expect(screen.getByText('A paper of this name is already in this Matter.')).toBeTruthy();
      expect(sent('POST', '/documents/o-1/refile')[0]?.body).toEqual({
        matterId: BANKING.id,
        room: 'library',
      });
      await waitFor(() =>
        expect(screen.getByText('Pick old files in the list below.')).toBeTruthy(),
      );
    });

    it('twins: keep one, put the rest aside; a stamped paper is never offered to put aside', async () => {
      render(<App dev={false} />);
      const twins = await screen.findByRole('region', { name: 'Duplicate files' });
      const [plain, stamped] = await within(twins).findAllByRole('listitem');

      fireEvent.click(
        within(plain as HTMLElement).getByRole('button', { name: 'Keep this one, put 1 aside' }),
      );
      await waitFor(() =>
        expect(sent('POST', '/twins/merge')[0]?.body).toEqual({ keepId: 't-1', asideIds: ['t-2'] }),
      );

      // The stamped paper is chosen to keep at first; picking the old copy to keep is blocked.
      expect(
        within(stamped as HTMLElement).getByText(/record or stamped: never put aside/),
      ).toBeTruthy();
      // The stamped paper is the one chosen to keep at first.
      expect(
        within(stamped as HTMLElement)
          .getAllByRole<HTMLInputElement>('radio')
          .map((radio) => radio.checked),
      ).toEqual([false, true]);
      fireEvent.click(within(stamped as HTMLElement).getAllByRole('radio')[0] as HTMLElement);
      expect(
        within(stamped as HTMLElement).getByText(
          'Keep the record or stamped paper: it cannot be put aside.',
        ),
      ).toBeTruthy();
      expect(
        within(stamped as HTMLElement).getByRole<HTMLButtonElement>('button', {
          name: /Keep this one/,
        }).disabled,
      ).toBe(true);
    });

    it('office staff have an Old files line (Sri, 6 Dec); the admin has none', async () => {
      session.signIn('pass-of-babu');
      at('/');
      const first = render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'Old files' })).toBeTruthy();
      first.unmount();
      session.signIn('pass-of-farah');
      render(<App dev={false} />);
      expect(await screen.findByRole('link', { name: 'People and roles' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Old files' })).toBeNull();
    });
  });
});

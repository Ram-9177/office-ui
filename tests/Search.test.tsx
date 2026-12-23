import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import { DRAFT_CARD, fakeApi, no, PAPER, usual, type Call } from './support/api';
import { atEachSize } from './support/sizes';

const at = (address: string) => window.history.replaceState(null, '', address);
let calls: Call[];
const searches = () => calls.filter((call) => call.url === '/search');

beforeEach(() => {
  session.signOut();
  calls = fakeApi(api, usual);
});

atEachSize(() => {
  describe('search', () => {
    it('asks nothing of the server until something is looked for', async () => {
      at('/search');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(await screen.findByRole('heading', { name: 'Search' })).toBeTruthy();
      const go = screen.getByRole('button', { name: 'Search' });
      expect((go as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(screen.getByLabelText('What are you looking for?'), {
        target: { value: 'm' },
      });
      expect((go as HTMLButtonElement).disabled).toBe(true);
      expect(searches()).toEqual([]);
      expect(screen.getByRole('link', { name: 'Search' })).toBeTruthy();
    });

    it('shows each paper found with its place, its state and where the words were found', async () => {
      at('/search');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);
      fireEvent.change(await screen.findByLabelText('What are you looking for?'), {
        target: { value: ' moratorium ' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));

      const papers = await screen.findByRole('list', { name: 'Papers found' });
      // The papers themselves, not the badges listed inside each one.
      const [first, second] = Array.from(papers.children);
      expect(screen.getByRole('heading', { name: '2 papers' })).toBeTruthy();
      expect(
        within(first as HTMLElement)
          .getByRole('link', { name: 'Hostel Block DPR' })
          .getAttribute('href'),
      ).toBe(`/documents/${PAPER.id}`);
      // 22 Dec (Sri): the Business, the subfolder, the room, the state and the tags are badges.
      const badges = within(first as HTMLElement).getByRole('list', { name: 'About this paper' });
      expect(
        within(badges)
          .getAllByRole('listitem')
          .map((each) => each.textContent),
      ).toEqual(['SRU', 'Hostel Block DPR', 'Working', 'Final · Rev 2', 'DPR', 'State Bank']);
      // The word that matched is marked; what the file holds is shown as letters, never run as a page.
      const mark = within(first as HTMLElement).getByText('moratorium');
      expect(mark.tagName).toBe('MARK');
      expect(within(first as HTMLElement).getByText(/<b>not bold<\/b>/)).toBeTruthy();
      expect((first as HTMLElement).querySelector('b')).toBeNull();
      expect(
        within(
          within(second as HTMLElement).getByRole('list', { name: 'About this paper' }),
        ).getByText('Draft'),
      ).toBeTruthy();
      expect(searches().at(-1)?.params).toEqual({ q: 'moratorium', page: 1, pageSize: 20 });
      // The address holds what was looked for, so the page can be shared or come back to.
      expect(window.location.search).toBe('?q=moratorium');
    });

    it('lists the lines of the registers that match, and says when there are more', async () => {
      at('/search?q=moratorium');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      const lines = await screen.findByRole('region', { name: 'Lines of the registers found' });
      expect(within(lines).getByRole('heading', { name: '7 lines in the registers' })).toBeTruthy();
      expect(within(lines).getByText('OUT/2026-27/0002')).toBeTruthy();
      expect(within(lines).getByText(/These are the newest 1\./)).toBeTruthy();
      expect(within(lines).getByRole('link', { name: 'Register' }).getAttribute('href')).toBe(
        '/register',
      );
    });

    it('nothing found says so, and says what is not read yet', async () => {
      at('/search?q=zebra');
      session.signIn('pass-of-babu');
      render(<App dev={false} />);

      expect(await screen.findByText('Nothing found for “zebra”.')).toBeTruthy();
      expect(screen.getByText(/The words inside PDFs and scans are not read yet/)).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Lines of the registers found' })).toBeNull();
    });

    it('a refusal is said in the server’s words; with no signal it says that', async () => {
      fakeApi(api, (call) =>
        call.url === '/search'
          ? no(400, 'INPUT', 'Keep what you look for under 120 letters.')
          : usual(call),
      );
      at('/search?q=toolong');
      session.signIn('pass-of-babu');
      const first = render(<App dev={false} />);
      expect(await screen.findByText('Keep what you look for under 120 letters.')).toBeTruthy();
      first.unmount();

      fakeApi(api, (call) => (call.url === '/search' ? 'no-signal' : usual(call)));
      render(<App dev={false} />);
      expect(await screen.findByRole('button', { name: /try again/i })).toBeTruthy();
    });

    it('the admin has no Search line: the admin does not read the papers', async () => {
      at('/');
      session.signIn('pass-of-farah');
      render(<App dev={false} />);

      expect(await screen.findByRole('link', { name: 'People and roles' })).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Search' })).toBeNull();
    });
  });
});

describe('the file card says whether the words inside are searched', () => {
  it('in the server’s own words', async () => {
    fakeApi(api, (call) =>
      call.method === 'GET' && call.url === `/documents/${PAPER.id}`
        ? {
            status: 200,
            data: {
              ...DRAFT_CARD,
              text: {
                state: 'no_reader',
                chars: 0,
                says: 'The words inside this kind of file are not read yet. Its title and tags are searched.',
              },
            },
          }
        : usual(call),
    );
    at(`/documents/${PAPER.id}`);
    session.signIn('pass-of-babu');
    render(<App dev={false} />);

    await waitFor(() =>
      expect(
        screen.getByText(
          'The words inside this kind of file are not read yet. Its title and tags are searched.',
        ),
      ).toBeTruthy(),
    );
  });
});

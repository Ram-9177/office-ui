import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import { App } from '../src/App';
import { session } from '../src/session';
import {
  fakeApi,
  FINAL_CARD,
  no,
  PAPER,
  PRINT,
  PRINT_LOOKUP,
  SCAN,
  SCAN_ARRIVAL,
  usual,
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
  URL.createObjectURL = vi.fn(() => 'blob:mock-pdf');
  URL.revokeObjectURL = vi.fn();
});

atEachSize(() => {
  describe('printing any stamped copy and viewing attached scans', () => {
    it('lets staff print a stamped copy with a code and downloads the clean PDF', async () => {
      at(`/documents/${PAPER.id}`);
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === `/documents/${PAPER.id}`) {
          return { status: 200, data: FINAL_CARD };
        }
        if (call.method === 'POST' && call.url === '/revisions/rev-2/print') {
          return { status: 201, data: { ...PRINT, id: 'print-2', revisionId: 'rev-2' } };
        }
        if (call.method === 'GET' && call.url === '/prints/print-2/content') {
          return {
            status: 200,
            data: new Blob(['%PDF-1.7'], { type: 'application/pdf' }),
            headers: { 'content-disposition': 'attachment; filename="Hostel Block DPR.pdf"' },
          };
        }
        return undefined;
      });
      render(<App dev={false} />);

      const rev2Card = (await screen.findByText('Two floors added')).closest<HTMLElement>('li')!;
      const withdrawnCard = screen.getByText(/Wrong annexure attached/).closest<HTMLElement>('li')!;
      expect(within(withdrawnCard).queryByRole('button', { name: 'Print with a code' })).toBeNull();
      fireEvent.click(within(rev2Card).getByRole('button', { name: 'Print with a code' }));

      expect(await screen.findByText(/Printed as “Hostel Block DPR.pdf”/)).toBeTruthy();
      expect(sent('POST', '/revisions/rev-2/print')).toBeTruthy();
      expect(sent('GET', '/prints/print-2/content')).toBeTruthy();
    });

    it('shows printed copies and attached signed scans, and hides Print from the Chairman', async () => {
      at(`/documents/${PAPER.id}`);
      session.signIn('pass-of-iyer');
      const withPrintAndScan = {
        ...FINAL_CARD,
        revisions: FINAL_CARD.revisions.map((r) =>
          r.id === 'rev-1' ? { ...r, prints: [PRINT], scans: [SCAN] } : r,
        ),
      };
      office((call) =>
        call.method === 'GET' && call.url === `/documents/${PAPER.id}`
          ? { status: 200, data: withPrintAndScan }
          : undefined,
      );
      render(<App dev={false} />);

      expect(await screen.findByText('Signed and received scans')).toBeTruthy();
      expect(screen.getByText(/Changed by hand/)).toBeTruthy();
      expect(screen.getByText(/Chairman signed with date note/)).toBeTruthy();
      expect(screen.getByRole('link', { name: PRINT.code }).getAttribute('href')).toBe(
        `/p/${PRINT.code}`,
      );
      expect(screen.queryByRole('button', { name: 'Print with a code' })).toBeNull();
    });
  });

  describe('scanning back through the Inbox', () => {
    it('detects the print code on an Inbox scan and attaches it onto the stamped copy', async () => {
      at('/inbox');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === '/inbox') {
          return {
            status: 200,
            data: { page: 1, pageSize: 100, total: 1, rows: [SCAN_ARRIVAL] },
          };
        }
        if (call.method === 'POST' && call.url === `/inbox/${SCAN_ARRIVAL.id}/attach-scan`) {
          return {
            status: 201,
            data: {
              scan: SCAN,
              print: PRINT,
              document: PAPER,
              revision: PRINT_LOOKUP.revision,
              newerFinalExists: true,
            },
          };
        }
        return undefined;
      });
      render(<App dev={false} />);

      expect(await screen.findByText(/This scan carries print code/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Attach as signed scan' }));

      expect(await screen.findByText(/Matches “Hostel Block DPR” · Rev 1/)).toBeTruthy();
      expect(screen.getByText(/A newer final exists: Rev 2/)).toBeTruthy();

      fireEvent.click(screen.getByLabelText(/Was anything changed by hand/));
      fireEvent.change(screen.getByLabelText(/Note on the signed scan/), {
        target: { value: 'Chairman signed with date note' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Attach to this stamped copy' }));

      expect(await screen.findByText(/Filed as “Hostel Block DPR”/)).toBeTruthy();
      expect(sent('POST', `/inbox/${SCAN_ARRIVAL.id}/attach-scan`)?.body).toEqual({
        code: PRINT.code,
        handChanges: true,
        note: 'Chairman signed with date note',
      });
    });
  });

  describe('printed copy lookup screen (/p/:code)', () => {
    it('shows which stamped copy the code belongs to and warns when a newer final exists', async () => {
      at(`/p/${PRINT.code}`);
      session.signIn('pass-of-iyer');
      render(<App dev={false} />);

      expect(await screen.findByRole('heading', { name: 'Hostel Block DPR' })).toBeTruthy();
      expect(screen.getByText(/A newer final exists: Rev 2/)).toBeTruthy();
      expect(screen.getByText(/Chairman signed with date note/)).toBeTruthy();
    });

    it('shows the server refusal or no-signal state when a code cannot be found or reached', async () => {
      at('/p/unknownCode12345');
      session.signIn('pass-of-babu');
      office((call) =>
        call.method === 'GET' && call.url === '/prints/lookup'
          ? no(404, 'NOT_FOUND', 'There is no print with this code.')
          : undefined,
      );
      render(<App dev={false} />);
      expect(await screen.findByText('There is no print with this code.')).toBeTruthy();

      office((call) =>
        call.method === 'GET' && call.url === '/prints/lookup' ? 'no-signal' : undefined,
      );
      at('/p/noSignalCode1234');
      render(<App dev={false} />);
      await waitFor(() => expect(screen.getByText(/No signal/)).toBeTruthy());
    });
  });

  describe('authenticator QR picture', () => {
    it('shows the QR image when starting authenticator setup in Your sign-in', async () => {
      at('/me/signin');
      session.signIn('pass-of-babu');
      office((call) => {
        if (call.method === 'GET' && call.url === '/me/login') {
          return {
            status: 200,
            data: {
              id: 'login-1',
              person: { id: 'person-2', name: 'Babu' },
              login: 'babu',
              mustChange: false,
              authenticator: 'off',
              locked: false,
              lockedUntil: null,
              off: false,
              passwordSetAt: '2026-11-11T03:00:00.000Z',
              lastSignInAt: null,
            },
          };
        }
        if (call.method === 'POST' && call.url === '/me/authenticator') {
          return {
            status: 200,
            data: {
              key: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
              uri: 'otpauth://totp/Office:babu?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
              qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
            },
          };
        }
        return undefined;
      });
      render(<App dev={false} />);

      fireEvent.click(await screen.findByRole('button', { name: 'Set up the authenticator app' }));
      const qr = await screen.findByAltText('Authenticator QR code');
      expect(qr.getAttribute('src')).toContain('data:image/svg+xml;utf8,');
    });
  });
});

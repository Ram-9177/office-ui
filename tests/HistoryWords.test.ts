import { describe, expect, it } from 'vitest';
import { actWords, changeParts, changeWords } from '../src/screens/History';

/**
 * UAT, 20 Dec 2026: History showed raw computer data (userId, UTC times, fingerprints, role codes).
 * Now each line is in words a person reads, and ids and fingerprints are left out.
 */
describe('History in plain words', () => {
  it('a role given: the role by its name, no ids', () => {
    const lines = changeWords({
      after: {
        role: 'records_owner',
        userId: '0a300000-0000-4000-8000-000000000005',
        startsAt: null,
        businessId: null,
        endsAt: null,
      },
    });
    expect(lines).toEqual(['Role: Records owner']);
    expect(actWords('office.role.give', { after: { role: 'records_owner', endsAt: null } })).toBe(
      'Gave a role',
    );
  });

  it('a role ended: the day in India time, not a computer time', () => {
    const change = { before: { endsAt: null }, after: { endsAt: '2026-12-20T02:25:38.292Z' } };
    expect(changeWords(change)).toEqual(['Ends: Sun 20 Dec · 07:55']);
    expect(actWords('office.role.give', change)).toBe('Ended a role');
  });

  it('a paper filed: title, room and kind in words; no Matter id, no fingerprint', () => {
    const lines = changeWords({
      after: {
        room: 'working',
        title: 'Reply to the Collector',
        status: 'record',
        docType: 'letter',
        matterId: '0a410000-0000-4000-8000-000000000004',
        fingerprint: 'e6eae77e79b86da4bdfbd13ef7cfe5fbf836ee90ff2591b61134cf13500000000',
      },
    });
    expect(lines).toEqual([
      'Room: Working',
      'Title: Reply to the Collector',
      'Status: Kept as it came',
      'Kind of paper: Letter',
    ]);
    expect(lines.join(' ')).not.toMatch(/[0-9a-f]{8}-|fingerprint|matterId/i);
  });

  it('a print or a clean copy: the file, the pages, and why it went out', () => {
    expect(
      changeWords({
        printed: {
          printId: '0a500000-0000-4000-8000-000000000001',
          revisionId: '0a500000-0000-4000-8000-000000000002',
          pageCount: 1,
          fileName: 'Reply.pdf',
          reason: { pick: 'To the bank', note: 'SBI Tenali, for the loan file' },
        },
      }),
    ).toEqual([
      'Pages: 1',
      'File name: Reply.pdf',
      'Why it went out: To the bank (SBI Tenali, for the loan file)',
    ]);
    expect(
      changeWords({
        outwardCopy: '0a500000-0000-4000-8000-000000000003',
        revisionId: '0a500000-0000-4000-8000-000000000002',
        fileName: 'Reply.docx',
        fingerprint: 'abc123abc123abc123abc123abc123',
        reason: { pick: 'For our records', note: 'Office file' },
        changeNote: 'Corrected the survey number',
      }),
    ).toEqual([
      'File name: Reply.docx',
      'Why it went out: For our records (Office file)',
      'What changed: Corrected the survey number',
    ]);
  });

  // 22 Dec (Sri): what each line is about stands apart (in bold) from what it says.
  it('gives each line its heading and its words apart, for the heading in bold', () => {
    expect(changeParts({ after: { role: 'staff' } })).toEqual([['Role', 'Office staff']]);
  });

  it('a final sent out: plain words, a plain date, nothing said twice', () => {
    expect(
      changeWords({
        before: { status: 'final', currentRevision: '1' },
        after: { status: 'final', currentRevision: '2' },
      }),
    ).toEqual(['Current revision: 1 → 2']);
    expect(
      changeWords({
        mode: 'hand',
        went: 'OUT/2026-27/0001',
        label: '2',
        sentOn: '2026-12-21',
        receiver: 'District Collector, Guntur',
      }),
    ).toEqual([
      'How it went: By hand',
      'Register number: OUT/2026-27/0001',
      'Revision: 2',
      'Sent on: 21 Dec 2026',
      'Received by: District Collector, Guntur',
    ]);
    expect(actWords('office.print.make', {})).toBe('Printed with a code');
  });
});

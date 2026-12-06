import { AxiosError, type AxiosInstance } from 'axios';
import type {
  Arrival,
  Business,
  Lists,
  Matter,
  Me,
  MyRole,
  Paper,
  PaperCard,
  PrintLookup,
  PrintRecord,
  PrintScanRecord,
  Revision,
  RegisterLine,
  SearchHit,
  SearchResults,
} from '../../src/api';

/** One call the web app made, as the API would see it. */
export interface Call {
  method: string;
  url: string;
  pass: string | undefined;
  role: string | undefined;
  body: unknown;
  /** The query the call carried: `?state=…`. */
  params: Record<string, unknown> | undefined;
  /** True when the call carried a file: its bytes, not text. */
  file: boolean;
}

export type Answer =
  { status: number; data: unknown; headers?: Record<string, string> } | 'no-signal';

/**
 * Stands in for office-server in a test: every call the app makes is written down, and answered by
 * the function given. A status of 400 or more fails the call, as the real client does.
 */
export function fakeApi(api: AxiosInstance, answer: (call: Call) => Answer): Call[] {
  const calls: Call[] = [];
  api.defaults.adapter = (config) => {
    const headers = config.headers;
    const call: Call = {
      method: (config.method ?? 'get').toUpperCase(),
      url: config.url ?? '',
      pass: (headers.get('Authorization') as string | undefined)?.replace(/^Bearer /, ''),
      role: headers.get('X-Office-Role') as string | undefined,
      body: typeof config.data === 'string' ? (JSON.parse(config.data) as unknown) : undefined,
      params: config.params as Record<string, unknown> | undefined,
      file: typeof Blob !== 'undefined' && config.data instanceof Blob,
    };
    calls.push(call);
    const result = answer(call);
    if (result === 'no-signal') {
      return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config));
    }
    const response = {
      status: result.status,
      data: result.data,
      statusText: '',
      headers: result.headers ?? {},
      config,
    };
    return result.status >= 400
      ? Promise.reject(new AxiosError('Refused', 'ERR_BAD_REQUEST', config, null, response))
      : Promise.resolve(response);
  };
  return calls;
}

export const no = (status: number, code: string, error: string): Answer => ({
  status,
  data: { code, error },
});
const page = <T>(rows: T[]) => ({ page: 1, pageSize: 100, total: rows.length, rows });

/** The worked moment of the tests: Wednesday 11 November 2026, 08:50 in India. */
export const TIME = { now: '2026-11-11T03:20:00.000Z', stands: false };

const ENTER = ['office.me.view'];
const STAFF = [
  ...ENTER,
  'office.business.view',
  'office.matter.view',
  'office.matter.create',
  'office.inbox.view',
  'office.inbox.add',
  'office.inbox.file',
  'office.document.view',
  'office.document.edit',
  'office.document.stamp',
  'office.draft.delete',
  'office.revision.withdraw',
  'office.copy.make',
  'office.paper.share',
  'office.print.make',
  'office.scan.attach',
  'office.register.view',
  'office.register.add',
  'office.submission.record',
  'office.search.use',
  'office.mail.connect',
  'office.mail.view',
  'office.mail.hide',
  'office.ai.view',
  'office.ai.connect',
  'office.research.check',
];
const role = (n: number, key: string, label: string, permissions: string[]): MyRole => ({
  assignmentId: `0a500000-0000-4000-8000-00000000000${n}`,
  role: key,
  label,
  campusId: 'campus-main',
  campusName: 'Head Office',
  businessId: null,
  business: null,
  permissions,
});
const who = (n: number, name: string, roles: MyRole[]): Me => ({
  person: { id: `person-${n}`, name },
  time: TIME,
  roles,
});

export const ANAND = who(1, 'Anand', [
  role(1, 'records_owner', 'Records owner', [
    ...STAFF,
    'office.business.manage',
    'office.matter.manage',
    'office.role.view',
    'office.history.view',
    'office.document.refile',
    'office.draft.deleteany',
    'office.revision.withdrawany',
    'office.register.strike',
    'office.legacy.manage',
    'office.letterhead.manage',
  ]),
]);
export const BABU = who(2, 'Babu', [
  role(2, 'staff', 'Office staff', STAFF),
  role(3, 'confidential_reader', 'Confidential room', [...ENTER, 'office.confidential.open']),
]);
export const FARAH = who(8, 'Ms Farah', [
  role(6, 'admin', 'Admin', [
    ...ENTER,
    'office.business.view',
    'office.business.manage',
    'office.role.view',
    'office.role.give',
    'office.history.view',
    'office.ai.view',
    'office.ai.manage',
    'office.login.manage',
    'office.person.manage',
    'office.connection.manage',
    'office.letterhead.manage',
    'office.setting.manage',
  ]),
]);
export const IYER = who(7, 'Dr Iyer', [
  role(5, 'chairman', 'Chairman', [
    ...ENTER,
    'office.business.view',
    'office.matter.view',
    'office.limited.reach',
    'office.document.view',
    'office.confidential.open',
    'office.register.view',
    'office.search.use',
    'office.mail.connect',
    'office.mail.view',
    'office.mail.hide',
    'office.mail.chairman',
    'office.paper.share',
    'office.ai.view',
    'office.ai.connect',
  ]),
]);
const PEOPLE: Record<string, Me> = { anand: ANAND, babu: BABU, farah: FARAH, iyer: IYER };

export const LISTS: Lists = {
  modes: [
    { key: 'hand', label: 'By hand' },
    { key: 'post', label: 'By post' },
    { key: 'email', label: 'By email' },
  ],
  docTypes: [
    { key: 'letter', label: 'Letter' },
    { key: 'dpr', label: 'DPR' },
    { key: 'note', label: 'Note' },
  ],
  rooms: [
    { key: 'working', label: 'Working', says: 'A draft the office is still writing. Pencil.' },
    { key: 'records', label: 'Records', says: 'A paper kept as it came. Ink.' },
    { key: 'library', label: 'Library', says: 'Reference and research.' },
    { key: 'confidential', label: 'Confidential', says: 'Opens only for the people named.' },
  ],
  businessKinds: [
    { key: 'institution', label: 'Institution' },
    { key: 'company', label: 'Company' },
    { key: 'trust', label: 'Trust' },
    { key: 'office', label: 'Office' },
  ],
  matterKinds: [
    { key: 'standing', label: 'Standing: it never ends' },
    { key: 'project', label: 'Project: closed when the work is done' },
  ],
};

const business = (
  id: string,
  code: string,
  name: string,
  more: Partial<Business> = {},
): Business => ({
  id,
  code,
  name,
  kind: 'institution',
  limited: false,
  state: 'open',
  closedAt: null,
  closedReason: null,
  mayEnter: true,
  ...more,
});
export const SRU = business('biz-sru', 'SRU', 'Sunrise University');
export const SET = business('biz-set', 'SET', 'Sunrise Educational Trust', { kind: 'trust' });
export const FH = business('biz-fh', 'FH', 'Family Holdings', { kind: 'company', limited: true });

const matter = (id: string, title: string, kind: Matter['kind'] = 'project'): Matter => ({
  id,
  businessId: SRU.id,
  title,
  kind,
  state: 'open',
  closedAt: null,
  closedReason: null,
  mergedInto: null,
});
export const DPR_MATTER = matter('matter-dpr', 'Hostel Block DPR');
export const BANKING = matter('matter-banking', 'Banking', 'standing');

export const ARRIVAL: Arrival = {
  id: 'arrival-1',
  name: 'SRU hostel DPR final v3.docx',
  ext: 'docx',
  size: 20480,
  source: 'upload',
  arrivedAt: '2026-11-11T03:10:00.000Z',
  arrivedBy: { id: 'person-2', name: 'Babu' },
  private: false,
  state: 'waiting',
  suggested: { title: 'Hostel DPR', businessId: SRU.id },
  documentId: null,
};
export const FROM_WORD: Arrival = {
  ...ARRIVAL,
  id: 'arrival-2',
  name: 'Loan request letter to bank.docx',
  source: 'sync',
  arrivedBy: null,
  suggested: { title: 'Loan request letter to bank' },
};

export const PAPER: Paper = {
  id: 'paper-dpr',
  businessId: SRU.id,
  matterId: DPR_MATTER.id,
  room: 'working',
  title: 'Hostel Block DPR',
  ext: 'docx',
  fileName: 'Hostel Block DPR.docx',
  docType: 'dpr',
  docTypeLabel: 'DPR',
  status: 'draft',
  currentRevision: null,
  party: null,
  docDate: null,
  refNo: null,
  summary: null,
  origin: 'upload',
  checked: true,
  size: 20480,
  fingerprint: 'a'.repeat(64),
  updatedAt: '2026-11-11T03:15:00.000Z',
};
const VERSION = {
  n: 1,
  size: 20480,
  fingerprint: 'a'.repeat(64),
  savedAt: '2026-11-11T03:10:00.000Z',
  savedBy: { id: 'person-2', name: 'Babu' },
  note: 'As it arrived',
};
export const DRAFT_CARD: PaperCard = {
  ...PAPER,
  business: { id: SRU.id, code: 'SRU', name: SRU.name },
  matter: { id: DPR_MATTER.id, title: DPR_MATTER.title },
  changedSinceStamp: false,
  revisions: [],
  versions: [VERSION],
  holders: [],
  text: { state: 'read', chars: 1200, says: 'The words inside this file are searched.' },
};
const revision = (label: string, more: Partial<Revision>): Revision => ({
  id: `rev-${label}`,
  label,
  changeNote: `Change for ${label}`,
  onWhoseWord: null,
  stampedBy: { id: 'person-2', name: 'Babu' },
  stampedAt: '2026-11-11T03:18:00.000Z',
  fromVersion: 1,
  fileName: `SRU_Hostel-Block-DPR_Rev0${label}_2026-11-11.docx`,
  size: 20480,
  current: false,
  superseded: false,
  withdrawn: null,
  went: [],
  ...more,
});
export const LINE: RegisterLine = {
  id: 'line-1',
  number: 'IN/2026-27/0007',
  direction: 'inward',
  businessId: SRU.id,
  business: { code: 'SRU', name: SRU.name },
  entryDate: '2026-11-10',
  party: 'The Registrar',
  subject: 'Hostel fee circular',
  mode: 'post',
  modeLabel: 'By post',
  theirRef: null,
  takenBy: null,
  proof: null,
  dueDate: null,
  keptAt: 'Almirah 2',
  documentId: null,
  documentTitle: null,
  revision: null,
  confidential: false,
  enteredBy: { id: 'person-2', name: 'Babu' },
  enteredAt: '2026-11-11T03:20:00.000Z',
  struck: null,
};
/** Rev 1 went to the bank by hand: the outward line that the act wrote. */
export const WENT: RegisterLine = {
  ...LINE,
  id: 'line-2',
  number: 'OUT/2026-27/0002',
  direction: 'outward',
  entryDate: '2026-11-11',
  party: 'The bank, loans desk',
  subject: 'Hostel Block DPR',
  mode: 'hand',
  modeLabel: 'By hand',
  takenBy: 'Babu',
  keptAt: null,
  documentId: PAPER.id,
  revision: '1',
  enteredBy: { id: 'person-5', name: 'Suresh' },
};
export const HIT: SearchHit = {
  id: PAPER.id,
  title: 'Hostel Block DPR',
  ext: 'docx',
  docTypeLabel: 'DPR',
  room: 'working',
  status: 'final',
  currentRevision: '2',
  party: 'State Bank',
  refNo: null,
  business: { id: SRU.id, code: 'SRU', name: SRU.name },
  matter: { id: DPR_MATTER.id, title: DPR_MATTER.title },
  snippet: 'The ⟦moratorium⟧ we seek is eighteen months <b>not bold</b>',
  updatedAt: '2026-11-11T03:20:00.000Z',
};
export const FOUND: SearchResults = {
  q: 'moratorium',
  page: 1,
  pageSize: 20,
  total: 2,
  rows: [
    HIT,
    {
      ...HIT,
      id: 'paper-2',
      title: 'Moratorium note',
      status: 'draft',
      currentRevision: null,
      snippet: null,
    },
  ],
  register: { total: 7, rows: [WENT] },
};
export const NOTHING_FOUND: SearchResults = {
  q: 'zebra',
  page: 1,
  pageSize: 20,
  total: 0,
  rows: [],
  register: { total: 0, rows: [] },
};
export const PRINT: PrintRecord = {
  id: 'print-1',
  revisionId: 'rev-1',
  documentId: PAPER.id,
  code: 'AbCdEfGh12345678',
  pageCount: 2,
  refNo: 'OUT/2026-27/0147',
  fileName: 'Hostel Block DPR.pdf',
  size: 4096,
  fingerprint: 'b'.repeat(64),
  printedBy: { id: 'person-2', name: 'Babu' },
  printedAt: '2026-11-11T03:18:30.000Z',
};
export const SCAN: PrintScanRecord = {
  id: 'scan-1',
  printId: PRINT.id,
  revisionId: 'rev-1',
  documentId: PAPER.id,
  handChanges: true,
  note: 'Chairman signed with date note',
  fileName: 'SRU_Hostel-Block-DPR_Rev01_Signed_2026-11-11_a1b2c3d4.pdf',
  size: 8192,
  fingerprint: 'c'.repeat(64),
  scannedBy: { id: 'person-2', name: 'Babu' },
  scannedAt: '2026-11-11T03:19:30.000Z',
};
export const SCAN_ARRIVAL: Arrival = {
  ...ARRIVAL,
  id: 'arrival-scan',
  name: 'signed-hostel-dpr.pdf',
  ext: 'pdf',
  suggested: { printCode: PRINT.code },
};
export const PRINT_LOOKUP: PrintLookup = {
  print: PRINT,
  document: { ...PAPER, status: 'final', currentRevision: '2' },
  business: { id: SRU.id, code: 'SRU', name: SRU.name },
  matter: { id: DPR_MATTER.id, title: DPR_MATTER.title },
  revision: {
    id: 'rev-1',
    label: '1',
    changeNote: 'First final, for the board',
    onWhoseWord: null,
    stampedBy: { id: 'person-2', name: 'Babu' },
    stampedAt: '2026-11-11T03:18:00.000Z',
    fromVersion: 1,
    fileName: 'SRU_Hostel-Block-DPR_Rev01_2026-11-11.docx',
    size: 20480,
    current: false,
    superseded: true,
    withdrawn: null,
    went: [],
  },
  currentRevision: {
    id: 'rev-2',
    label: '2',
    changeNote: 'Two floors added',
    onWhoseWord: 'Chairman sir',
    stampedBy: { id: 'person-2', name: 'Babu' },
    stampedAt: '2026-11-11T03:19:00.000Z',
    fromVersion: 2,
    fileName: 'SRU_Hostel-Block-DPR_Rev02_2026-11-11.docx',
    size: 20480,
    current: true,
    superseded: false,
    withdrawn: null,
    went: [],
  },
  newerFinalExists: true,
  scans: [SCAN],
};
/** A paper that went final three times: Rev 2 is current, Rev 1.1 was withdrawn, Rev 1 is superseded. */
export const FINAL_CARD: PaperCard = {
  ...DRAFT_CARD,
  status: 'final',
  currentRevision: '2',
  changedSinceStamp: true,
  revisions: [
    revision('2', { current: true, changeNote: 'Two floors added', onWhoseWord: 'Chairman sir' }),
    revision('1.1', {
      withdrawn: { at: '2026-11-11T03:19:00.000Z', reason: 'Wrong annexure attached' },
      stampedBy: { id: 'person-5', name: 'Suresh' },
    }),
    revision('1', { superseded: true, changeNote: 'First final, for the board', went: [WENT] }),
  ],
  holders: [
    {
      receiver: 'The bank, loans desk',
      holds: '1',
      since: '2026-11-11',
      number: 'OUT/2026-27/0002',
      behind: true,
    },
  ],
  versions: [
    { ...VERSION, n: 2, savedBy: null, note: null, savedAt: '2026-11-11T03:17:00.000Z' },
    VERSION,
  ],
};

/**
 * The usual answers: a small office with three Businesses, two Matters, two files in the Inbox and one
 * draft. A test that needs something else answers that call itself, and leaves the rest to this.
 */
export function usual(call: Call): Answer {
  const { method, url } = call;
  const person = PEOPLE[(call.pass ?? '').replace(/^pass-of-/, '')];
  if (method === 'GET' && url === '/dev/people') {
    return {
      status: 200,
      data: {
        people: [
          {
            key: 'anand',
            name: 'Anand',
            campus: 'Head Office',
            organisation: 'First organisation',
          },
          { key: 'babu', name: 'Babu', campus: 'Head Office', organisation: 'First organisation' },
          {
            key: 'ravi',
            name: 'Ravi',
            campus: 'North Office',
            organisation: 'Second organisation',
          },
        ],
      },
    };
  }
  // Batch 19: the office's reasons, voice, and the last look.
  if (method === 'GET' && url === '/share-reasons')
    return {
      status: 200,
      data: { reasons: ['To the bank', 'For signature', 'For our records', 'Other'] },
    };
  if (method === 'GET' && url === '/voice/settings')
    return {
      status: 200,
      data: {
        on: true,
        provider: 'gemini',
        why: null,
        mostMinutes: 5,
        languages: [
          { code: 'auto', name: 'Any (found by itself)' },
          { code: 'te', name: 'Telugu' },
          { code: 'hi', name: 'Hindi' },
          { code: 'en', name: 'English' },
        ],
      },
    };
  if (method === 'GET' && /^\/(documents|matters)\/[^/]+\/voice-notes$/.test(url))
    return { status: 200, data: { page: 1, pageSize: 50, total: 0, rows: [] } };
  if (method === 'POST' && url === '/me/sign-out')
    return { status: 200, data: { signedOut: true } };
  if (method === 'POST' && /^\/documents\/[^/]+\/seen$/.test(url))
    return { status: 200, data: { version: 1 } };
  if (method === 'POST' && url === '/dev/pass') {
    return { status: 200, data: { pass: `pass-of-${(call.body as { person: string }).person}` } };
  }
  if (person === undefined) {
    return call.pass === 'pass-of-anil'
      ? no(
          403,
          'NOT_ALLOWED',
          'You are not allowed to do this. If you think you should be, ask the person who gives the roles.',
        )
      : no(401, 'NOT_SIGNED_IN', 'Please sign in again.');
  }
  const keeper = person.roles.some((each) => each.permissions.includes('office.business.manage'));
  const reader = person.roles.some((each) => each.permissions.includes('office.document.view'));

  if (method === 'GET') {
    if (url === '/me') return { status: 200, data: person };
    if (url === '/lists') return { status: 200, data: LISTS };
    if (url === '/search') {
      if (!person.roles.some((each) => each.permissions.includes('office.search.use'))) {
        return no(403, 'NOT_ALLOWED', 'You are not allowed to do this.');
      }
      return { status: 200, data: call.params?.q === 'zebra' ? NOTHING_FOUND : FOUND };
    }
    if (url === '/register') {
      if (!person.roles.some((each) => each.permissions.includes('office.register.view'))) {
        return no(403, 'NOT_ALLOWED', 'You are not allowed to do this.');
      }
      const rows = call.params?.direction === 'outward' ? [WENT] : [LINE];
      return { status: 200, data: { page: 1, pageSize: 25, total: rows.length, rows } };
    }
    if (url === '/businesses') {
      // A keeper of the list sees the limited one by name; whoever is not named for it does not see it.
      const rows = keeper ? [{ ...FH, mayEnter: false }, SET, SRU] : [SET, SRU];
      return { status: 200, data: page(call.params?.state === 'closed' ? [] : rows) };
    }
    if (url === `/businesses/${SRU.id}/matters`) {
      return {
        status: 200,
        data: {
          ...page([BANKING, DPR_MATTER]),
          business: { id: SRU.id, code: 'SRU', name: SRU.name, state: 'open' },
        },
      };
    }
    if (url === `/matters/${DPR_MATTER.id}`) {
      return {
        status: 200,
        data: {
          ...DPR_MATTER,
          business: { id: SRU.id, code: 'SRU', name: SRU.name, state: 'open' },
        },
      };
    }
    if (url === `/matters/${DPR_MATTER.id}/documents`) return { status: 200, data: page([PAPER]) };
    if (url === '/inbox') return { status: 200, data: page([FROM_WORD, ARRIVAL]) };
    if (url === '/prints/lookup') {
      return reader
        ? { status: 200, data: PRINT_LOOKUP }
        : no(403, 'NOT_ALLOWED', 'You are not allowed to do this.');
    }
    if (url === `/documents/${PAPER.id}`) {
      return reader
        ? { status: 200, data: DRAFT_CARD }
        : no(403, 'NOT_ALLOWED', 'You are not allowed to do this.');
    }
    if (url === '/roles') {
      return {
        status: 200,
        data: {
          ...page([
            {
              assignmentId: 'a-1',
              userId: 'person-2',
              name: 'Babu',
              role: 'staff',
              label: 'Office staff',
              business: null,
              startsAt: null,
              endsAt: null,
              live: true,
            },
          ]),
          roles: [
            { role: 'staff', label: 'Office staff' },
            { role: 'records_owner', label: 'Records owner' },
          ],
        },
      };
    }
    if (url === '/people') return { status: 200, data: page([{ id: 'person-4', name: 'Anil' }]) };
    if (url === '/history')
      return { status: 200, data: { page: 1, pageSize: 25, total: 0, rows: [] } };
    if (url === '/mailboxes')
      return { status: 200, data: { page: 1, pageSize: 100, total: 0, rows: [] } };
    if (url === '/mail')
      return { status: 200, data: { page: 1, pageSize: 100, total: 0, rows: [] } };
    if (url === '/mail/notices')
      return { status: 200, data: { page: 1, pageSize: 100, total: 0, rows: [] } };
    if (url === '/sync/status')
      return {
        status: 200,
        data: {
          rooms: [
            { room: 'inbox', checkedAt: TIME.now, hasCursor: true },
            { room: 'working', checkedAt: TIME.now, hasCursor: true },
          ],
        },
      };
    if (url === '/mail-accounts')
      return { status: 200, data: { primary: { connected: true, tenantId: 't-1' }, rows: [] } };
    if (url === '/mail-accounts/choices') return { status: 200, data: { primary: true, rows: [] } };
    if (url === '/ai/apps') return { status: 200, data: { apps: [], connections: [] } };
    if (url === '/ai/calls')
      return { status: 200, data: { page: 1, pageSize: 100, total: 0, rows: [] } };
  }
  return no(404, 'NOT_FOUND', 'There is nothing at this address.');
}

/** Gives why the paper is going out, as every download, print, mail and share now asks (Batch 19). */
export async function giveReason(
  screen: typeof import('@testing-library/react').screen,
  fireEvent: typeof import('@testing-library/react').fireEvent,
) {
  // Since 6 December the paper is read first; Send out turns to the paper as it goes out.
  const { within } = await import('@testing-library/react');
  if (screen.queryByRole('region', { name: 'Send it out' }) === null) {
    fireEvent.click(await screen.findByRole('button', { name: 'Send out' }));
  }
  const where = await screen.findByRole('region', { name: 'Send it out' });
  await within(where).findByRole('option', { name: 'To the bank' });
  fireEvent.change(within(where).getByLabelText('Reason'), { target: { value: 'To the bank' } });
  fireEvent.change(within(where).getByLabelText('A short note: to whom, or for what'), {
    target: { value: 'SBI Guntur, loan file' },
  });
  return where;
}

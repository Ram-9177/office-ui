import axios, { isAxiosError, type AxiosResponse } from 'axios';
import { apiBase } from './env';
import { session } from './session';

/** What the API sends when the answer is no: a sentence a person can read, and a short code. */
export interface ApiNo {
  error: string;
  code: string;
}

/** Called when the API says a role is no longer what the screen thinks: the roles are read again. */
let onRolesChanged: () => void = () => {};
export const whenRolesChange = (listener: () => void) => {
  onRolesChanged = listener;
};

/**
 * The one way the web app calls the API.
 * It adds the pass to every call, and the role the person is working in. A 401 means the pass is
 * missing, wrong or over: the person is signed out here, and the app sends them to sign in again.
 */
export const api = axios.create({
  baseURL: apiBase(import.meta.env, __OFFICE_DEV_SERVER__),
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const { pass, roleId } = session.get();
  if (pass !== null) config.headers.set('Authorization', `Bearer ${pass}`);
  if (roleId !== null) config.headers.set('X-Office-Role', roleId);
  return config;
});

api.interceptors.response.use(undefined, (error: unknown) => {
  if (isAxiosError(error)) {
    const code = (error.response?.data as Partial<ApiNo> | undefined)?.code;
    if (error.response?.status === 401) session.signOut();
    if (code === 'ROLE_ENDED' || code === 'ROLE_NOT_YOURS' || code === 'WRONG_ROLE') {
      onRolesChanged();
    }
  }
  return Promise.reject(error instanceof Error ? error : new Error(String(error)));
});

/** The sentence to show for a failed call: the API's own words when it gave any. */
export function sentenceOf(error: unknown): string | undefined {
  if (!isAxiosError(error)) return undefined;
  return (error.response?.data as Partial<ApiNo> | undefined)?.error;
}
export const codeOf = (error: unknown): string | undefined =>
  isAxiosError(error) ? (error.response?.data as Partial<ApiNo> | undefined)?.code : undefined;

/** Did the call fail because the API could not be reached at all? */
export function noSignal(error: unknown): boolean {
  return isAxiosError(error) && error.response === undefined;
}

/** A page of a list, as the API pages every list. */
export interface Page<T> {
  page: number;
  pageSize: number;
  total: number;
  rows: T[];
}

export interface MyRole {
  assignmentId: string;
  role: string;
  label: string;
  campusId: string;
  campusName: string | null;
  businessId: string | null;
  business: { code: string; name: string } | null;
  permissions: string[];
}
export interface Me {
  person: { id: string; name: string | null };
  /** The office's own time. `stands` is true only on the test bench, while its clock is set to a moment. */
  time: { now: string; stands: boolean };
  roles: MyRole[];
}
export interface DevPerson {
  key: string;
  name: string;
  campus: string;
  organisation: string;
}

export const fetchMe = async (): Promise<Me> => (await api.get<Me>('/me')).data;
export const fetchDevPeople = async (): Promise<DevPerson[]> =>
  (await api.get<{ people: DevPerson[] }>('/dev/people')).data.people;
export const fetchDevPass = async (person: string): Promise<string> =>
  (await api.post<{ pass: string }>('/dev/pass', { person })).data.pass;

// The pick lists every screen shares.
export interface Pick {
  key: string;
  label: string;
}
export interface Lists {
  docTypes: Pick[];
  rooms: (Pick & { says: string })[];
  businessKinds: Pick[];
  matterKinds: Pick[];
  modes: Pick[];
}
export const fetchLists = async (): Promise<Lists> => (await api.get<Lists>('/lists')).data;

// Batch 1: Businesses and Matters.
export interface Business {
  id: string;
  code: string;
  name: string;
  kind: string;
  limited: boolean;
  state: 'open' | 'closed';
  closedAt: string | null;
  closedReason: string | null;
  /** May the person open what is filed under it? A keeper of the list sees a limited one by name only. */
  mayEnter: boolean;
}
export interface Matter {
  id: string;
  businessId: string;
  title: string;
  kind: 'standing' | 'project';
  state: 'open' | 'closed' | 'merged';
  closedAt: string | null;
  closedReason: string | null;
  mergedInto: string | null;
}
export type BusinessRef = Pick_<Business, 'id' | 'code' | 'name' | 'state'>;
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

const ALL = { pageSize: 100 };
export const fetchBusinesses = async (state: 'open' | 'closed' | 'all' = 'open') =>
  (await api.get<Page<Business>>('/businesses', { params: { ...ALL, state } })).data;
export const createBusiness = async (body: {
  code: string;
  name: string;
  kind: string;
  limited: boolean;
}) => (await api.post<Business>('/businesses', body)).data;
export const changeBusiness = async (
  id: string,
  body: { name?: string; kind?: string; limited?: boolean },
) => (await api.patch<Business>(`/businesses/${id}`, body)).data;
export const closeBusiness = async (id: string, reason: string) =>
  (await api.post<Business>(`/businesses/${id}/close`, { reason })).data;
export const reopenBusiness = async (id: string) =>
  (await api.post<Business>(`/businesses/${id}/reopen`)).data;

export const fetchMatters = async (businessId: string, state: 'open' | 'closed' | 'all' = 'open') =>
  (
    await api.get<Page<Matter> & { business: BusinessRef }>(`/businesses/${businessId}/matters`, {
      params: { ...ALL, state },
    })
  ).data;
export const fetchMatter = async (id: string) =>
  (await api.get<Matter & { business: BusinessRef }>(`/matters/${id}`)).data;
export const createMatter = async (businessId: string, body: { title: string; kind: string }) =>
  (await api.post<Matter>(`/businesses/${businessId}/matters`, body)).data;
export const changeMatter = async (id: string, body: { title?: string; kind?: string }) =>
  (await api.patch<Matter>(`/matters/${id}`, body)).data;
export const closeMatter = async (id: string, reason: string) =>
  (await api.post<Matter>(`/matters/${id}/close`, { reason })).data;
export const reopenMatter = async (id: string) =>
  (await api.post<Matter>(`/matters/${id}/reopen`)).data;
export const mergeMatter = async (id: string, intoId: string) =>
  (await api.post<Matter>(`/matters/${id}/merge`, { intoId })).data;

// Batch 1: who holds which role, and the record of every act.
export interface RoleRow {
  assignmentId: string;
  userId: string;
  name: string | null;
  role: string;
  label: string;
  business: { id: string; code: string; name: string } | null;
  startsAt: string | null;
  endsAt: string | null;
  live: boolean;
}
export interface Person {
  id: string;
  name: string;
}
export const fetchRoles = async (show: 'live' | 'all' = 'live') =>
  (
    await api.get<Page<RoleRow> & { roles: { role: string; label: string }[] }>('/roles', {
      params: { ...ALL, show },
    })
  ).data;
export const fetchPeople = async (q: string) =>
  (await api.get<Page<Person>>('/people', { params: { ...ALL, ...(q === '' ? {} : { q }) } })).data;
export const giveRole = async (body: { userId: string; role: string; businessId: string | null }) =>
  (await api.post<RoleRow>('/roles', body)).data;
export const endRole = async (assignmentId: string) =>
  (await api.post<{ assignmentId: string }>(`/roles/${assignmentId}/end`)).data;

export interface HistoryRow {
  id: string;
  at: string;
  actor: { id: string; name: string | null };
  role: string;
  act: string;
  recordType: string;
  recordId: string;
  business: { id: string; code: string } | null;
  change: Record<string, unknown>;
}
export const fetchHistory = async (page: number, recordId?: string) =>
  (
    await api.get<Page<HistoryRow>>('/history', {
      params: { page, pageSize: 25, ...(recordId === undefined ? {} : { recordId }) },
    })
  ).data;

// Batch 2: the Inbox and the papers.
export interface Arrival {
  id: string;
  name: string;
  ext: string;
  size: number;
  source: 'upload' | 'sync' | 'scan' | 'mail' | 'ai';
  arrivedAt: string;
  arrivedBy: { id: string; name: string | null } | null;
  private: boolean;
  state: 'waiting' | 'filed' | 'removed';
  suggested: {
    title?: string;
    businessId?: string;
    docDate?: string;
    sameAs?: string;
    printCode?: string;
  };
  documentId: string | null;
}
export interface Paper {
  id: string;
  businessId: string;
  matterId: string;
  room: 'working' | 'records' | 'library' | 'confidential' | 'legacy';
  title: string;
  ext: string;
  fileName: string;
  docType: string;
  docTypeLabel: string;
  status: 'draft' | 'final' | 'record' | 'reference' | 'legacy';
  currentRevision: string | null;
  party: string | null;
  docDate: string | null;
  refNo: string | null;
  summary: string | null;
  origin: string;
  checked: boolean;
  size: number;
  fingerprint: string;
  updatedAt: string;
}
export interface Version {
  n: number;
  size: number;
  fingerprint: string;
  savedAt: string;
  savedBy: { id: string; name: string | null } | null;
  note: string | null;
  /** Batch 17: how it came, the role it was saved as, the Microsoft account Word used. */
  how?: string | null;
  role?: string | null;
  wordAccount?: string | null;
  /** Batch 17: what this version says, in a line or two; empty until summarised. */
  summary?: string | null;
}
export interface PrintRecord {
  id: string;
  revisionId: string;
  documentId: string;
  code: string;
  pageCount: number;
  refNo: string | null;
  fileName: string;
  size: number;
  fingerprint: string;
  printedBy: { id: string; name: string | null };
  printedAt: string;
}
export interface PrintScanRecord {
  id: string;
  printId: string;
  revisionId: string;
  documentId: string;
  handChanges: boolean;
  note: string | null;
  fileName: string;
  size: number;
  fingerprint: string;
  scannedBy: { id: string; name: string | null };
  scannedAt: string;
}
export interface Revision {
  id: string;
  label: string;
  changeNote: string;
  onWhoseWord: string | null;
  stampedBy: { id: string; name: string | null };
  stampedAt: string;
  fromVersion: number | null;
  fileName: string;
  size: number;
  current: boolean;
  superseded: boolean;
  withdrawn: { at: string; reason: string } | null;
  /** Where this stamped copy went, oldest first. */
  went: RegisterLine[];
  prints?: PrintRecord[];
  scans?: PrintScanRecord[];
}
export interface PaperCard extends Paper {
  business: { id: string; code: string; name: string };
  matter: { id: string; title: string | null };
  changedSinceStamp: boolean;
  revisions: Revision[];
  versions: Version[];
  /** Who holds which final. `behind` marks a receiver who still holds an old one. */
  holders: Holder[];
  /** Whether the words inside the file are searched, in words a person reads. */
  text: { state: string; chars: number; says: string };
}
export interface Holder {
  receiver: string;
  holds: string;
  since: string;
  number: string;
  behind: boolean;
}
/** One line of the inward or the outward register. */
export interface RegisterLine {
  id: string;
  number: string;
  direction: 'inward' | 'outward';
  businessId: string;
  business: { code: string; name: string } | null;
  entryDate: string;
  party: string;
  subject: string;
  mode: string;
  modeLabel: string;
  theirRef: string | null;
  takenBy: string | null;
  proof: string | null;
  dueDate: string | null;
  keptAt: string | null;
  documentId: string | null;
  documentTitle: string | null;
  revision: string | null;
  confidential: boolean;
  enteredBy: { id: string; name: string | null };
  enteredAt: string;
  struck: { at: string; reason: string } | null;
}
export interface FilingForm {
  matterId: string;
  room: string;
  title: string;
  docType: string;
  party?: string | null;
  docDate?: string | null;
  refNo?: string | null;
  summary?: string | null;
}

/** A file is sent as its bytes, and may take a while: it gets more time than an ordinary call. */
const FILE = { headers: { 'Content-Type': 'application/octet-stream' }, timeout: 120_000 };

export const fetchInbox = async (state: 'waiting' | 'filed' | 'removed' = 'waiting') =>
  (await api.get<Page<Arrival>>('/inbox', { params: { ...ALL, state } })).data;
export const dropFile = async (file: File, keepPrivate: boolean) =>
  (
    await api.post<Arrival>('/inbox/files', file, {
      ...FILE,
      params: { name: file.name, private: keepPrivate ? 'true' : 'false' },
    })
  ).data;
export interface Looked {
  arrived: number;
  changed: number;
  left: number;
  versions: number;
  strays: number;
  missing: number;
  /** How many papers had their words read again for search. */
  read: number;
}
export const lookInVault = async () => (await api.post<Looked>('/inbox/look')).data;
export const fileArrival = async (id: string, form: FilingForm) =>
  (await api.post<Paper>(`/inbox/${id}/file`, form)).data;
export const removeArrival = async (id: string, reason: string) =>
  (await api.post<{ id: string }>(`/inbox/${id}/remove`, { reason })).data;

export const fetchPapers = async (matterId: string) =>
  (await api.get<Page<Paper>>(`/matters/${matterId}/documents`, { params: ALL })).data;
export const fetchCard = async (id: string) => (await api.get<PaperCard>(`/documents/${id}`)).data;

// Batch 3: versions, the stamp, withdrawing, clean copies.
export const saveVersion = async (id: string, file: File, note: string) =>
  (
    await api.post<Paper>(`/documents/${id}/versions`, file, {
      ...FILE,
      params: { name: file.name, ...(note === '' ? {} : { note }) },
    })
  ).data;
export const changeTags = async (
  id: string,
  tags: Partial<Omit<FilingForm, 'matterId' | 'room'>>,
) => (await api.patch<Paper>(`/documents/${id}`, tags)).data;
export const removeDraft = async (id: string, reason: string) =>
  (await api.post<{ id: string }>(`/documents/${id}/remove`, { reason })).data;
export const pressStamp = async (
  id: string,
  body: { size: 'revision' | 'correction'; changeNote: string; onWhoseWord: string | null },
) => (await api.post<Paper>(`/documents/${id}/stamp`, body)).data;
export const withdrawRevision = async (id: string, reason: string) =>
  (await api.post<Paper>(`/revisions/${id}/withdraw`, { reason })).data;
export const refilePaper = async (id: string, body: { matterId: string; room?: string }) =>
  (await api.post<Paper>(`/documents/${id}/refile`, body)).data;

// Batch 6: the office's own sign-in.
export interface SignedIn {
  pass: string;
  expiresAt: string;
}
export const signInWith = async (body: { login: string; password: string }) =>
  (await api.post<SignedIn>('/signin', body)).data;
export const signInFirst = async (body: { login: string; password: string; newPassword: string }) =>
  (await api.post<SignedIn>('/signin/first', body)).data;
export interface LoginState {
  id: string;
  person: { id: string; name: string | null };
  login: string;
  mustChange: boolean;
  locked: boolean;
  lockedUntil: string | null;
  off: boolean;
  passwordSetAt: string;
  lastSignInAt: string | null;
}
export const fetchMyLogin = async () =>
  (await api.get<LoginState | { login: null }>('/me/login')).data;
export const changeMyPassword = async (current: string, next: string) =>
  (await api.post<{ changed: true }>('/me/password', { current, next })).data;
export const fetchLogins = async () =>
  (await api.get<Page<LoginState>>('/logins', { params: ALL })).data;
/** A login given or reset: mailed (no password shown), or the password to hand over, with why it did not go. */
export type GivenLogin = LoginState & {
  mailedTo?: string | null;
  mailProblem?: string;
  temporaryPassword?: string;
};
export const giveLogin = async (userId: string, login: string, mail: boolean) =>
  (await api.post<GivenLogin>('/logins', { userId, login, mail })).data;
export const resetLogin = async (id: string, mail: boolean) =>
  (await api.post<GivenLogin>(`/logins/${id}/reset`, { mail })).data;
// 8 Dec: "Forgot your password?" and the mailed link to choose a new one.
export const askForReset = async (login: string) =>
  (await api.post<{ said: string }>('/signin/forgot', { login })).data;
export const resetWithLink = async (token: string, newPassword: string) =>
  (await api.post<{ said: string }>('/signin/reset', { token, newPassword })).data;
export const switchLogin = async (id: string, on: boolean) =>
  (await api.post<LoginState>(`/logins/${id}/switch`, { on })).data;

// Batch 5: search.
export interface SearchHit {
  id: string;
  title: string;
  ext: string;
  docTypeLabel: string;
  room: string;
  status: Paper['status'];
  currentRevision: string | null;
  party: string | null;
  refNo: string | null;
  business: { id: string; code: string; name: string };
  matter: { id: string; title: string };
  /** Where the words were found inside the file. The matching words stand between ⟦ and ⟧. */
  snippet: string | null;
  /**
   * False while the server has not read the file's words yet (Batch 37): found by its name, its tags or
   * Microsoft's own search while old files come in.
   */
  wordsRead?: boolean;
  updatedAt: string;
  /** What the paper says, in a few sentences (Batch 17). */
  summary?: string | null;
  /** Every version whose words matched, newest first (Batch 17). */
  versions?: {
    n: number;
    savedAt: string;
    by: string | null;
    role: string | null;
    summary: string | null;
    snippet: string | null;
  }[];
}
export interface SearchResults extends Page<SearchHit> {
  q: string;
  register: { total: number; rows: RegisterLine[] };
  mail?: { total: number; page?: number; pageSize?: number; rows: MailMessageRecord[] };
}
export const fetchSearch = async (
  q: string,
  page: number,
  options: { exact?: boolean; mailPage?: number } = {},
) =>
  (
    await api.get<SearchResults>('/search', {
      params: {
        q,
        page,
        pageSize: 20,
        ...(options.exact === true ? { exact: 'true' } : {}),
        ...(options.mailPage === undefined || options.mailPage <= 1
          ? {}
          : { mailPage: options.mailPage }),
      },
    })
  ).data;

// Batch 17: each paper's own history, the preview with tags, the morning page.
export interface FileHistoryLine {
  at: string;
  who: { id: string; name: string } | null;
  role: { key: string; label: string } | null;
  what: string;
  wordAccount: string | null;
  note: string | null;
}
export const fetchFileHistory = async (id: string, page = 1) =>
  (
    await api.get<Page<FileHistoryLine>>(`/documents/${id}/history`, {
      params: { page, pageSize: 50 },
    })
  ).data;

export interface Tag {
  name: string | null;
  role: string | null;
  roleLabel: string | null;
  at: string;
  how: string | null;
  wordAccount: string | null;
  version: number;
}
export interface PreviewParagraph {
  index: number | null;
  text: string;
  status: 'same' | 'added' | 'changed' | 'removed';
  runs: { text: string; change: 'same' | 'added' | 'removed' }[];
  by: Tag;
}
export interface Preview {
  kind: 'tagged' | 'exact_only' | 'none';
  sinceVersion: number | null;
  versions: number;
  /** The newest version as it goes out: suggestions nobody accepted left out. */
  outside?: string[];
  /** Suggestions still open in the newest version; they do not go out until accepted. */
  openChanges?: number;
  /** What each version says, newest first, where summarised. */
  summaries?: { version: number; summary: string; tag: Tag }[];
  paragraphs: PreviewParagraph[];
  /** Batch 19: the version this person last read here, and when. */
  lastSeen?: { version: number; at: string } | null;
}
/** The paper's words; `since` marks only what changed after that version (Batch 19). */
export const fetchPreview = async (id: string, since?: number) =>
  (
    await api.get<Preview>(`/documents/${id}/preview`, {
      params: since === undefined ? {} : { since },
    })
  ).data;
/** Says this person has now read the paper up to this version. */
export const markSeen = async (id: string, version: number) =>
  (await api.post<{ version: number }>(`/documents/${id}/seen`, { version })).data;

/** The paper as it prints, as a PDF the screen shows: an address of bytes held in this tab only. */
export async function fetchExactLook(id: string): Promise<string> {
  const response = await api.get<Blob>(`/documents/${id}/pdf`, { responseType: 'blob' });
  return URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
}

export const changeParagraph = async (
  id: string,
  body: {
    op: 'replace' | 'add' | 'remove';
    index: number;
    expected: string;
    text?: string;
    viaAi?: boolean;
  },
) => (await api.post<{ version: number }>(`/documents/${id}/paragraphs`, body)).data;

export const askAiToRewrite = async (id: string, passage: string, ask: string) =>
  (await api.post<{ suggestion: string }>(`/documents/${id}/ai-rewrite`, { passage, ask })).data;

export interface Today {
  at: string;
  /** How many in all (6 Dec): the lists hold the newest few. Absent from an older server. */
  totals?: {
    cameIn: number;
    changed: number;
    wentOut: number;
    fallsDue: number;
    fallsDueThisWeek: number;
  };
  /** Papers the person opened to work on and left without a closing note. */
  leftOpen?: { id: string; title: string; openedAt: string }[];
  fallsDue: {
    id: string;
    number: string;
    party: string;
    subject: string;
    due: string;
    direction: string;
    daysLeft: number;
  }[];
  cameIn: {
    id: string;
    title: string;
    party: string | null;
    at: string;
    by: string | null;
    business: string;
  }[];
  changed: {
    id: string;
    title: string;
    final: string | null;
    at: string;
    by: string | null;
    role: string | null;
    how: string | null;
  }[];
  wentOut: {
    id: string;
    number: string;
    party: string;
    subject: string;
    at: string;
    by: string | null;
  }[];
}
export const fetchToday = async () => (await api.get<Today>('/today')).data;

// Batch 9: mail integration.
export interface MailboxRecord {
  id: string;
  address: string;
  provider: 'standin' | 'microsoft' | 'gmail' | 'imap';
  visibility: 'office' | 'chairman' | 'owner';
  startDate: string;
  active: boolean;
  owner: { id: string; name: string | null };
  lastSyncedAt: string | null;
  /** Batch 18: the Microsoft account it lives in (null = the primary one), its Business, its last error. */
  accountId?: string | null;
  businessId?: string | null;
  lastError?: string | null;
}
export interface MailAttachmentRecord {
  name: string;
  ext: string;
  size: number;
  fingerprint: string;
}
export interface MailMessageRecord {
  id: string;
  internetMessageId: string;
  subject: string;
  sender: string;
  recipients: string;
  folder: string;
  sentAt: string;
  bodyPreview: string;
  bodyText: string;
  attachments: MailAttachmentRecord[];
  mailboxCount: number;
  visibility: 'office' | 'chairman' | 'owner';
  hidden: boolean;
  filedDocumentId: string | null;
}
export interface MailNoticeRecord {
  id: string;
  mailId: string;
  documentId: string;
  kind: 'draft_sent_outside';
  details: string;
  createdAt: string;
}
export const fetchMailboxes = async () =>
  (await api.get<Page<MailboxRecord>>('/mailboxes', { params: ALL })).data;
export const connectMailbox = async (body: {
  address: string;
  provider: MailboxRecord['provider'];
  visibility: MailboxRecord['visibility'];
  accountId?: string | null;
  businessId?: string | null;
  startDate: string;
}) => (await api.post<MailboxRecord>('/mailboxes', body)).data;
export const disconnectMailbox = async (id: string) =>
  (await api.post<MailboxRecord>(`/mailboxes/${id}/disconnect`, {})).data;
export const syncMailbox = async (
  id: string,
  messages: {
    internetMessageId: string;
    subject: string;
    sender: string;
    recipients: string;
    folder: string;
    sentAt: string;
    bodyText: string;
  }[] = [],
) =>
  (
    await api.post<{
      mailboxId: string;
      imported: number;
      deduplicated: number;
      outwardAdded: number;
      draftNotices: number;
    }>(`/mailboxes/${id}/sync`, { messages })
  ).data;
export const fetchMail = async (q = '') =>
  (await api.get<Page<MailMessageRecord>>('/mail', { params: q === '' ? ALL : { ...ALL, q } }))
    .data;
export const fetchMailNotices = async () =>
  (await api.get<Page<MailNoticeRecord>>('/mail/notices', { params: ALL })).data;
export const hideMail = async (id: string) =>
  (await api.post<{ id: string; hidden: boolean }>(`/mail/${id}/hide`, {})).data;
export const fileMail = async (id: string, body: FilingForm) =>
  (await api.post<Paper>(`/mail/${id}/file`, body)).data;

// Batch 10: Microsoft Graph vault sync tick & status.
export interface RoomSyncState {
  room: string;
  checkedAt: string;
  hasCursor: boolean;
}
export interface SyncStatus {
  rooms: RoomSyncState[];
}
export interface SyncTickResult extends Looked {
  checkedAt: string;
}
export const fetchSyncStatus = async () => (await api.get<SyncStatus>('/sync/status')).data;
export const runSyncTick = async () => (await api.post<SyncTickResult>('/sync/tick', {})).data;

// Batch 11: MCP AI connections & research verification.
export interface AiAppRecord {
  id: string;
  clientKey: string;
  name: string;
  enabled: boolean;
  createdAt: string;
}
export interface AiConnectionRecord {
  id: string;
  appId: string;
  user: { id: string; name: string | null };
  active: boolean;
  revokedAt: string | null;
}
export interface AiCallRecord {
  id: string;
  user: { id: string; name: string | null };
  appId: string | null;
  toolName: string;
  summary: string;
  allowed: boolean;
  createdAt: string;
}
export const fetchAiApps = async () =>
  (await api.get<{ apps: AiAppRecord[]; connections: AiConnectionRecord[] }>('/ai/apps')).data;
export const fetchAiCalls = async () =>
  (await api.get<Page<AiCallRecord>>('/ai/calls', { params: ALL })).data;
export const saveAiApp = async (body: { clientKey: string; name: string; enabled: boolean }) =>
  (await api.post<AiAppRecord>('/ai/apps', body)).data;
export const setMyAiConnection = async (appId: string, active: boolean) =>
  (
    await api.post<{ id: string; appId: string; active: boolean }>('/ai/connections', {
      appId,
      active,
    })
  ).data;
export const switchAiConnection = async (id: string, active: boolean) =>
  (await api.post<{ id: string; active: boolean }>(`/ai/connections/${id}/switch`, { active }))
    .data;
export const checkResearch = async (id: string) =>
  (await api.post<Paper>(`/documents/${id}/check`, {})).data;

// Batch 12: in-app AI helpers.
export interface SuggestedAiTags {
  title: string;
  docType: string;
  businessId: string | null;
  matterId: string | null;
  party: string | null;
  docDate: string | null;
  refNo: string | null;
  summary: string | null;
  source: 'standin' | 'openai' | 'gemini' | 'cache';
}
export interface AskCitation {
  kind: 'paper' | 'mail' | 'register';
  id: string;
  label: string;
  excerpt: string;
}
export interface AskAiResponse {
  question: string;
  answer: string;
  citations: AskCitation[];
  confidentialExcluded: true;
}
export interface ChangeNoteDraft {
  documentId: string;
  draftNote: string;
  authors: string[];
}
export const suggestAiTags = async (arrivalId: string) =>
  (await api.post<SuggestedAiTags>('/ai/suggest-tags', { arrivalId })).data;
export const askOffice = async (question: string) =>
  (await api.post<AskAiResponse>('/ai/ask', { question })).data;
export const summariseChanges = async (documentId: string) =>
  (await api.post<ChangeNoteDraft>('/ai/summarise-changes', { documentId })).data;

// Batch 4: the registers, and where each final went.
export interface RegisterFilter {
  page: number;
  direction?: 'inward' | 'outward';
  businessId?: string;
  q?: string;
}
export const fetchRegister = async (filter: RegisterFilter) =>
  (
    await api.get<Page<RegisterLine>>('/register', {
      params: {
        page: filter.page,
        pageSize: 25,
        ...(filter.direction === undefined ? {} : { direction: filter.direction }),
        ...(filter.businessId === undefined ? {} : { businessId: filter.businessId }),
        ...(filter.q === undefined || filter.q === '' ? {} : { q: filter.q }),
      },
    })
  ).data;
export interface NewLine {
  direction: 'inward' | 'outward';
  businessId?: string;
  documentId?: string;
  entryDate: string;
  party: string;
  subject: string;
  mode: string;
  theirRef: string | null;
  dueDate: string | null;
  keptAt: string | null;
}
export const addRegisterLine = async (body: NewLine) =>
  (await api.post<RegisterLine>('/register', body)).data;
export const addToLine = async (
  id: string,
  body: Partial<Pick_<RegisterLine, 'theirRef' | 'proof' | 'dueDate' | 'keptAt'>>,
) => (await api.patch<RegisterLine>(`/register/${id}`, body)).data;
export const strikeLine = async (id: string, reason: string) =>
  (await api.post<RegisterLine>(`/register/${id}/strike`, { reason })).data;
export interface Went {
  receiver: string;
  sentOn: string;
  mode: string;
  takenBy: string | null;
  theirRef: string | null;
  proof: string | null;
}
export const recordWent = async (revisionId: string, body: Went) =>
  (await api.post<RegisterLine>(`/revisions/${revisionId}/went`, body)).data;

/** The name the server gave a file it handed over, read from its answer. */
export function nameOf(response: AxiosResponse, fallback: string): string {
  const header = (response.headers as Record<string, unknown>)['content-disposition'];
  const said = typeof header === 'string' ? header : '';
  const real = /filename\*=UTF-8''([^;]+)/i.exec(said)?.[1];
  if (real !== undefined) {
    try {
      return decodeURIComponent(real);
    } catch {
      return fallback;
    }
  }
  return /filename="([^"]+)"/i.exec(said)?.[1] ?? fallback;
}

/**
 * Fetches a file and hands it to the browser to save. The pass travels in a header, so a plain link
 * cannot fetch it: the bytes are read here, and saved under the name the server gave.
 */
function save(response: AxiosResponse<Blob>, fallback: string): string {
  const name = nameOf(response, fallback);
  const address = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Let go of the bytes once the browser has taken them.
  setTimeout(() => URL.revokeObjectURL(address), 30_000);
  return name;
}
const asFile = { responseType: 'blob' as const, timeout: 120_000 };
export const savePaper = async (id: string, fallback: string, version?: number) =>
  save(
    await api.get<Blob>(`/documents/${id}/content`, {
      ...asFile,
      params: version === undefined ? {} : { version },
    }),
    fallback,
  );
export const saveArrival = async (id: string, fallback: string) =>
  save(await api.get<Blob>(`/inbox/${id}/content`, asFile), fallback);
export const saveStampedCopy = async (id: string, fallback: string) =>
  save(await api.get<Blob>(`/revisions/${id}/content`, asFile), fallback);
/** The clean copy for outside the office: the server writes down that it was made. */
export const makeOutwardCopy = async (id: string, fallback: string, reason: Reason) =>
  save(await api.post<Blob>(`/revisions/${id}/copy`, { reason }, asFile), fallback);

// Batch 7: paper — print with a code, look up a code, attach a signed scan.
export interface PrintLookup {
  print: PrintRecord;
  document: Paper;
  business: { id: string; code: string; name: string };
  matter: { id: string; title: string | null };
  revision: Revision;
  currentRevision: Revision | null;
  newerFinalExists: boolean;
  scans: PrintScanRecord[];
}
export const printRevision = async (id: string, reason: Reason, refNo?: string | null) =>
  (
    await api.post<PrintRecord>(
      `/revisions/${id}/print`,
      refNo === undefined ? { reason } : { reason, refNo },
    )
  ).data;
export const savePrintPdf = async (printId: string, fallback: string) =>
  save(await api.get<Blob>(`/prints/${printId}/content`, asFile), fallback);
export const lookupPrint = async (code: string) =>
  (await api.get<PrintLookup>('/prints/lookup', { params: { code } })).data;
export const attachScan = async (
  arrivalId: string,
  body: { code?: string; handChanges: boolean; note?: string | null },
) =>
  (
    await api.post<{
      scan: PrintScanRecord;
      print: PrintRecord;
      document: Paper;
      revision: Revision;
      newerFinalExists: boolean;
    }>(`/inbox/${arrivalId}/attach-scan`, body)
  ).data;
export const saveSignedScan = async (scanId: string, fallback: string) =>
  save(await api.get<Blob>(`/print-scans/${scanId}/content`, asFile), fallback);

// Batch 8: who changed what & comparing versions.
export interface WordRunChange {
  kind: 'ins' | 'del';
  author: string;
  date: string | null;
  text: string;
}
export interface WordParagraph {
  index: number;
  acceptedText: string;
  originalText: string;
  changes: WordRunChange[];
}
export interface DocumentChanges {
  tracked: {
    supported: boolean;
    paragraphs: WordParagraph[];
    authors: { author: string; count: number }[];
    totalChanges: number;
  };
  sessions: Page<{ id: string; user: { id: string; name: string | null }; openedAt: string }>;
}
export interface ParagraphDiff {
  kind: 'same' | 'added' | 'removed' | 'changed';
  index: number;
  before: string | null;
  after: string | null;
}
export interface VersionCompare {
  from: { ref: string; label: string; at: string; paper?: { id: string; title: string } | null };
  to: { ref: string; label: string; at: string };
  summary: { same: number; added: number; removed: number; changed: number };
  paragraphs: ParagraphDiff[];
  trackedAuthors: { author: string; count: number }[];
  sessionEditors: string[];
}
export const openForEdit = async (id: string) =>
  (
    await api.post<{ sessionId: string; openedAt: string; editLink: string | null }>(
      `/documents/${id}/open-edit`,
    )
  ).data;
export const fetchDocumentChanges = async (id: string) =>
  (await api.get<DocumentChanges>(`/documents/${id}/changes`, { params: ALL })).data;
export const compareDocumentVersions = async (
  id: string,
  from: string,
  to: string,
  fromDoc?: string,
) =>
  (
    await api.get<VersionCompare>(`/documents/${id}/compare`, {
      params: fromDoc === undefined ? { from, to } : { from, to, fromDoc },
    })
  ).data;
/** Asks the AI about the two sides of a comparison (Batch 19). It only advises. */
export const askAboutTwo = async (
  id: string,
  body: { from: string; to: string; fromDoc?: string; question?: string; model?: string },
) => (await api.post<{ answer: string; model: string }>(`/documents/${id}/compare/ask`, body)).data;

// Development only: the test bench.
export interface BenchClock {
  now: string;
  standsAt: string | null;
}
export const fetchBench = async () => (await api.get<{ clock: BenchClock }>('/bench')).data;
export const setBenchClock = async (at: string | null) =>
  (await api.post<{ clock: BenchClock; pass: string }>('/bench/clock', { at })).data;
export const benchSaveToInbox = async (name: string, text: string) =>
  (await api.post<{ name: string }>('/bench/vault/inbox', { name, text })).data;
export const benchSaveOverWorking = async (documentId: string, text: string) =>
  (await api.post<{ size: number }>('/bench/vault/working', { documentId, text })).data;

// Batch 13: old files and twins.
export type OldFile = Paper & { businessCode: string };
export const fetchOldFiles = async (page: number, q: string) =>
  (
    await api.get<Page<OldFile>>('/legacy', {
      params: { page, pageSize: 50, ...(q === '' ? {} : { q }) },
    })
  ).data;
export const lookForOldFiles = async (businessId: string) =>
  (
    await api.post<{ listed: number; skipped: number; read: number }>('/legacy/look', {
      businessId,
    })
  ).data;
export interface TwinGroup {
  fingerprint: string;
  papers: (OldFile & { matterTitle: string; mayPutAside: boolean })[];
}
export const fetchTwins = async () =>
  (await api.get<Page<TwinGroup>>('/twins', { params: { page: 1, pageSize: 50 } })).data;
export const mergeTwins = async (keepId: string, asideIds: string[]) =>
  (await api.post<{ putAside: string[] }>('/twins/merge', { keepId, asideIds })).data;

// People (5 December 2026): the admin adds a person with a login and roles, and keeps them up to date.
export interface PersonRow {
  id: string;
  name: string;
  email: string | null;
  leftAt: string | null;
  login: { name: string; on: boolean } | null;
}
export interface RoleWanted {
  role: string;
  businessId: string | null;
  startsAt?: string;
  endsAt?: string;
}
export interface PersonCard {
  id: string;
  name: string;
  email: string | null;
  mobile: string | null;
  department: { id: string; name: string | null } | null;
  leftAt: string | null;
  login: LoginState | null;
  roles: {
    assignmentId: string;
    role: string;
    label: string;
    business: { id: string; code: string | null; name: string | null } | null;
    startsAt: string | null;
    endsAt: string | null;
    live: boolean;
  }[];
}
export const fetchPeopleList = async (q: string, show: 'here' | 'all') =>
  (
    await api.get<Page<PersonRow>>('/people', {
      params: { ...ALL, show, ...(q === '' ? {} : { q }) },
    })
  ).data;
export const fetchDepartments = async () =>
  (await api.get<{ rows: { id: string; name: string }[] }>('/departments')).data;
export const fetchPerson = async (id: string) => (await api.get<PersonCard>(`/people/${id}`)).data;
export const addPerson = async (body: {
  name: string;
  email: string | null;
  mobile?: string | null;
  departmentId: string | null;
  login: string | null;
  mail?: boolean;
  roles: RoleWanted[];
}) =>
  (
    await api.post<{
      id: string;
      name: string;
      login: GivenLogin | null;
    }>('/people', body)
  ).data;
export const changePerson = async (
  id: string,
  body: { name?: string; email?: string | null; departmentId?: string | null },
) => (await api.patch<PersonCard>(`/people/${id}`, body)).data;
export const personLeaves = async (id: string) =>
  (await api.post<PersonCard>(`/people/${id}/leave`)).data;
export const personReturns = async (id: string) =>
  (await api.post<PersonCard>(`/people/${id}/return`)).data;
export const giveRoleWithDates = async (body: RoleWanted & { userId: string }) =>
  (await api.post<RoleRow>('/roles', body)).data;

// Batch 16: set up the office and connect Microsoft 365 and AI from the app.
export interface SetupState {
  setUp: boolean;
  officeName: string | null;
}
export const setupState = async () => (await api.get<SetupState>('/setup')).data;
export const setUpOffice = async (body: {
  token: string;
  organisation: { name: string };
  office: { name: string };
  admin: { name: string; login: string; password: string };
}) => (await api.post<{ officeName: string; login: string }>('/setup', body)).data;

export type ConnectionKind = 'microsoft' | 'ai' | 'flow';
export type AiProviderKey = 'claude' | 'openai' | 'gemini';
/** What the app may know of a pasted key: never the key, only that one is there and its last four letters. */
export interface ConnectionKey {
  set: boolean;
  opens: boolean;
  hint: string | null;
  setAt: string | null;
  expiresOn: string | null;
  daysLeft: number | null;
}
export interface Connection {
  kind: ConnectionKind;
  enabled: boolean;
  settings: {
    tenantId?: string;
    clientId?: string;
    siteUrl?: string;
    siteName?: string;
    driveId?: string;
    driveName?: string;
    provider?: AiProviderKey;
    model?: string;
  };
  key: ConnectionKey;
  check: { at: string; ok: boolean; message: string | null } | null;
  updatedAt: string | null;
}
export interface Connections {
  microsoft: Connection;
  ai: Connection;
  /** Power Automate: the flow that sends the office's mail (Batch 17). */
  flow?: Connection;
  providers: { key: AiProviderKey; name: string; defaultModel: string }[];
}
export interface Library {
  id: string;
  name: string;
}
export const fetchConnections = async () => (await api.get<Connections>('/connections')).data;
export const saveMicrosoft = async (body: {
  tenantId?: string;
  clientId?: string;
  clientSecret?: string;
  secretExpiresOn?: string | null;
}) => (await api.put<Connection>('/connections/microsoft', body)).data;
export const findSite = async (siteUrl: string) =>
  (
    await api.post<{ connection: Connection; libraries: Library[] }>(
      '/connections/microsoft/site',
      { siteUrl },
    )
  ).data;
export const pickLibrary = async (driveId: string) =>
  (await api.put<Connection>('/connections/microsoft/library', { driveId })).data;
export const saveAi = async (body: { provider: AiProviderKey; model?: string; apiKey?: string }) =>
  (await api.put<Connection>('/connections/ai', body)).data;
export const saveFlow = async (address: string) =>
  (await api.put<Connection>('/connections/flow', { address })).data;
export const testConnection = async (kind: ConnectionKind) =>
  (await api.post<Connection>(`/connections/${kind}/test`, {})).data;
export const switchConnection = async (kind: ConnectionKind, on: boolean) =>
  (await api.post<Connection>(`/connections/${kind}/switch`, { on })).data;

// Batch 17: one-click layout, models, letterheads, the download and sharing the app's own link.
/** Batch 20: a model as people pick it, by its level. */
export interface LevelledModel {
  id: string;
  label: string;
  web?: boolean;
  level?: 'low' | 'medium' | 'top' | 'topmost';
  levelName?: string;
  says?: string;
  cost?: string;
}
export interface AiModels {
  provider: string | null;
  /** The cheapest model: used when nobody picks a level. */
  usual: string | null;
  models: LevelledModel[];
  mostLevel?: 'low' | 'medium' | 'top' | 'topmost';
}
export const fetchModels = async () => (await api.get<AiModels>('/ai/models')).data;

export interface Laid {
  title: string | null;
  paragraphs: string[];
}
export interface Improved {
  before: string[];
  after: Laid;
  by: 'ai' | 'rules';
  fingerprint: string;
}
export const improvePaper = async (id: string, model?: string, ask?: string) =>
  (
    await api.post<Improved>(`/documents/${id}/improve`, {
      ...(model === undefined ? {} : { model }),
      ...(ask === undefined || ask.trim() === '' ? {} : { ask: ask.trim() }),
    })
  ).data;
export const acceptImproved = async (id: string, laid: Laid, fingerprint: string, viaAi: boolean) =>
  (
    await api.post<{ version: number }>(`/documents/${id}/improve/accept`, {
      laid,
      fingerprint,
      viaAi,
    })
  ).data;
export const askAiToRewriteWith = async (
  id: string,
  passage: string,
  ask: string,
  model?: string,
) =>
  (
    await api.post<{ suggestion: string }>(`/documents/${id}/ai-rewrite`, {
      passage,
      ask,
      ...(model === undefined ? {} : { model }),
    })
  ).data;

export interface Letterhead {
  id: string;
  name: string;
  addedAt: string;
  retiredAt?: string | null;
}
export const fetchLetterheads = async () =>
  (await api.get<{ rows: Letterhead[] }>('/letterheads')).data.rows;
export const fetchKeptLetterheads = async () =>
  (await api.get<{ rows: Letterhead[] }>('/letterheads/kept')).data.rows;
export const addLetterhead = async (name: string, file: File) =>
  (
    await api.post<Letterhead>('/letterheads', file, {
      params: { name, file: file.name },
      headers: { 'Content-Type': 'application/octet-stream' },
    })
  ).data;
export const retireLetterhead = async (id: string) => api.post(`/letterheads/${id}/retire`);

/** Downloads the paper clean, inside a letterhead or plain; the server writes the download down. */
/** Why a paper leaves (Batch 19): a reason from the office's list and a short note. */
export interface Reason {
  pick: string;
  note: string;
}
export const reasonIsGiven = (reason: Reason) =>
  reason.pick !== '' && reason.note.trim().length >= 3;
export const fetchShareReasons = async () =>
  (await api.get<{ reasons: string[] }>('/share-reasons')).data.reasons;

export type Align = 'left' | 'center' | 'right' | 'justify';
export interface FitPlan {
  paragraphs: string[];
  align: (Align | null)[];
  by: 'ai' | 'rules';
  model?: string;
  note: string | null;
}
/** How each paragraph should sit on the page: by the AI when it may, else the office's rules. */
export const fetchFitPlan = async (id: string, useAi: boolean, model?: string) =>
  (
    await api.post<FitPlan>(`/documents/${id}/fit-plan`, {
      useAi,
      ...(model === undefined ? {} : { model }),
    })
  ).data;
/** The paper as it will print, on the letterhead picked, as a PDF held in this tab. */
export async function fetchFitLook(
  id: string,
  letterheadId: string | null,
  align: (Align | null)[] | null,
): Promise<string> {
  const response = await api.post<Blob>(
    `/documents/${id}/fit-look`,
    { letterheadId, align },
    asFile,
  );
  return URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
}

export const downloadPaper = async (
  id: string,
  fallback: string,
  letterheadId: string | null,
  format: 'pdf' | 'docx',
  reason: Reason,
  align: (Align | null)[] | null = null,
) =>
  save(
    await api.post<Blob>(
      `/documents/${id}/download`,
      { letterheadId, format, reason, align },
      asFile,
    ),
    fallback,
  );

/** The PDF to print, recorded as printed with its reason; given back to the screen to print. */
export async function printablePaper(
  id: string,
  letterheadId: string | null,
  reason: Reason,
  align: (Align | null)[] | null,
): Promise<string> {
  const response = await api.post<Blob>(
    `/documents/${id}/download`,
    { letterheadId, format: 'pdf', reason, align, printing: true },
    asFile,
  );
  return URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
}

export const recordShare = async (
  id: string,
  how: 'mail' | 'whatsapp' | 'qr' | 'link',
  reason: Reason,
) => api.post(`/documents/${id}/shared`, { how, reason });

/** The QR code of the app's own link to a paper, as a picture held in this tab. */
export async function fetchPaperCode(id: string, origin: string): Promise<string> {
  const response = await api.get<Blob>(`/documents/${id}/qr`, { ...asFile, params: { origin } });
  return URL.createObjectURL(new Blob([response.data], { type: 'image/png' }));
}

// Batch 17: mail through the office's Power Automate flow.
export const mailPaper = async (
  id: string,
  body: {
    to: string[];
    receiver: string;
    subject: string;
    message: string;
    letterheadId: string | null;
    format: 'pdf' | 'docx';
    requestKey: string;
    reason: Reason;
    align?: (Align | null)[] | null;
  },
) =>
  (
    await api.post<{ sent: boolean; register?: string; error?: string; code?: string }>(
      `/documents/${id}/mail`,
      body,
    )
  ).data;

// Batch 17: who is working on a paper now, and the note they leave when they finish.
export interface WorkingNow {
  sessionId: string;
  name: string;
  role: string | null;
  since: string;
  mine: boolean;
}
export interface ClosingNote {
  name: string;
  role: string | null;
  note: string;
  at: string;
  mine: boolean;
}
export const fetchEditing = async (id: string) =>
  (await api.get<{ rows: WorkingNow[]; notes?: ClosingNote[] }>(`/documents/${id}/editing`)).data;

/** Accepts every open suggestion of the paper, as the person saw them. */
export const acceptChanges = async (id: string, seen: number) =>
  (
    await api.post<{ version: number; accepted: number }>(`/documents/${id}/accept-changes`, {
      seen,
    })
  ).data;

/** Live presence: "I am here, on this paragraph"; the answer is everyone else here. */
export interface HereNow {
  name: string;
  role: string | null;
  paragraph: number | null;
  mode: 'reading' | 'editing';
  since: string;
}
export const sayHere = async (
  id: string,
  paragraph: number | null,
  mode: 'reading' | 'editing',
  gone = false,
) =>
  (
    await api.post<{ others: HereNow[] }>(`/documents/${id}/here`, {
      paragraph,
      mode,
      ...(gone ? { gone: true } : {}),
    })
  ).data.others;

/** Every mail sent or tried for a paper, newest first. */
export interface MailSend {
  to: string;
  receiver: string;
  subject: string;
  letterhead: string | null;
  format: string;
  sent: boolean;
  message: string | null;
  register: string | null;
  by: string;
  role: string | null;
  at: string;
}
export const fetchMails = async (id: string) =>
  (await api.get<{ rows: MailSend[] }>(`/documents/${id}/mails`)).data.rows;
export const closeEditing = async (id: string, note: string) =>
  api.post(`/documents/${id}/close-edit`, { note });

// Batch 17: the search that thinks.
export interface FoundByAi {
  question: string;
  lookedFor: string[];
  by: 'ai' | 'search';
  answer: string | null;
  papers: {
    /** The short number the answer uses for it: P1, P2. */
    ref: string;
    id: string;
    title: string;
    business: string;
    /** Its subfolder, tags and state (22 Dec); missing from a server older than that. */
    matter?: string;
    docTypeLabel?: string;
    party?: string | null;
    refNo?: string | null;
    status?: string;
    room: string;
    final: string | null;
    summary: string | null;
    readByAi: boolean;
  }[];
  mails: {
    ref: string;
    id: string;
    subject: string;
    sender: string;
    sentAt: string;
    summary: string | null;
  }[];
}
export const findWithAi = async (question: string, model?: string) =>
  (await api.post<FoundByAi>('/ai/find', model ? { question, model } : { question })).data;

// The office's settings (law 10): the limits and choices its rules use.
export interface OfficeSetting {
  key: string;
  label: string;
  kind: 'yes-no' | 'number';
  value: number | boolean;
  usual: number | boolean;
  set: boolean;
}
export const fetchSettings = async () =>
  (await api.get<{ rows: OfficeSetting[] }>('/settings')).data.rows;
export const changeOfficeSetting = async (key: string, value: number | boolean) =>
  (await api.put<{ key: string; value: number | boolean }>(`/settings/${key}`, { value })).data;

// Batch 18: more Microsoft accounts under the office's umbrella, for mail.
export interface MailAccount {
  id: string;
  name: string;
  tenantId: string;
  clientId: string;
  key: { set: boolean; hint: string | null };
  enabled: boolean;
  check: { at: string; ok: boolean; message: string | null } | null;
}
export const fetchMailAccounts = async () =>
  (
    await api.get<{
      primary: { connected: boolean; tenantId: string | null };
      rows: MailAccount[];
    }>('/mail-accounts')
  ).data;
export const addMailAccount = async (body: {
  name: string;
  tenantId: string;
  clientId: string;
  secret: string;
}) => (await api.post<MailAccount>('/mail-accounts', body)).data;
export const testMailAccount = async (id: string) =>
  (await api.post<MailAccount>(`/mail-accounts/${id}/test`, {})).data;
export const switchMailAccount = async (id: string, on: boolean) =>
  (await api.post<MailAccount>(`/mail-accounts/${id}/switch`, { on })).data;
export const fetchMailAccountChoices = async () =>
  (
    await api.get<{ primary: boolean; rows: { id: string; name: string }[] }>(
      '/mail-accounts/choices',
    )
  ).data;

// Batch 18: the AI beside a paper.
export type Research = 'paper' | 'office' | 'web' | 'deep';
export interface PaperAnswer {
  answer: string;
  sources: { kind: 'paper' | 'mail' | 'web'; title: string; id?: string; url?: string }[];
  research: Research;
  model: string;
  sentPaper: boolean;
}
export const askAboutPaper = async (
  id: string,
  body: { question: string; research: Research; selection?: string; model?: string },
) => (await api.post<PaperAnswer>(`/documents/${id}/ask`, body)).data;

// Batch 19: voice notes, in the language spoken.
export interface VoiceSettings {
  on: boolean;
  provider: 'claude' | 'openai' | 'gemini' | null;
  why: string | null;
  mostMinutes: number;
  languages: { code: string; name: string }[];
}
export const fetchVoiceSettings = async () =>
  (await api.get<VoiceSettings>('/voice/settings')).data;
export interface Heard {
  clipId: string | null;
  seconds: number;
  language: string;
  text: string;
  english: string | null;
}
/** Sends a recording (WAV, made in this browser) to be heard by the office's AI. */
export const hearVoice = async (
  ask: {
    for: 'note' | 'dictate' | 'ask';
    documentId?: string;
    matterId?: string;
    language: string;
  },
  wav: Blob,
) =>
  (
    await api.post<Heard>('/voice/hear', wav, {
      params: ask,
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: 180_000,
    })
  ).data;
export interface VoiceNote {
  id: string;
  clipId: string;
  by: { id: string; name: string | null };
  role: string;
  roleLabel: string;
  language: string;
  languageName: string;
  text: string;
  english: string | null;
  seconds: number;
  at: string;
}
const notesOf = (on: { documentId?: string; matterId?: string }) =>
  on.documentId !== undefined
    ? `/documents/${on.documentId}/voice-notes`
    : `/matters/${on.matterId ?? ''}/voice-notes`;
export const fetchVoiceNotes = async (on: { documentId?: string; matterId?: string }) =>
  (await api.get<Page<VoiceNote>>(notesOf(on), { params: { page: 1, pageSize: 50 } })).data;
export const keepVoiceNote = async (
  on: { documentId?: string; matterId?: string },
  body: { clipId: string; text: string; english: string | null },
) => (await api.post<{ id: string; at: string }>(notesOf(on), body)).data;
/** A note's sound, as an address held in this tab. */
export async function fetchVoiceAudio(clipId: string): Promise<string> {
  const response = await api.get<Blob>(`/voice-clips/${clipId}/audio`, asFile);
  return URL.createObjectURL(new Blob([response.data], { type: 'audio/wav' }));
}

/**
 * Signing out (Batch 21): the server ends every pass of this person, on every device, then this tab
 * forgets its own. If the server cannot be reached, the tab still forgets it.
 */
export async function signOutEverywhere(): Promise<void> {
  try {
    await api.post('/me/sign-out', {});
  } catch {
    // Signed out here all the same.
  }
  session.signOut();
}

/** The office's own editor (Batch 32): a paper as the editor's JSON, opened from and saved to Word. */
export interface EditorPaper {
  id: string;
  title: string;
  version: number;
  canSave: boolean;
  doc: object;
  /** The page: size, way up, margins, top and bottom lines, page numbers (Batch 33). */
  page: PageLayout;
  warnings: string[];
}
export interface PageLayout {
  size: 'A4' | 'Letter';
  orientation: 'portrait' | 'landscape';
  margins: 'narrow' | 'normal' | 'wide';
  header: string;
  footer: string;
  pageNumbers: boolean;
}
export const PLAIN_PAGE: PageLayout = {
  size: 'A4',
  orientation: 'portrait',
  margins: 'normal',
  header: '',
  footer: '',
  pageNumbers: false,
};
export const fetchEditable = async (id: string) =>
  (await api.get<EditorPaper>(`/documents/${id}/editable`)).data;
export const saveEditable = async (
  id: string,
  sent: { baseVersion: number; doc: object; page: PageLayout; note?: string },
) => (await api.put<{ version: number }>(`/documents/${id}/editable`, sent)).data;
/** A new paper written in the app: it arrives in the Inbox as a .docx, to be filed like any other. */
export const writeNewPaper = async (sent: {
  title: string;
  doc: object;
  page: PageLayout;
  private: boolean;
}) => (await api.post<{ id: string }>('/inbox/written', sent)).data;

/**
 * Auto-save (Sri, 16 Dec 2026): a person's own draft of what they are writing, kept on the server a few
 * seconds after they stop typing. Not a version: only "Save as a new version" makes one.
 */
export interface EditorDraft {
  /** For a paper: the version the draft was written on. */
  baseVersion?: number;
  /** For a new paper: its title so far. */
  title?: string;
  doc: object;
  page: PageLayout;
  savedAt: string;
}
export const fetchDraft = async (id: string) =>
  (await api.get<{ draft: EditorDraft | null }>(`/documents/${id}/draft`)).data.draft;
export const keepDraft = async (
  id: string,
  sent: { baseVersion: number; doc: object; page: PageLayout },
) => (await api.put<{ savedAt: string }>(`/documents/${id}/draft`, sent)).data;
export const dropDraft = async (id: string) => {
  await api.delete(`/documents/${id}/draft`);
};
export const fetchNewDraft = async () =>
  (await api.get<{ draft: EditorDraft | null }>('/drafts/new')).data.draft;
export const keepNewDraft = async (sent: { title: string; doc: object; page: PageLayout }) =>
  (await api.put<{ savedAt: string }>('/drafts/new', sent)).data;
export const dropNewDraft = async () => {
  await api.delete('/drafts/new');
};
// Batch 35: the editor's two sides. The output as it will print, the trace, and the history trail.
/** The page as it will print, made from what is typed and not saved: an address held in this tab only. */
export async function fetchOutput(
  paperId: string | null,
  sent: { doc: object; page: PageLayout; letterheadId: string | null },
): Promise<string> {
  const response = await api.post<Blob>(
    paperId === null ? '/inbox/written/pdf' : `/documents/${paperId}/editable/pdf`,
    sent,
    { responseType: 'blob' },
  );
  return URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
}
export interface LiveTrace {
  someoneSaved: boolean;
  newest: { version: number; by: Tag };
  unsaved: { added: number; changed: number; removed: number };
  sinceVersion: number | null;
  openChanges: number;
  paragraphs: PreviewParagraph[];
}
/** What is typed and not saved, word by word, beside who wrote the rest. It saves nothing. */
export const traceEditable = async (
  id: string,
  sent: { baseVersion: number; doc: object; page: PageLayout },
) => (await api.post<LiveTrace>(`/documents/${id}/editable/trace`, sent)).data;
export interface TrailStep {
  kind: 'tagged' | 'none';
  steps: number;
  step: { step: number; version: number; by: Tag; note: string | null; summary: string | null };
  paragraphs: PreviewParagraph[];
}
/** One step of the paper's trail: a version, with what it changed. No step: the newest. */
export const fetchTrail = async (id: string, step?: number) =>
  (
    await api.get<TrailStep>(`/documents/${id}/trail`, {
      params: step === undefined ? {} : { step },
    })
  ).data;

/* ---------- The Assistant (Batch 37): each person's own chats with the office's AI ---------- */

/** What was added to a question, as the chat shows it again. */
export type AssistantAdded =
  | { kind: 'paper'; id: string; title: string; business: string; matter: string }
  | { kind: 'file'; id: string; name: string; chars: number; state: 'read' | 'no_words' };
export interface AssistantMessage {
  id: string;
  speaker: 'person' | 'assistant';
  text: string;
  added: AssistantAdded[];
  level: string | null;
  costPaise: number;
  at: string;
}
export interface AssistantChat {
  id: string;
  title: string;
  messages: AssistantMessage[];
}
export interface AssistantUsage {
  spentPaise: number;
  budgetPaise: number;
  minePaise: number;
  connected: boolean;
  models: { id: string; label: string; level: string; levelName: string; cost: string }[];
  usual: string | null;
}
export interface AssistantFile {
  id: string;
  name: string;
  kind: string;
  state: 'read' | 'no_words';
  chars: number;
}

export const fetchAssistantChats = async () =>
  (
    await api.get<Page<{ id: string; title: string; lastAt: string }>>('/assistant/chats', {
      params: { page: 1, pageSize: 50 },
    })
  ).data;
export const fetchAssistantChat = async (id: string) =>
  (await api.get<AssistantChat>(`/assistant/chats/${id}`)).data;
export const fetchAssistantUsage = async () =>
  (await api.get<AssistantUsage>('/assistant/usage')).data;
/** An answer can take a while: a long letter on a careful model. */
export const askAssistant = async (ask: {
  chatId?: string;
  text: string;
  model?: string;
  paperIds: string[];
  fileIds: string[];
}) =>
  (
    await api.post<{ chatId: string; title: string; answer: AssistantMessage }>(
      '/assistant/ask',
      ask,
      {
        timeout: 170_000,
      },
    )
  ).data;
export const addAssistantFile = async (file: File) =>
  (
    await api.post<AssistantFile>('/assistant/files', file, {
      ...FILE,
      params: { name: file.name },
    })
  ).data;
export const putAwayAssistantChat = async (id: string) =>
  api.post(`/assistant/chats/${id}/put-away`);

/* ---------- Reading the files, and the OneDrive's space (Batch 37), for the admin ---------- */
export interface FilesReading {
  papers: { total: number; read: number; noWords: number; tooBig: number; waiting: number };
  readLastHour: number;
  minutesLeft: number | null;
  space: { usedBytes: number; totalBytes: number } | null;
}
export const fetchFilesReading = async () => (await api.get<FilesReading>('/files/reading')).data;

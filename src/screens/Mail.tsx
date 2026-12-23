import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Unplug } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  connectMailbox,
  disconnectMailbox,
  fetchBusinesses,
  fetchMail,
  fetchMailAccountChoices,
  fetchMailboxes,
  fetchMailNotices,
  fetchMatters,
  fileMail,
  hideMail,
  noSignal,
  sentenceOf,
  syncMailbox,
  type MailboxRecord,
  type MailMessageRecord,
  type Me,
} from '../api';
import { officeDay, officeTime } from '../time';
import { useCan, useLists, useRole } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

const VISIBILITY_LABEL: Record<MailboxRecord['visibility'], string> = {
  office: 'Whole office',
  chairman: "Chairman's eyes",
  owner: 'Mailbox owner only',
};

/**
 * Mail screen: connects staff or Chairman mailboxes, skips Personal folders and pre-start-date
 * mail, flags working drafts sent outside without a stamp, and lets emails be hidden or filed into
 * a Matter.
 */
export function MailScreen({ me }: { me: Me }) {
  const can = useCan(me);
  const client = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');
  const [filingId, setFilingId] = useState<string | null>(null);
  const [syncSaid, setSyncSaid] = useState<string | null>(null);

  const boxes = useQuery({ queryKey: ['mailboxes'], queryFn: fetchMailboxes });
  const mails = useQuery({
    queryKey: ['mail', submittedQ],
    queryFn: () => fetchMail(submittedQ),
  });
  const notices = useQuery({
    queryKey: ['mail-notices'],
    queryFn: fetchMailNotices,
    // The notices cover the whole office: a role for one Business does not ask for them.
    enabled: can('office.register.view') && useRole(me)?.businessId == null,
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['mailboxes'] });
    void client.invalidateQueries({ queryKey: ['mail'] });
    void client.invalidateQueries({ queryKey: ['mail-notices'] });
  };

  const sync = useMutation({
    mutationFn: (id: string) => syncMailbox(id),
    onSuccess: (res) => {
      setSyncSaid(
        `Synced mailbox: ${res.imported} imported, ${res.deduplicated} deduplicated, ${res.outwardAdded} outward entries recorded.`,
      );
      refresh();
    },
  });

  const disconnect = useMutation({
    mutationFn: (id: string) => disconnectMailbox(id),
    onSuccess: refresh,
  });

  const hide = useMutation({
    mutationFn: (id: string) => hideMail(id),
    onSuccess: refresh,
  });

  return (
    <>
      <h1 className="text-4xl font-bold font-bold">Mail</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        Connected office mailboxes sync messages from their start date onward. Personal folders are
        never read, and the mailbox owner can hide any private message.
      </p>

      {notices.data !== undefined && notices.data.rows.length > 0 && (
        <section
          aria-label="Draft sent outside notices"
          className="mt-6 rounded-2xl border-2 border-amber bg-amber-tint p-5"
        >
          <h2 className="text-xl font-bold text-ink">
            Unstamped working drafts sent outside ({notices.data.total})
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {notices.data.rows.map((notice) => (
              <li
                key={notice.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 text-base"
              >
                <span>{notice.details}</span>
                <Link
                  to={`/documents/${notice.documentId}`}
                  className="font-bold text-ink underline"
                >
                  Open draft
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid max-w-5xl gap-5 lg:grid-cols-2">
        {can('office.mail.connect') && (
          <ConnectMailboxForm canChairman={can('office.mail.chairman')} onDone={refresh} />
        )}

        <Card title="Connected mailboxes">
          {boxes.isPending && <Loading what="mailboxes" />}
          {boxes.isError && <Said error={boxes.error} />}
          {boxes.data !== undefined && boxes.data.rows.length === 0 && (
            <p className="text-lg text-muted">No mailbox has been connected yet.</p>
          )}
          {syncSaid !== null && (
            <p className="rounded-xl bg-green-tint px-4 py-2 text-base font-semibold text-green">
              {syncSaid}
            </p>
          )}
          <Said error={sync.error ?? disconnect.error} />
          {boxes.data !== undefined && boxes.data.rows.length > 0 && (
            <ul className="flex flex-col gap-3">
              {boxes.data.rows.map((box) => {
                const isOwner = box.owner.id === me.person.id;
                return (
                  <li
                    key={box.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-lg font-bold break-all">{box.address}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-base text-muted">
                        <span>{box.owner.name ?? 'Staff'}</span>
                        <span>· {VISIBILITY_LABEL[box.visibility]}</span>
                        <span>· Since {officeDay(box.startDate)}</span>
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-sm font-bold whitespace-nowrap ${
                            box.active ? 'bg-green-tint text-green' : 'bg-red-tint text-red'
                          }`}
                        >
                          {box.active ? 'Connected' : 'Disconnected'}
                        </span>
                        {box.lastSyncedAt !== null && box.lastSyncedAt !== undefined && (
                          <span>· Read {officeTime(box.lastSyncedAt)}</span>
                        )}
                      </p>
                      {box.lastError && (
                        <p role="alert" className="mt-1 text-base font-semibold text-red">
                          {box.lastError}
                        </p>
                      )}
                    </div>
                    {isOwner && box.active && can('office.mail.connect') && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className={plain}
                          disabled={sync.isPending}
                          onClick={() => sync.mutate(box.id)}
                        >
                          <RefreshCw className="mr-1.5 inline size-4" aria-hidden="true" />
                          Sync now
                        </button>
                        <button
                          type="button"
                          className={plain}
                          disabled={disconnect.isPending}
                          onClick={() => disconnect.mutate(box.id)}
                        >
                          <Unplug className="mr-1.5 inline size-4" aria-hidden="true" />
                          Disconnect
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <section aria-label="Office emails" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-2xl font-bold">Messages</h2>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setSubmittedQ(searchTerm.trim());
            }}
          >
            <input
              type="search"
              aria-label="Filter mail messages"
              className={field}
              placeholder="Filter subject or sender"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
            <button type="submit" className={strong}>
              Filter
            </button>
          </form>
        </div>

        <Said error={hide.error} />
        {mails.isPending && <Loading what="the emails" />}
        {mails.isError &&
          (noSignal(mails.error) ? (
            <NoSignal onRetry={() => void mails.refetch()} />
          ) : (
            <Failed
              title="The emails could not be loaded."
              hint={sentenceOf(mails.error)}
              onRetry={() => void mails.refetch()}
              error={mails.error}
            />
          ))}
        {mails.data !== undefined && mails.data.rows.length === 0 && (
          <Empty
            title="No emails to show."
            hint="Connect a mailbox and sync messages, or try another filter."
          />
        )}
        {mails.data !== undefined && mails.data.rows.length > 0 && (
          <ul className="mt-4 flex flex-col gap-4">
            {mails.data.rows.map((msg) => (
              <li key={msg.id} className="rounded-2xl border border-line bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xl font-bold text-ink">{msg.subject}</h3>
                      <span className="inline-block rounded-md border border-line bg-paper px-2 py-0.5 text-sm font-bold whitespace-nowrap">
                        {VISIBILITY_LABEL[msg.visibility]}
                      </span>
                      {msg.mailboxCount > 1 && (
                        <span className="inline-block rounded-md bg-blue-tint px-2 py-0.5 text-sm font-bold whitespace-nowrap text-blue">
                          In {msg.mailboxCount} mailboxes
                        </span>
                      )}
                      {msg.filedDocumentId !== null && (
                        <Link
                          to={`/documents/${msg.filedDocumentId}`}
                          className="inline-block rounded-md bg-green-tint px-2 py-0.5 text-sm font-bold whitespace-nowrap text-green underline"
                        >
                          Filed paper
                        </Link>
                      )}
                    </div>
                    <p className="mt-1 text-base text-muted">
                      From <span className="font-semibold text-ink">{msg.sender}</span> · To{' '}
                      {msg.recipients} · {officeTime(msg.sentAt)} · Folder: {msg.folder}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {can('office.inbox.file') && msg.filedDocumentId === null && (
                      <button
                        type="button"
                        className={strong}
                        onClick={() => setFilingId(filingId === msg.id ? null : msg.id)}
                      >
                        {filingId === msg.id ? 'Close' : 'File into Matter'}
                      </button>
                    )}
                    {can('office.mail.hide') && (
                      <button
                        type="button"
                        className={plain}
                        disabled={hide.isPending}
                        onClick={() => hide.mutate(msg.id)}
                      >
                        Hide
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-3 text-lg text-ink">{msg.bodyPreview}</p>
                {msg.attachments.length > 0 && (
                  <p className="mt-2 text-base text-muted">
                    Attachments: {msg.attachments.map((att) => att.name).join(', ')}
                  </p>
                )}
                {filingId === msg.id && (
                  <FileMailForm
                    mail={msg}
                    onFiled={() => {
                      setFilingId(null);
                      refresh();
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function ConnectMailboxForm({ canChairman, onDone }: { canChairman: boolean; onDone: () => void }) {
  const [address, setAddress] = useState('');
  const [provider, setProvider] = useState<MailboxRecord['provider']>(
    __OFFICE_DEV_SERVER__ ? 'standin' : 'microsoft',
  );
  const [accountId, setAccountId] = useState('');
  const [businessId, setBusinessId] = useState('');
  const accounts = useQuery({
    queryKey: ['mail-account-choices'],
    queryFn: fetchMailAccountChoices,
  });
  const businesses = useQuery({
    queryKey: ['businesses', 'open'],
    queryFn: () => fetchBusinesses('open'),
  });
  const [visibility, setVisibility] = useState<MailboxRecord['visibility']>('office');
  const [startDate, setStartDate] = useState('2026-12-01');

  const connect = useMutation({
    mutationFn: () =>
      connectMailbox({
        address,
        provider,
        visibility,
        startDate,
        accountId: accountId === '' ? null : accountId,
        businessId: businessId === '' ? null : businessId,
      }),
    onSuccess: () => {
      setAddress('');
      onDone();
    },
  });

  return (
    <Card title="Connect a mailbox">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          connect.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Email address
          <input
            type="email"
            required
            className={field}
            placeholder="name@office.edu"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Microsoft account
            <select
              className={field}
              value={provider === 'standin' ? 'standin' : accountId}
              onChange={(event) => {
                if (event.target.value === 'standin') {
                  setProvider('standin');
                  setAccountId('');
                } else {
                  setProvider('microsoft');
                  setAccountId(event.target.value);
                }
              }}
            >
              <option value="">The office&rsquo;s own Microsoft 365</option>
              {accounts.data?.rows.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
              {__OFFICE_DEV_SERVER__ && (
                <option value="standin">Practice mailbox (no Microsoft)</option>
              )}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Whose mail is it?
            <select
              className={field}
              value={businessId}
              onChange={(event) => setBusinessId(event.target.value)}
            >
              <option value="">The office&rsquo;s</option>
              {businesses.data?.rows.map((business) => (
                <option key={business.id} value={business.id}>
                  {business.code} · {business.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Who can see emails?
            <select
              className={field}
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as MailboxRecord['visibility'])}
            >
              <option value="office">Whole office</option>
              <option value="owner">Only me</option>
              {canChairman && <option value="chairman">Chairman&apos;s mailbox</option>}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Start reading from date
          <input
            type="date"
            required
            className={field}
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </label>
        <p className="text-base text-muted">
          A personal Gmail is not read directly: in Gmail, open Settings → Forwarding and forward
          its mail (or only some of it, with a filter) to a mailbox of the office&rsquo;s Microsoft
          account, then connect that mailbox here.
        </p>
        <Said error={connect.error} />
        <button
          type="submit"
          className={strong}
          disabled={connect.isPending || address.trim() === ''}
        >
          {connect.isPending ? 'Connecting…' : 'Connect mailbox'}
        </button>
      </form>
    </Card>
  );
}

function FileMailForm({ mail, onFiled }: { mail: MailMessageRecord; onFiled: () => void }) {
  const lists = useLists();
  const businesses = useQuery({
    queryKey: ['businesses', 'open'],
    queryFn: () => fetchBusinesses('open'),
  });
  const [businessId, setBusinessId] = useState('');
  const [matterId, setMatterId] = useState('');
  const [room, setRoom] = useState<'working' | 'records' | 'library' | 'confidential'>('records');
  const [docType, setDocType] = useState('letter');
  const [title, setTitle] = useState(mail.subject);

  const selectedBiz = businessId || (businesses.data?.rows.find((b) => b.mayEnter)?.id ?? '');
  const matters = useQuery({
    queryKey: ['matters', selectedBiz],
    queryFn: () => fetchMatters(selectedBiz),
    enabled: selectedBiz !== '',
  });
  const chosenMatter = matterId || (matters.data?.rows[0]?.id ?? '');

  const save = useMutation({
    mutationFn: () =>
      fileMail(mail.id, {
        matterId: chosenMatter,
        room,
        title: title.trim(),
        docType,
        party: mail.sender || null,
        docDate: mail.sentAt.slice(0, 10),
        refNo: null,
        summary: mail.bodyPreview || null,
      }),
    onSuccess: onFiled,
  });

  return (
    <form
      className="mt-4 flex flex-col gap-3 border-t-2 border-line pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Business
          <select
            className={field}
            value={selectedBiz}
            onChange={(event) => {
              setBusinessId(event.target.value);
              setMatterId('');
            }}
          >
            {businesses.data?.rows
              .filter((b) => b.mayEnter)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Matter
          <select
            className={field}
            value={chosenMatter}
            onChange={(event) => setMatterId(event.target.value)}
          >
            {matters.data?.rows.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Room
          <select
            className={field}
            value={room}
            onChange={(event) => setRoom(event.target.value as typeof room)}
          >
            <option value="records">Records</option>
            <option value="working">Working</option>
            <option value="library">Library</option>
            <option value="confidential">Confidential</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Kind of paper
          <select
            className={field}
            value={docType}
            onChange={(event) => setDocType(event.target.value)}
          >
            {(lists.data?.docTypes ?? [{ key: 'letter', label: 'Letter' }]).map((dt) => (
              <option key={dt.key} value={dt.key}>
                {dt.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Title in the Matter
        <input
          required
          className={field}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <Said error={save.error} />
      <button type="submit" className={strong} disabled={save.isPending || chosenMatter === ''}>
        {save.isPending ? 'Filing…' : 'Save email into Matter'}
      </button>
    </form>
  );
}

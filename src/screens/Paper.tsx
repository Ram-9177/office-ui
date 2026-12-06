import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Mail, PenLine, QrCode, Send, Share2, Sparkles, Wand2 } from 'lucide-react';
import { Link } from 'react-router';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  acceptImproved,
  askAiToRewriteWith,
  changeParagraph,
  closeEditing,
  downloadPaper,
  fetchLetterheads,
  fetchEditing,
  sayHere,
  type HereNow,
  fetchMails,
  acceptChanges,
  fetchModels,
  fetchPaperCode,
  improvePaper,
  askAboutPaper,
  type Research,
  mailPaper,
  recordShare,
  type Improved,
  fetchExactLook,
  fetchFileHistory,
  fetchPreview,
  type PaperCard,
  type PreviewParagraph,
  type Tag,
} from '../api';
import { officeTime } from '../time';
import { Failed, Loading } from '../ui/states';
import { Said } from '../ui/words';

/**
 * Reading a paper inside the office (Batch 17): the paper as a sheet on the ledger, every part tagged
 * with the role, the day and the time it came in (the person's name on the tag's title); the same paper
 * as it goes out, with no tag at all; and its exact look as it prints. Beside it, the paper's own history.
 * A person who may change the paper picks a paragraph to change, add after or remove, or asks the AI.
 */
type View = 'inside' | 'outside' | 'exact';

const HOW: Record<string, string> = {
  word: 'in Word',
  ai: 'with the AI',
  preview: 'in the app',
  app: 'saved in the app',
  inbox: 'as it arrived',
};

export const tagWords = (tag: Tag): string =>
  `${tag.roleLabel ?? (tag.name === null ? 'Not known' : 'Role not chosen')} · ${officeTime(tag.at)}`;

const tagTitle = (tag: Tag): string =>
  [
    tag.name ?? 'Nobody the app knows',
    tag.roleLabel,
    tag.how === null ? null : HOW[tag.how],
    tag.wordAccount === null ? null : `Microsoft account: ${tag.wordAccount}`,
    `version ${tag.version}`,
  ]
    .filter((each) => each !== null && each !== undefined)
    .join(' · ');

/** Wide screens only: the tools that change a paper. A phone reads and shares (Sri, 5 December). */
const wide = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches !== false;

export function PaperDesk({
  paper,
  canEdit,
  canShare = false,
  canDownload = false,
  canMail = false,
  onChanged,
}: {
  paper: PaperCard;
  canEdit: boolean;
  canShare?: boolean;
  canDownload?: boolean;
  canMail?: boolean;
  onChanged: () => void;
}) {
  const [view, setView] = useState<View>('inside');
  const [here, setHere] = useState<{ paragraph: number | null; editing: boolean }>({
    paragraph: null,
    editing: false,
  });
  const others = usePresence(paper.id, here.paragraph, here.editing ? 'editing' : 'reading');
  // The same place twice changes nothing, so no screen redraws for it.
  const moveHere = useCallback((paragraph: number | null, editing: boolean) => {
    setHere((was) =>
      was.paragraph === paragraph && was.editing === editing ? was : { paragraph, editing },
    );
  }, []);
  const [model, setModel] = useState<string | undefined>(undefined);
  const [improved, setImproved] = useState<Improved | null>(null);
  // What the person asks of the whole paper; empty = tidy the layout only (Batch 18).
  const [wholeAsk, setWholeAsk] = useState('');
  // The words selected in the paper, for the AI panel (Batch 18).
  const [selected, setSelected] = useState('');
  const preview = useQuery({
    queryKey: ['preview', paper.id, paper.versions[0]?.n ?? 0],
    queryFn: () => fetchPreview(paper.id),
  });
  const kind = preview.data?.kind;
  const editable = canEdit && paper.room === 'working' && paper.ext.toLowerCase() === 'docx';
  const models = useQuery({
    queryKey: ['ai-models'],
    queryFn: fetchModels,
    staleTime: 300_000,
  });
  const improve = useMutation({
    mutationFn: () => improvePaper(paper.id, model, wholeAsk),
    onSuccess: setImproved,
  });

  return (
    <section aria-label="The paper" className="mt-6 rounded-2xl bg-ledger p-3 text-pen sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-ledger text-2xl font-bold">Read the paper</h2>
        <div role="group" aria-label="How to read it" className="flex flex-wrap gap-2">
          {(
            [
              ['inside', 'Inside the office'],
              ['outside', 'As it goes out'],
              ['exact', 'Exact look'],
            ] as const
          ).map(([key, words]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={`min-h-11 rounded-full border-2 border-pen px-4 text-base font-bold ${
                view === key ? 'bg-pen text-sheet' : 'bg-transparent text-pen hover:bg-sheet'
              }`}
            >
              {words}
            </button>
          ))}
        </div>
      </div>

      <WorkingNow paperId={paper.id} />
      {others.length > 0 && (
        <ul aria-label="Here now" className="mt-3 flex flex-wrap gap-2 text-base">
          {others.map((each, i) => (
            <li
              key={`${each.name}-${i}`}
              className={`flex items-center gap-2 rounded-full border-2 bg-sheet px-3 py-1 ${hue(each.name).border}`}
            >
              <span
                aria-hidden="true"
                className={`grid size-6 place-items-center rounded-full text-sm font-bold text-sheet ${hue(each.name).fill}`}
              >
                {initials(each.name)}
              </span>
              <span className="font-bold">{each.name}</span>
              {each.role !== null && <span>· {each.role}</span>}
              <span className="text-pencil">
                · {each.mode === 'editing' ? 'changing' : 'reading'}
                {each.paragraph === null ? '' : ` paragraph ${each.paragraph + 1}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <OpenSuggestions
        paperId={paper.id}
        count={preview.data?.openChanges ?? 0}
        canAccept={canEdit && paper.room === 'working'}
        onAccepted={onChanged}
      />
      {(preview.data?.summaries?.length ?? 0) > 0 && (
        <p className="mt-3 rounded-lg border border-ruled bg-sheet p-3 text-lg">
          <span className="font-bold">What it says: </span>
          {preview.data?.summaries?.[0]?.summary}
          <span className="block text-base text-pencil">
            Version {preview.data?.summaries?.[0]?.version}
            {preview.data?.summaries?.[0]?.tag.name
              ? `, saved by ${preview.data.summaries[0].tag.name}`
              : ''}
            {preview.data?.summaries?.[0]?.tag.roleLabel
              ? ` (${preview.data.summaries[0].tag.roleLabel})`
              : ''}
          </span>
        </p>
      )}

      <SendOut paper={paper} canShare={canShare} canDownload={canDownload} canMail={canMail} />

      <AskTheAi
        paperId={paper.id}
        models={models.data?.models ?? []}
        usual={models.data?.usual ?? undefined}
        selected={selected}
        onClearSelection={() => setSelected('')}
      />

      {editable && (
        <div className="mt-3 hidden flex-wrap items-end gap-3 rounded-lg border border-ruled bg-sheet p-3 lg:flex">
          {(models.data?.models.length ?? 0) > 0 && (
            <label className="flex flex-col gap-1 text-base font-semibold">
              The AI to use
              <select
                className="min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base"
                value={model ?? models.data?.usual ?? ''}
                onChange={(e) => setModel(e.target.value)}
              >
                {models.data?.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex min-w-0 flex-1 basis-72 flex-col gap-1 text-base font-semibold">
            What should change in the whole paper? (empty: tidy the layout only)
            <input
              className="min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base"
              placeholder="e.g. Make it shorter and more formal"
              value={wholeAsk}
              onChange={(e) => setWholeAsk(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={improve.isPending}
            onClick={() => improve.mutate()}
            className="flex min-h-11 items-center gap-2 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60"
          >
            <Wand2 className="size-5" aria-hidden="true" />
            {improve.isPending
              ? 'Working…'
              : wholeAsk.trim() === ''
                ? 'Improve the whole paper'
                : 'Change the whole paper'}
          </button>
          <p className="max-w-md text-base text-pencil">
            Sentences, line breaks, the title and paragraphs, in the office layout. You see it
            first; nothing changes until you choose. Select words in the paper to improve only
            those.
          </p>
          <Said error={improve.error} />
        </div>
      )}

      {improved !== null && (
        <ImprovedPanel
          paperId={paper.id}
          improved={improved}
          onClose={() => setImproved(null)}
          onSaved={() => {
            setImproved(null);
            onChanged();
          }}
        />
      )}

      <div className="mt-4 flex flex-wrap items-start gap-5">
        <div
          className="min-w-0 flex-[999_1_560px]"
          onMouseUp={() => {
            const words = window.getSelection()?.toString().trim() ?? '';
            if (words.length >= 3) setSelected(words.slice(0, 8000));
          }}
        >
          {view === 'exact' || kind === 'exact_only' ? (
            <ExactLook id={paper.id} title={paper.title} />
          ) : preview.isPending ? (
            <Loading what="the paper" />
          ) : preview.isError ? (
            <Failed title="The paper could not be shown." onRetry={() => void preview.refetch()} />
          ) : kind === 'none' || preview.data.paragraphs.length === 0 ? (
            <p className="rounded-xl bg-sheet p-5 text-lg">
              The words of this kind of file are not shown here. Use Exact look, or save a copy to
              this computer.
            </p>
          ) : view === 'outside' ? (
            <OutsideSheet
              lines={
                preview.data.outside ??
                preview.data.paragraphs
                  .filter((each) => each.status !== 'removed')
                  .map((each) =>
                    each.runs
                      .filter((run) => run.change !== 'removed')
                      .map((run) => run.text)
                      .join(''),
                  )
              }
            />
          ) : (
            <InsideSheet
              paperId={paper.id}
              paragraphs={preview.data.paragraphs}
              editable={editable}
              model={model}
              onChanged={onChanged}
              others={others}
              onHere={moveHere}
            />
          )}
        </div>
        <FileHistory id={paper.id} key={paper.versions[0]?.n ?? 0} />
      </div>
    </section>
  );
}

/** The whole paper, improved, beside the paper as it is: the person chooses. */
function ImprovedPanel({
  paperId,
  improved,
  onClose,
  onSaved,
}: {
  paperId: string;
  improved: Improved;
  onClose: () => void;
  onSaved: () => void;
}) {
  const save = useMutation({
    mutationFn: () =>
      acceptImproved(paperId, improved.after, improved.fingerprint, improved.by === 'ai'),
    onSuccess: onSaved,
  });
  return (
    <section
      aria-label="The paper improved"
      className="mt-4 rounded-lg border-2 border-stamp bg-sheet p-4"
    >
      <h3 className="font-ledger text-xl font-bold">
        {improved.by === 'ai'
          ? 'Improved by the AI'
          : 'Tidied by the office rules (the AI is not on)'}
      </h3>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="text-base font-semibold text-pencil">As it is</p>
          <div className="mt-1 rounded-sm border border-ruled bg-white p-4 text-base">
            {improved.before.map((p, i) => (
              <p key={i} className="mb-2 whitespace-pre-wrap">
                {p}
              </p>
            ))}
          </div>
        </div>
        <div>
          <p className="text-base font-semibold text-pencil">Improved</p>
          <div className="mt-1 rounded-sm border border-ruled bg-white p-4 text-base">
            {improved.after.title !== null && (
              <p className="mb-3 text-center font-bold">{improved.after.title}</p>
            )}
            {improved.after.paragraphs.map((p, i) => (
              <p key={i} className="mb-2 text-justify whitespace-pre-wrap">
                {p}
              </p>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => save.mutate()}
          className="min-h-11 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60"
        >
          {save.isPending ? 'Saving…' : 'Use this, as a new version'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md border-2 border-pen px-4 font-bold"
        >
          Keep the paper as it is
        </button>
      </div>
      <Said error={save.error} />
    </section>
  );
}

/** Download, clean, inside a letterhead or plain; share the app's own link by WhatsApp, mail or QR code. */
/** The other format a paper goes out as: Word for a Word paper, otherwise the file as it is. */
const asItIs = (ext: string) =>
  ext.toLowerCase() === 'docx' ? 'Word' : `the file as it is (.${ext.toLowerCase()})`;

function SendOut({
  paper,
  canShare,
  canDownload,
  canMail,
}: {
  paper: PaperCard;
  canShare: boolean;
  canDownload: boolean;
  canMail: boolean;
}) {
  const heads = useQuery({
    queryKey: ['letterheads'],
    queryFn: fetchLetterheads,
    enabled: canDownload || canMail,
  });
  const [mailing, setMailing] = useState(false);
  const [head, setHead] = useState('');
  const [format, setFormat] = useState<'pdf' | 'docx'>('pdf');
  const [code, setCode] = useState<string | null>(null);
  const download = useMutation({
    mutationFn: () =>
      downloadPaper(paper.id, `${paper.title}.${format}`, head === '' ? null : head, format),
  });
  const qr = useMutation({
    mutationFn: () => fetchPaperCode(paper.id, window.location.origin),
    onSuccess: (address) => {
      setCode(address);
      void recordShare(paper.id, 'qr');
    },
  });
  useEffect(
    () => () => {
      if (code !== null) URL.revokeObjectURL(code);
    },
    [code],
  );
  if (!canShare && !canDownload && !canMail) return null;
  const link = `${window.location.origin}/documents/${paper.id}`;
  const words = `${paper.title}: ${link}`;
  const button =
    'flex min-h-11 items-center gap-2 rounded-md border-2 border-pen bg-sheet px-3 font-bold';

  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      {canDownload && (
        <>
          <label className="flex flex-col gap-1 text-base font-semibold">
            Letterhead
            <select
              className="min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base"
              value={head}
              onChange={(e) => setHead(e.target.value)}
            >
              <option value="">No letterhead</option>
              {heads.data?.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-base font-semibold">
            As
            <select
              className="min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base"
              value={format}
              onChange={(e) => setFormat(e.target.value === 'docx' ? 'docx' : 'pdf')}
            >
              <option value="pdf">PDF</option>
              <option value="docx">{asItIs(paper.ext)}</option>
            </select>
          </label>
          <button
            type="button"
            className={button}
            disabled={download.isPending}
            onClick={() => download.mutate()}
          >
            <Download className="size-5" aria-hidden="true" />
            {download.isPending ? 'Making it…' : 'Download'}
          </button>
        </>
      )}
      {canShare && (
        <>
          <a
            className={button}
            href={`https://wa.me/?text=${encodeURIComponent(words)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void recordShare(paper.id, 'whatsapp')}
          >
            <Share2 className="size-5" aria-hidden="true" />
            WhatsApp
          </a>
          <a
            className={button}
            href={`mailto:?subject=${encodeURIComponent(paper.title)}&body=${encodeURIComponent(`${words}\n\nOpen it in the Chairman’s Office app; you will be asked to sign in.`)}`}
            onClick={() => void recordShare(paper.id, 'mail')}
          >
            <Mail className="size-5" aria-hidden="true" />
            Mail
          </a>
          <button
            type="button"
            className={button}
            disabled={qr.isPending}
            onClick={() => qr.mutate()}
          >
            <QrCode className="size-5" aria-hidden="true" />
            QR code
          </button>
        </>
      )}
      {canMail && (
        <button
          type="button"
          className={button}
          aria-expanded={mailing}
          onClick={() => setMailing((open) => !open)}
        >
          <Send className="size-5" aria-hidden="true" />
          Send by mail
        </button>
      )}
      <Said error={download.error ?? qr.error} />
      {mailing && (
        <MailForm
          paper={paper}
          letterheadId={head === '' ? null : head}
          letterhead={heads.data?.find((each) => each.id === head)?.name ?? null}
          format={format}
          onClose={() => setMailing(false)}
        />
      )}
      {code !== null && (
        <figure className="flex w-full flex-wrap items-center gap-4 rounded-lg border border-ruled bg-sheet p-3">
          <img
            src={code}
            alt={`QR code of the app’s link to ${paper.title}`}
            className="size-40 bg-white p-2"
          />
          <figcaption className="max-w-md text-base">
            Scanning it opens this paper in the app. Whoever scans it signs in, and sees it only if
            their role allows.
            <span className="mt-1 block break-all text-pencil">{link}</span>
          </figcaption>
        </figure>
      )}
    </div>
  );
}

/**
 * Mail the paper from the office mailbox through the office's Power Automate flow (Batch 17). The
 * clean file goes, inside the letterhead picked above, and the outward register gets its line.
 */
function MailForm({
  paper,
  letterheadId,
  letterhead,
  format,
  onClose,
}: {
  paper: PaperCard;
  letterheadId: string | null;
  letterhead: string | null;
  format: 'pdf' | 'docx';
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [to, setTo] = useState('');
  const [receiver, setReceiver] = useState('');
  const [subject, setSubject] = useState(paper.title);
  const [message, setMessage] = useState('');
  // One key for one click: if the network repeats it, the server sends it once.
  const [clickKey, setClickKey] = useState(() => crypto.randomUUID());
  const mails = useQuery({ queryKey: ['mails', paper.id], queryFn: () => fetchMails(paper.id) });
  const send = useMutation({
    mutationFn: () =>
      mailPaper(paper.id, {
        to: to
          .split(/[\s,;]+/)
          .map((each) => each.trim())
          .filter((each) => each !== ''),
        receiver: receiver.trim(),
        subject: subject.trim(),
        message: message.trim(),
        letterheadId,
        format,
        requestKey: clickKey,
      }),
    onSettled: () => {
      // The next click is a new mail.
      setClickKey(crypto.randomUUID());
      void client.invalidateQueries({ queryKey: ['file-history', paper.id] });
      void client.invalidateQueries({ queryKey: ['mails', paper.id] });
    },
  });
  const sentNow = send.data?.sent === true;
  const box = 'min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base';
  return (
    <form
      aria-label="Send by mail"
      className="flex w-full flex-col gap-3 rounded-lg border border-ruled bg-sheet p-3"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <p className="text-base text-pencil">
        Goes from the office mailbox as a clean {format === 'pdf' ? 'PDF' : asItIs(paper.ext)}
        {letterhead === null ? ', with no letterhead' : ` on the ${letterhead} letterhead`}: no
        tags, names or versions. The outward register gets its line.
      </p>
      <label className="flex flex-col gap-1 text-base font-semibold">
        To (one or more addresses)
        <input
          className={box}
          type="text"
          inputMode="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-base font-semibold">
        Who it goes to, for the register
        <input className={box} value={receiver} onChange={(e) => setReceiver(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-base font-semibold">
        Subject
        <input className={box} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-base font-semibold">
        Message
        <textarea
          className={`${box} min-h-24 py-2`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      {sentNow ? (
        <p role="status" className="text-lg font-bold text-green">
          Sent. Outward register line {send.data?.register}.
        </p>
      ) : send.data?.sent === false ? (
        <p role="alert" className="text-lg font-bold text-red">
          {send.data.error ?? 'The mail was not sent.'} It is kept below as tried.
        </p>
      ) : (
        <Said error={send.error} />
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={send.isPending || sentNow || to.trim() === '' || receiver.trim() === ''}
          className="flex min-h-11 items-center gap-2 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60"
        >
          <Send className="size-5" aria-hidden="true" />
          {send.isPending ? 'Sending…' : 'Send'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md border-2 border-pen bg-sheet px-4 font-bold"
        >
          Close
        </button>
      </div>
      {(mails.data?.length ?? 0) > 0 && (
        <section aria-label="Mails for this paper" className="flex flex-col gap-1">
          <h3 className="text-base font-bold">Mails for this paper</h3>
          <ul className="flex flex-col gap-1 text-base">
            {mails.data?.map((m, i) => (
              <li key={i} className={m.sent ? '' : 'text-red'}>
                {officeTime(m.at)} · {m.sent ? 'Sent' : 'Not sent'} to {m.to} by {m.by}
                {m.role === null ? '' : ` (${m.role})`}
                {m.register === null ? '' : ` · ${m.register}`}
                {m.sent ? '' : ` · ${m.message ?? ''}`}
              </li>
            ))}
          </ul>
        </section>
      )}
    </form>
  );
}

/**
 * Who is working on the paper now, by name and role (Batch 17). The person working on it finishes
 * with a note on what they did, which everyone then reads in the paper's history.
 */
function WorkingNow({ paperId }: { paperId: string }) {
  const client = useQueryClient();
  // Looked at again each minute, so a person who finishes elsewhere drops off without a reload.
  const now = useQuery({
    queryKey: ['editing', paperId],
    queryFn: () => fetchEditing(paperId),
    refetchInterval: 60_000,
  });
  const [note, setNote] = useState('');
  const close = useMutation({
    mutationFn: () => closeEditing(paperId, note.trim()),
    onSuccess: () => {
      setNote('');
      void client.invalidateQueries({ queryKey: ['editing', paperId] });
      void client.invalidateQueries({ queryKey: ['file-history', paperId] });
    },
  });
  const rows = now.data?.rows ?? [];
  const notes = now.data?.notes ?? [];
  if (rows.length === 0 && notes.length === 0) return null;
  const mine = rows.some((each) => each.mine);
  const last = notes.at(0);
  return (
    <div
      aria-label="Working on it now"
      className={`mt-3 flex flex-col gap-2 rounded-lg bg-sheet p-3 ${
        rows.length > 0 ? 'border-2 border-stamp' : 'border border-ruled'
      }`}
    >
      {last !== undefined && (
        <p aria-label="Before you" className="text-base">
          <span className="font-bold">
            {last.mine ? 'You' : last.name}
            {last.role === null ? '' : ` (${last.role})`}
          </span>{' '}
          was on it before{rows.some((each) => !each.mine) ? '' : ' you'} and finished at{' '}
          {officeTime(last.at)}: <q className="italic">{last.note}</q>
          {notes.length > 1 && (
            <span className="block text-pencil">
              Earlier:{' '}
              {notes
                .slice(1)
                .map((each) => `${each.name}, ${officeTime(each.at)}: “${each.note}”`)
                .join(' · ')}
            </span>
          )}
        </p>
      )}
      <ul className="flex flex-wrap gap-2">
        {rows.map((each) => (
          <li
            key={each.sessionId}
            className="flex items-center gap-2 rounded-full bg-ledger px-3 py-1 text-base"
          >
            <PenLine className="size-4" aria-hidden="true" />
            <span className="font-bold">{each.mine ? 'You' : each.name}</span>
            {each.role !== null && <span>· {each.role}</span>}
            <span className="text-pencil">· working on it since {officeTime(each.since)}</span>
          </li>
        ))}
      </ul>
      {mine && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            close.mutate();
          }}
        >
          <label className="flex flex-col gap-1 text-base font-semibold">
            Finished? Say what you did, for the others
            <textarea
              className="min-h-20 rounded-md border-2 border-pen bg-white p-2 text-base"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Said error={close.error} />
          <button
            type="submit"
            disabled={note.trim().length < 3 || close.isPending}
            className="min-h-11 self-start rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60"
          >
            {close.isPending ? 'Saving…' : 'Finish, with this note'}
          </button>
        </form>
      )}
    </div>
  );
}

function OutsideSheet({ lines }: { lines: string[] }) {
  return (
    <article
      aria-label="The paper as it goes out"
      className="rounded-sm border border-ruled bg-white px-6 py-8 text-lg leading-relaxed text-pen shadow-sm sm:px-12"
    >
      {lines.map((line, i) => (
        <p key={i} className="mb-4 whitespace-pre-wrap">
          {line}
        </p>
      ))}
      <p className="mt-6 border-t border-ruled pt-3 text-base text-pencil">
        This is what leaves the office: no tag, no name, no version number, and no suggestion nobody
        has accepted. Printing and mailing start from it.
      </p>
    </article>
  );
}

/**
 * Suggestions nobody accepted yet (Batch 17, E2): they are shown inside the office, and never go out
 * until a person accepts them. Accepting is that person's own choice.
 */
function OpenSuggestions({
  paperId,
  count,
  canAccept,
  onAccepted,
}: {
  paperId: string;
  count: number;
  canAccept: boolean;
  onAccepted: () => void;
}) {
  const accept = useMutation({
    mutationFn: () => acceptChanges(paperId, count),
    onSuccess: onAccepted,
  });
  if (count === 0) return null;
  return (
    <div
      role="status"
      className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-amber bg-amber-tint p-3 text-base"
    >
      <p className="min-w-0 flex-1 basis-64">
        <span className="font-bold">
          {count} suggestion{count === 1 ? '' : 's'} not accepted yet.
        </span>{' '}
        {count === 1 ? 'It does' : 'They do'} not go out: a download, a print or a mail carries the
        paper as it was before {count === 1 ? 'it' : 'them'}.
      </p>
      {canAccept && (
        <button
          type="button"
          disabled={accept.isPending}
          onClick={() => accept.mutate()}
          className="min-h-11 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60"
        >
          {accept.isPending ? 'Accepting…' : `Accept ${count === 1 ? 'it' : `all ${count}`}`}
        </button>
      )}
      <Said error={accept.error} />
    </div>
  );
}

type Tool = { index: number; kind: 'change' | 'add' | 'ai'; selected?: string } | null;

function InsideSheet({
  paperId,
  paragraphs,
  editable,
  model,
  onChanged,
  others = [],
  onHere,
}: {
  paperId: string;
  paragraphs: PreviewParagraph[];
  editable: boolean;
  model: string | undefined;
  onChanged: () => void;
  others?: HereNow[];
  onHere?: (paragraph: number | null, editing: boolean) => void;
}) {
  const [tool, setTool] = useState<Tool>(null);
  // Where this person is, for the others: the paragraph under the pointer, or the one being changed.
  useEffect(() => {
    if (tool !== null) onHere?.(tool.index, true);
  }, [tool, onHere]);
  const open = (index: number | null, kind: 'change' | 'add' | 'ai') => (event?: MouseEvent) => {
    if (index === null || !editable || !wide()) return;
    event?.preventDefault();
    const picked = window.getSelection?.()?.toString().trim() ?? '';
    setTool({ index, kind, ...(kind === 'ai' && picked !== '' ? { selected: picked } : {}) });
  };
  // Words selected inside one paragraph: offer to improve only those.
  const picked = (index: number | null, text: string) => () => {
    if (index === null || !editable || !wide()) return;
    const chosen = window.getSelection?.()?.toString().trim() ?? '';
    if (chosen.length >= 2 && text.includes(chosen) && chosen !== text) {
      setTool({ index, kind: 'ai', selected: chosen });
    }
  };

  return (
    <article
      aria-label="The paper inside the office"
      className="relative rounded-sm border border-ruled bg-sheet py-6 text-lg shadow-sm"
    >
      <div
        aria-hidden="true"
        className="absolute top-0 bottom-0 left-[9.5rem] hidden w-1 border-x border-rule/60 sm:block"
      />
      <ol className="flex flex-col gap-4">
        {paragraphs.map((each, i) => (
          <li
            key={i}
            className="group grid grid-cols-1 gap-1 px-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6 sm:pr-8 sm:pl-3"
            onContextMenu={open(each.index, 'ai')}
            onMouseEnter={() => {
              if (tool === null) onHere?.(each.index, false);
            }}
            onFocus={() => {
              if (tool === null) onHere?.(each.index, false);
            }}
          >
            <span
              title={tagTitle(each.by)}
              className={`font-stamp text-sm font-bold tracking-wide uppercase ${
                each.status === 'removed'
                  ? 'text-rule'
                  : each.status === 'same'
                    ? 'text-pencil'
                    : 'text-stamp'
              }`}
            >
              {tagWords(each.by)}
              {each.status !== 'same' && (
                <span className="block">
                  {each.status === 'removed'
                    ? 'Removed'
                    : each.status === 'added'
                      ? 'Added'
                      : 'Changed'}
                  {each.by.how === 'ai' ? ' with AI' : ''}
                </span>
              )}
              <span className="block font-sans text-sm font-normal tracking-normal normal-case">
                {each.by.name ?? each.by.wordAccount ?? 'Not known'}
              </span>
            </span>
            <div className="relative min-w-0">
              {each.index !== null &&
                others
                  .filter((o) => o.paragraph === each.index)
                  .map((o, k) => (
                    <span
                      key={`${o.name}-${k}`}
                      title={`${o.name}${o.role === null ? '' : ` (${o.role})`} is ${o.mode === 'editing' ? 'changing' : 'reading'} this`}
                      className={`absolute -top-3 right-0 z-10 flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-bold text-sheet ${hue(o.name).fill}`}
                      style={{ transform: `translateX(-${k * 7}rem)` }}
                    >
                      {o.mode === 'editing' && <PenLine className="size-3" aria-hidden="true" />}
                      {o.name}
                    </span>
                  ))}
              <p
                onMouseUp={picked(each.index, each.text)}
                className={`whitespace-pre-wrap ${
                  each.status === 'added'
                    ? 'bg-stamp-tint px-2 shadow-[inset_3px_0_0_var(--color-stamp)]'
                    : ''
                }`}
              >
                {each.runs.map((run, r) =>
                  run.change === 'removed' ? (
                    <del key={r} className="text-rule decoration-2">
                      {run.text}
                    </del>
                  ) : run.change === 'added' && each.status !== 'added' ? (
                    <ins
                      key={r}
                      className="bg-stamp-tint no-underline shadow-[inset_0_-2px_0_var(--color-stamp)]"
                    >
                      {run.text}
                    </ins>
                  ) : (
                    <span key={r}>{run.text}</span>
                  ),
                )}
              </p>
              {editable && each.index !== null && tool?.index !== each.index && (
                <div className="mt-1 hidden flex-wrap gap-x-4 gap-y-1 text-base lg:flex lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
                  <button
                    type="button"
                    className="min-h-11 underline"
                    onClick={open(each.index, 'change')}
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    className="min-h-11 underline"
                    onClick={open(each.index, 'add')}
                  >
                    Add after
                  </button>
                  <button
                    type="button"
                    className="flex min-h-11 items-center gap-1 font-semibold text-stamp underline"
                    onClick={open(each.index, 'ai')}
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    Ask the AI
                  </button>
                </div>
              )}
              {tool !== null && each.index === tool.index && (
                <ParagraphTool
                  paperId={paperId}
                  paragraph={each}
                  kind={tool.kind}
                  selected={tool.selected}
                  model={model}
                  onClose={() => setTool(null)}
                  onChanged={() => {
                    setTool(null);
                    onChanged();
                  }}
                />
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="relative z-10 mt-6 border-t border-ruled bg-sheet px-4 pt-3 text-base text-pencil">
        Tags show who brought each part in, as which role and when. They stay inside the office.
        {editable && (
          <span className="hidden lg:inline">
            {' '}
            Select words, or right-click a paragraph, to ask the AI.
          </span>
        )}
      </p>
    </article>
  );
}

function ParagraphTool({
  paperId,
  paragraph,
  kind,
  selected,
  model,
  onClose,
  onChanged,
}: {
  paperId: string;
  paragraph: PreviewParagraph;
  kind: 'change' | 'add' | 'ai';
  selected?: string | undefined;
  model?: string | undefined;
  onClose: () => void;
  onChanged: () => void;
}) {
  const index = paragraph.index ?? 0;
  const [words, setWords] = useState(kind === 'change' ? paragraph.text : '');
  const [ask, setAsk] = useState(selected === undefined ? '' : 'Improve these words');
  const save = useMutation({
    mutationFn: (body: { op: 'replace' | 'add' | 'remove'; text?: string; viaAi?: boolean }) =>
      changeParagraph(paperId, { index, expected: paragraph.text, ...body }),
    onSuccess: onChanged,
  });
  const passage = selected ?? paragraph.text;
  const ai = useMutation({ mutationFn: () => askAiToRewriteWith(paperId, passage, ask, model) });
  // The paragraph with only the chosen words put in place: the rest of it stays as it is.
  const withSuggestion = (suggestion: string) =>
    selected === undefined ? suggestion : paragraph.text.replace(selected, suggestion);

  const box = 'w-full rounded-lg border-2 border-pen bg-white p-3 text-lg text-pen';
  const go = 'min-h-11 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60';
  const quiet = 'min-h-11 rounded-md border-2 border-pen px-4 font-bold';

  return (
    <div className="mt-2 flex flex-col gap-3 rounded-lg border border-ruled bg-white p-3">
      {kind === 'ai' ? (
        <>
          <label className="flex flex-col gap-1 text-base font-semibold">
            {selected === undefined
              ? 'What should the AI do with this paragraph?'
              : `What should the AI do with “${selected.length > 60 ? `${selected.slice(0, 60)}…` : selected}”?`}
            <input
              className={box}
              value={ask}
              placeholder="Make it formal · shorten it · put it in Telugu"
              onChange={(e) => setAsk(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={go}
              disabled={ask.trim().length < 2 || ai.isPending}
              onClick={() => ai.mutate()}
            >
              {ai.isPending ? 'Asking…' : 'Ask'}
            </button>
            <button type="button" className={quiet} onClick={onClose}>
              Cancel
            </button>
          </div>
          <Said error={ai.error} />
          {ai.data !== undefined && (
            <>
              <p className="rounded-md bg-stamp-tint p-3 text-lg whitespace-pre-wrap">
                {ai.data.suggestion}
              </p>
              <p className="text-base text-pencil">Nothing changes until you choose.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={go}
                  disabled={save.isPending}
                  onClick={() =>
                    save.mutate({
                      op: 'replace',
                      text: withSuggestion(ai.data.suggestion),
                      viaAi: true,
                    })
                  }
                >
                  {selected === undefined ? 'Replace the paragraph' : 'Replace the words'}
                </button>
                {selected === undefined && (
                  <button
                    type="button"
                    className={quiet}
                    disabled={save.isPending}
                    onClick={() =>
                      save.mutate({ op: 'add', text: ai.data.suggestion, viaAi: true })
                    }
                  >
                    Add it below
                  </button>
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-base font-semibold">
            {kind === 'change' ? 'The paragraph' : 'The new paragraph, after this one'}
            <textarea
              className={box}
              rows={4}
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={go}
              disabled={words.trim() === '' || save.isPending}
              onClick={() =>
                save.mutate({ op: kind === 'change' ? 'replace' : 'add', text: words })
              }
            >
              {save.isPending ? 'Saving…' : 'Save as a new version'}
            </button>
            {kind === 'change' && (
              <button
                type="button"
                className={quiet}
                disabled={save.isPending}
                onClick={() => save.mutate({ op: 'remove' })}
              >
                Remove this paragraph
              </button>
            )}
            <button type="button" className={quiet} onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      )}
      <Said error={save.error} />
    </div>
  );
}

function ExactLook({ id, title }: { id: string; title: string }) {
  const look = useQuery({
    queryKey: ['exact', id],
    queryFn: () => fetchExactLook(id),
    staleTime: 60_000,
  });
  const client = useQueryClient();
  useEffect(
    () => () => {
      const address = client.getQueryData<string>(['exact', id]);
      if (address !== undefined) URL.revokeObjectURL(address);
      client.removeQueries({ queryKey: ['exact', id] });
    },
    [client, id],
  );
  if (look.isPending) return <Loading what="the exact look" />;
  if (look.isError) {
    return (
      <div className="rounded-xl bg-sheet p-5">
        <Said error={look.error} />
      </div>
    );
  }
  return (
    <iframe
      title={`${title}, as it prints`}
      src={look.data}
      className="h-[75vh] min-h-[480px] w-full rounded-sm border border-ruled bg-white"
    />
  );
}

function FileHistory({ id }: { id: string }) {
  const history = useQuery({ queryKey: ['file-history', id], queryFn: () => fetchFileHistory(id) });
  return (
    <aside
      aria-label="Who did what"
      className="min-w-0 flex-[1_1_300px] rounded-sm border border-ruled bg-sheet p-4"
    >
      <h3 className="font-ledger text-xl font-bold">Who did what</h3>
      {history.isPending ? (
        <Loading what="the history of this paper" />
      ) : history.isError ? (
        <Failed title="The history could not be loaded." onRetry={() => void history.refetch()} />
      ) : history.data.rows.length === 0 ? (
        <p className="mt-2 text-base">Nothing has been done to this paper yet.</p>
      ) : (
        <ol className="mt-2">
          {history.data.rows.map((line, i) => (
            <li
              key={i}
              className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 border-t border-ruled py-2"
            >
              <span className="font-stamp text-sm font-bold text-pencil uppercase">
                {officeTime(line.at)}
              </span>
              <span>
                <b>{line.what}</b>
                <br />
                <span className="text-base text-pencil">
                  {line.who?.name ?? 'Not known'}
                  {line.role !== null
                    ? ` · ${line.role.label}`
                    : line.who !== null
                      ? ' · role not chosen'
                      : ''}
                  {line.wordAccount !== null && ` · saved in Word by ${line.wordAccount}`}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {history.data !== undefined && history.data.total > history.data.rows.length && (
        <p className="mt-2 text-base text-pencil">
          The newest {history.data.rows.length} of {history.data.total} acts.
        </p>
      )}
    </aside>
  );
}

/** Each person keeps one colour on every screen, from their name: never a colour alone, the name is beside it. */
const HUES = [
  { fill: 'bg-stamp', border: 'border-stamp' },
  { fill: 'bg-blue', border: 'border-blue' },
  { fill: 'bg-green', border: 'border-green' },
  { fill: 'bg-amber', border: 'border-amber' },
  { fill: 'bg-rule', border: 'border-rule' },
] as const;
function hue(name: string): (typeof HUES)[number] {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES.at(n % HUES.length) ?? HUES[0];
}
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2) || '?';

/**
 * Live presence (Batch 17, E3): this screen says every 3 seconds, and at once when the person moves to
 * another paragraph, where its person is; the answer is everyone else on the paper. On leaving, it says
 * so, and the person drops off the others' screens.
 */
function usePresence(paperId: string, paragraph: number | null, mode: 'reading' | 'editing') {
  const [others, setOthers] = useState<HereNow[]>([]);
  const where = useRef({ paragraph, mode });
  where.current = { paragraph, mode };
  const tell = useCallback(() => {
    sayHere(paperId, where.current.paragraph, where.current.mode).then(setOthers, () => {
      // Not reachable now: the others' flags are kept until the next try.
    });
  }, [paperId]);
  useEffect(() => {
    tell();
    const every = setInterval(tell, 3_000);
    return () => {
      clearInterval(every);
      sayHere(paperId, null, 'reading', true).catch(() => undefined);
    };
  }, [paperId, tell]);
  // A move to another paragraph is told at once, a moment after the pointer settles.
  useEffect(() => {
    const soon = setTimeout(tell, 300);
    return () => clearTimeout(soon);
  }, [paragraph, mode, tell]);
  return others;
}

const RESEARCH: { key: Research; label: string; hint: string; web: boolean }[] = [
  {
    key: 'paper',
    label: 'This paper',
    hint: 'Answers from this paper only, naming its paragraphs.',
    web: false,
  },
  {
    key: 'office',
    label: 'Office papers and mails',
    hint: 'This paper and what the office holds on it.',
    web: false,
  },
  {
    key: 'web',
    label: 'The web, quickly',
    hint: 'A few web searches, with their sources.',
    web: true,
  },
  {
    key: 'deep',
    label: 'Deep research',
    hint: 'Many sources, a considered answer. Takes minutes.',
    web: true,
  },
];

/**
 * The AI beside the paper (Batch 18): ask about it, or research from it, in the office or on the web,
 * with the model the person picks. The AI always reads the whole paper; selected words mark the part
 * meant. It only answers: a change goes through the paper's own tools, and the person's yes.
 */
function AskTheAi({
  paperId,
  models,
  usual,
  selected,
  onClearSelection,
}: {
  paperId: string;
  models: { id: string; label: string; web?: boolean }[];
  usual: string | undefined;
  selected: string;
  onClearSelection: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [research, setResearch] = useState<Research>('paper');
  const [model, setModel] = useState<string | undefined>(undefined);
  const chosen = model ?? usual;
  const canSearch = models.find((m) => m.id === chosen)?.web ?? true;
  const ask = useMutation({
    mutationFn: () =>
      askAboutPaper(paperId, {
        question: question.trim(),
        research,
        ...(selected === '' ? {} : { selection: selected }),
        ...(model === undefined ? {} : { model }),
      }),
  });
  if (models.length === 0) return null;
  const answer = ask.data;
  return (
    <section
      aria-label="Ask the AI"
      className="mt-3 flex flex-col gap-3 rounded-lg border border-ruled bg-sheet p-3"
    >
      <h3 className="flex items-center gap-2 text-lg font-bold">
        <Sparkles className="size-5" aria-hidden="true" />
        Ask the AI about this paper
      </h3>
      {selected !== '' && (
        <p className="text-base">
          <span className="font-semibold">About the selected words: </span>
          <q className="italic">
            {selected.length > 160 ? `${selected.slice(0, 160)}…` : selected}
          </q>{' '}
          <button
            type="button"
            className="min-h-11 px-2 font-semibold underline"
            onClick={onClearSelection}
          >
            Use the whole paper
          </button>
        </p>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim().length >= 2) ask.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-base font-semibold">
          Your question
          <textarea
            className="min-h-20 rounded-md border-2 border-pen bg-white p-2 text-base"
            placeholder="e.g. What does this letter commit us to, and by when?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-base font-semibold">Where should it look?</legend>
          <div className="flex flex-wrap gap-2">
            {RESEARCH.map((r) => {
              const off = r.web && !canSearch;
              return (
                <label
                  key={r.key}
                  title={off ? 'This model cannot search the web.' : r.hint}
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 px-3 text-base ${
                    research === r.key ? 'border-stamp bg-white font-bold' : 'border-ruled'
                  } ${off ? 'opacity-50' : ''}`}
                >
                  <input
                    type="radio"
                    name={`research-${paperId}`}
                    value={r.key}
                    disabled={off}
                    checked={research === r.key}
                    onChange={() => setResearch(r.key)}
                  />
                  {r.label}
                </label>
              );
            })}
          </div>
          <p className="text-base text-pencil">{RESEARCH.find((r) => r.key === research)?.hint}</p>
        </fieldset>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-base font-semibold">
            Model
            <select
              className="min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base"
              value={chosen ?? ''}
              onChange={(e) => setModel(e.target.value)}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                  {m.web === false ? ' (no web)' : ''}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={ask.isPending || question.trim().length < 2}
            className="flex min-h-11 items-center gap-2 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60"
          >
            <Sparkles className="size-5" aria-hidden="true" />
            {ask.isPending
              ? research === 'deep'
                ? 'Researching… this takes minutes'
                : 'Thinking…'
              : 'Ask'}
          </button>
        </div>
      </form>
      <Said error={ask.error} />
      {answer !== undefined && (
        <div aria-live="polite" className="flex flex-col gap-2 rounded-md bg-white p-3">
          <p className="whitespace-pre-wrap text-lg">{answer.answer}</p>
          {!answer.sentPaper && (
            <p className="text-base text-pencil">
              Only your question went to the AI company; the paper&rsquo;s words did not (an admin
              setting).
            </p>
          )}
          {answer.sources.length > 0 && (
            <ul aria-label="Sources" className="flex flex-col gap-1 text-base">
              {answer.sources.map((src, i) => (
                <li key={`${src.title}-${i}`}>
                  {src.kind === 'web' && src.url !== undefined ? (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {src.title}
                    </a>
                  ) : src.kind === 'paper' && src.id !== undefined ? (
                    <Link to={`/documents/${src.id}`} className="underline">
                      {src.title}
                    </Link>
                  ) : (
                    <span>Mail: {src.title}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-base text-pencil">
            Answered by {answer.model}. Check it before you rely on it.
          </p>
        </div>
      )}
    </section>
  );
}

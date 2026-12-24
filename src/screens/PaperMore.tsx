import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Copy,
  Download,
  FileUp,
  Mail,
  Mic,
  Play,
  Printer,
  QrCode,
  Send,
  Share2,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  addLetterhead,
  askAboutTwo,
  changeParagraph,
  compareDocumentVersions,
  downloadPaper,
  fetchCard,
  fetchFitLook,
  fetchFitPlan,
  fetchLetterheads,
  fetchPaperCode,
  fetchSearch,
  fetchShareReasons,
  fetchVoiceAudio,
  fetchVoiceNotes,
  fetchVoiceSettings,
  hearVoice,
  keepVoiceNote,
  printablePaper,
  reasonIsGiven,
  recordShare,
  type Align,
  type FitPlan,
  type Heard,
  type LevelledModel,
  type PaperCard,
  type Reason,
} from '../api';
import { officeTime } from '../time';
import { Said } from '../ui/words';
import { NoMicrophone, startRecording, type Recording } from '../voice';

/**
 * Batch 19 (Sri, 6 December 2026): the reason whenever a paper leaves; printing on a letterhead, fitted
 * and aligned, seen before it prints; voice notes in any language; two versions, or two papers, side by
 * side.
 */
const box = 'min-h-11 rounded-md border-2 border-pen bg-white px-2 text-base';
const button =
  'flex min-h-11 items-center gap-2 rounded-md border-2 border-pen bg-sheet px-3 font-bold disabled:opacity-50';
const go =
  'flex min-h-11 items-center gap-2 rounded-md bg-stamp px-4 font-bold text-sheet disabled:cursor-not-allowed disabled:ring-1 disabled:ring-line disabled:ring-inset disabled:bg-paper disabled:text-muted disabled:shadow-none';

export const NO_REASON: Reason = { pick: '', note: '' };

/** Why the paper is going out: one reason from the office's list, and a short note. */
export function ReasonPicker({
  value,
  onChange,
}: {
  value: Reason;
  onChange: (next: Reason) => void;
}) {
  const reasons = useQuery({ queryKey: ['share-reasons'], queryFn: fetchShareReasons });
  return (
    <fieldset className="min-w-0 flex flex-wrap items-end gap-3">
      <legend className="mb-1 text-base font-bold">Why is it going out?</legend>
      <label className="flex flex-col gap-1 text-base font-semibold">
        Reason
        <select
          className={box}
          value={value.pick}
          onChange={(e) => onChange({ ...value, pick: e.target.value })}
        >
          <option value="">Pick a reason</option>
          {reasons.data?.map((each) => (
            <option key={each} value={each}>
              {each}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-base font-semibold">
        A short note: to whom, or for what
        <input
          className={box}
          maxLength={300}
          placeholder="e.g. SBI Guntur, for the loan file"
          value={value.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
        />
      </label>
      {!reasonIsGiven(value) && (
        <p className="basis-full text-base text-muted">
          {value.pick === ''
            ? 'Pick a reason and write a short note, then the buttons below can be used.'
            : 'Now write a short note (to whom, or for what), then the buttons below can be used.'}
        </p>
      )}
      <Said error={reasons.error} />
    </fieldset>
  );
}

const ALIGN_WORDS: Record<Align, string> = {
  left: 'Left',
  center: 'Centre',
  right: 'Right',
  justify: 'Justified',
};

/**
 * Sending the paper out: the reason first; then the letterhead (or add one now), how it sits on the page
 * (as it is, or fitted and aligned by the AI or the office's rules), a look at how it prints, and then
 * download, print, share or mail. Every way out carries the reason into the paper's history.
 */
export function SendOut({
  paper,
  canShare,
  canDownload,
  canMail,
  canAddLetterhead,
  model,
  mailForm,
}: {
  paper: PaperCard;
  canShare: boolean;
  canDownload: boolean;
  canMail: boolean;
  canAddLetterhead: boolean;
  model?: string | undefined;
  mailForm: (props: {
    letterheadId: string | null;
    letterhead: string | null;
    format: 'pdf' | 'docx';
    reason: Reason;
    align: (Align | null)[] | null;
    onClose: () => void;
  }) => React.ReactNode;
}) {
  const client = useQueryClient();
  const word = paper.ext.toLowerCase() === 'docx';
  const heads = useQuery({
    queryKey: ['letterheads'],
    queryFn: fetchLetterheads,
    enabled: canDownload || canMail,
  });
  const [reason, setReason] = useState<Reason>(NO_REASON);
  const [head, setHead] = useState('');
  const [format, setFormat] = useState<'pdf' | 'docx'>('pdf');
  const [fit, setFit] = useState<'as-is' | 'ai' | 'rules'>('as-is');
  const [plan, setPlan] = useState<FitPlan | null>(null);
  const [look, setLook] = useState<string | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);
  const [mailing, setMailing] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [newHead, setNewHead] = useState('');
  const given = reasonIsGiven(reason);
  const align = fit === 'as-is' || plan === null ? null : plan.align;
  const headId = head === '' ? null : head;

  const planned = useMutation({
    mutationFn: (useAi: boolean) => fetchFitPlan(paper.id, useAi, model),
    onSuccess: (made) => {
      setPlan(made);
      setLook(null);
    },
  });
  const seeLook = useMutation({
    mutationFn: () => fetchFitLook(paper.id, headId, align),
    onSuccess: (address) => setLook(address),
  });
  // Every way out leaves a line in the paper's history: show it at once.
  const logged = () => void client.invalidateQueries({ queryKey: ['file-history', paper.id] });
  const download = useMutation({
    mutationFn: () =>
      downloadPaper(paper.id, `${paper.title}.${format}`, headId, format, reason, align),
    onSuccess: logged,
  });
  const print = useMutation({
    mutationFn: () => printablePaper(paper.id, headId, reason, align),
    onSuccess: (address) => {
      setPrinting(address);
      logged();
    },
  });
  const qr = useMutation({
    mutationFn: async () => {
      await recordShare(paper.id, 'qr', reason);
      return fetchPaperCode(paper.id, window.location.origin);
    },
    onSuccess: (address) => {
      setCode(address);
      logged();
    },
  });
  const added = useMutation({
    mutationFn: (file: File) => addLetterhead(newHead.trim(), file),
    onSuccess: (made) => {
      setNewHead('');
      setHead(made.id);
      void client.invalidateQueries({ queryKey: ['letterheads'] });
    },
  });
  // Addresses of bytes held in this tab are let go when no longer shown.
  useEffect(() => () => void (look !== null && URL.revokeObjectURL(look)), [look]);
  useEffect(() => () => void (code !== null && URL.revokeObjectURL(code)), [code]);
  useEffect(() => () => void (printing !== null && URL.revokeObjectURL(printing)), [printing]);

  if (!canShare && !canDownload && !canMail) return null;
  const link = `${window.location.origin}/documents/${paper.id}`;
  const words = `${paper.title}: ${link}`;
  const shareLink = (
    how: 'whatsapp' | 'mail',
    href: string,
    label: string,
    icon: React.ReactNode,
  ) => (
    <a
      className={`${button} ${given ? '' : 'pointer-events-none opacity-50'}`}
      aria-disabled={!given}
      href={given ? href : undefined}
      target={how === 'whatsapp' ? '_blank' : undefined}
      rel="noopener noreferrer"
      onClick={() => void recordShare(paper.id, how, reason).then(logged)}
    >
      {icon}
      {label}
    </a>
  );

  return (
    <section
      aria-label="Send it out"
      className="mt-3 flex flex-col gap-3 rounded-lg border border-ruled bg-sheet p-3"
    >
      <h3 className="text-lg font-bold">Send it out, print or share</h3>
      <ReasonPicker value={reason} onChange={setReason} />

      {(canDownload || canMail) && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-base font-semibold">
            Letterhead
            <select
              className={box}
              value={head}
              onChange={(e) => {
                setHead(e.target.value);
                setLook(null);
              }}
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
              className={box}
              value={format}
              onChange={(e) => setFormat(e.target.value === 'docx' ? 'docx' : 'pdf')}
            >
              <option value="pdf">PDF</option>
              <option value="docx">{word ? 'Word' : 'As it is'}</option>
            </select>
          </label>
          {canAddLetterhead && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-base font-semibold">
                New letterhead’s name
                <input
                  className={box}
                  value={newHead}
                  placeholder="e.g. Made-up Trust"
                  onChange={(e) => setNewHead(e.target.value)}
                />
              </label>
              <label
                className={`${button} cursor-pointer ${newHead.trim().length < 2 ? 'pointer-events-none opacity-50' : ''}`}
              >
                <FileUp className="size-5" aria-hidden="true" />
                {added.isPending ? 'Adding…' : 'Add its Word file'}
                <input
                  type="file"
                  accept=".docx"
                  className="sr-only"
                  aria-label="The new letterhead’s Word file"
                  disabled={newHead.trim().length < 2 || added.isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file !== undefined) added.mutate(file);
                  }}
                />
              </label>
              <Said error={added.error} />
            </div>
          )}
        </div>
      )}

      {(canDownload || canMail) && word && (
        <fieldset className="min-w-0 flex flex-col gap-2">
          <legend className="mb-1 text-base font-bold">How it sits on the page</legend>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['as-is', 'As it is'],
                ['ai', 'Fit and align with the AI'],
                ['rules', 'Fit and align by the office’s rules'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 px-3 text-base ${fit === key ? 'border-stamp bg-white font-bold' : 'border-ruled'}`}
              >
                <input
                  type="radio"
                  name={`fit-${paper.id}`}
                  checked={fit === key}
                  onChange={() => {
                    setFit(key);
                    setPlan(null);
                    setLook(null);
                    if (key !== 'as-is') planned.mutate(key === 'ai');
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="text-base text-pencil">
            On a letterhead, tables and deep indents are always fitted inside its margins. The words
            never change: only where each paragraph sits. The office’s rules cost nothing; the AI
            costs ₹ for a paper, at the cheapest level.
          </p>
          {planned.isPending && <p className="text-base">Working out the alignment…</p>}
          <Said error={planned.error} />
          {plan !== null && fit !== 'as-is' && (
            <div className="flex flex-col gap-2">
              <p className="text-base font-semibold">
                {plan.by === 'ai' ? 'Aligned by the AI' : 'Aligned by the office’s rules'}
                {plan.note === null ? '' : `. ${plan.note}`} Change any line before it goes.
              </p>
              <ol
                aria-label="Each paragraph’s place"
                className="flex max-h-80 flex-col gap-1 overflow-y-auto"
              >
                {plan.paragraphs.map((text, i) =>
                  text.trim() === '' ? null : (
                    <li key={i} className="flex flex-wrap items-center gap-2 rounded bg-white p-2">
                      <select
                        aria-label={`Paragraph ${i + 1}`}
                        className={box}
                        value={plan.align[i] ?? ''}
                        onChange={(e) => {
                          const next = [...plan.align];
                          next[i] = e.target.value === '' ? null : (e.target.value as Align);
                          setPlan({ ...plan, align: next });
                          setLook(null);
                        }}
                      >
                        <option value="">As it is</option>
                        {(Object.keys(ALIGN_WORDS) as Align[]).map((a) => (
                          <option key={a} value={a}>
                            {ALIGN_WORDS[a]}
                          </option>
                        ))}
                      </select>
                      <span className="min-w-0 flex-1 truncate text-base">{text}</span>
                    </li>
                  ),
                )}
              </ol>
            </div>
          )}
        </fieldset>
      )}

      {canDownload && (
        <button
          type="button"
          className={`${button} self-start`}
          disabled={seeLook.isPending}
          onClick={() => seeLook.mutate()}
        >
          {seeLook.isPending ? 'Making the look…' : 'See how it prints'}
        </button>
      )}
      <Said error={seeLook.error} />
      {look !== null && (
        <iframe
          title="How it will print"
          src={look}
          className="h-[70vh] w-full rounded-md border border-ruled bg-white"
        />
      )}

      {!given && (
        <p role="note" className="text-base font-semibold">
          Pick why it is going out, and write a short note, first.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canDownload && (
          <>
            <button
              type="button"
              className={button}
              disabled={!given || download.isPending}
              onClick={() => download.mutate()}
            >
              <Download className="size-5" aria-hidden="true" />
              {download.isPending ? 'Making it…' : 'Download'}
            </button>
            <button
              type="button"
              className={button}
              disabled={!given || print.isPending}
              onClick={() => print.mutate()}
            >
              <Printer className="size-5" aria-hidden="true" />
              {print.isPending ? 'Making it…' : 'Print'}
            </button>
          </>
        )}
        {canShare && (
          <>
            {shareLink(
              'whatsapp',
              `https://wa.me/?text=${encodeURIComponent(words)}`,
              'WhatsApp',
              <Share2 className="size-5" aria-hidden="true" />,
            )}
            {shareLink(
              'mail',
              `mailto:?subject=${encodeURIComponent(paper.title)}&body=${encodeURIComponent(`${words}\n\nOpen it in the Chairman’s Office app; you will be asked to sign in.`)}`,
              'Mail the link',
              <Mail className="size-5" aria-hidden="true" />,
            )}
            <button
              type="button"
              className={button}
              disabled={!given || qr.isPending}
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
            disabled={!given}
            onClick={() => setMailing((open) => !open)}
          >
            <Send className="size-5" aria-hidden="true" />
            Send by mail
          </button>
        )}
      </div>
      <Said error={download.error ?? print.error ?? qr.error} />
      {printing !== null && (
        <iframe
          title="Printing"
          src={printing}
          className="h-0 w-0 border-0"
          onLoad={(e) => {
            try {
              e.currentTarget.contentWindow?.print();
            } catch {
              window.open(printing, '_blank', 'noopener');
            }
          }}
        />
      )}
      {mailing &&
        given &&
        mailForm({
          letterheadId: headId,
          letterhead: heads.data?.find((each) => each.id === head)?.name ?? null,
          format,
          reason,
          align,
          onClose: () => setMailing(false),
        })}
      {code !== null && (
        <figure className="flex w-full flex-wrap items-center gap-4 rounded-lg border border-ruled bg-white p-3">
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
    </section>
  );
}

/**
 * The microphone: pick the language (or Any), record, stop, and the office's AI writes down what was
 * said, in its own script, with the English. Nothing is sent until the person stops. Voice is off with
 * Claude as the office's AI, and the button says why before anyone speaks.
 */
export function VoiceButton({
  purpose,
  documentId,
  matterId,
  label,
  onHeard,
}: {
  purpose: 'note' | 'dictate' | 'ask';
  documentId?: string;
  matterId?: string;
  label: string;
  onHeard: (heard: Heard, sound: Blob) => void;
}) {
  const settings = useQuery({ queryKey: ['voice-settings'], queryFn: fetchVoiceSettings });
  const [language, setLanguage] = useState('auto');
  const [recording, setRecording] = useState<Recording | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(0);
  // The recording in progress, for leaving the screen mid-recording: it is then thrown away.
  const live = useRef<Recording | null>(null);
  const hear = useMutation({
    mutationFn: async (sound: Blob) => ({
      heard: await hearVoice(
        {
          for: purpose,
          language,
          ...(documentId === undefined ? {} : { documentId }),
          ...(matterId === undefined ? {} : { matterId }),
        },
        sound,
      ),
      sound,
    }),
    onSuccess: ({ heard, sound }) => onHeard(heard, sound),
  });
  const most = (settings.data?.mostMinutes ?? 5) * 60;

  const stop = async (rec: Recording) => {
    live.current = null;
    setRecording(null);
    try {
      hear.mutate(await rec.stop());
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The recording could not be read.');
    }
  };
  useEffect(() => {
    if (recording === null) return;
    const tick = window.setInterval(() => {
      const gone = Math.floor((Date.now() - started.current) / 1000);
      setSeconds(gone);
      // The office's longest note: it stops by itself, and is heard, rather than be refused.
      if (gone >= most) void stop(recording);
    }, 500);
    return () => window.clearInterval(tick);
  }, [recording, most]);
  useEffect(() => () => live.current?.cancel(), []);

  if (settings.data !== undefined && !settings.data.on) {
    return purpose === 'note' ? <p className="text-base text-pencil">{settings.data.why}</p> : null;
  }
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div className="flex flex-wrap items-end gap-2">
      {recording === null ? (
        <>
          <label className="flex flex-col gap-1 text-base font-semibold">
            Language
            <select className={box} value={language} onChange={(e) => setLanguage(e.target.value)}>
              {(settings.data?.languages ?? [{ code: 'auto', name: 'Any (found by itself)' }]).map(
                (each) => (
                  <option key={each.code} value={each.code}>
                    {each.name}
                  </option>
                ),
              )}
            </select>
          </label>
          <button
            type="button"
            className={button}
            disabled={hear.isPending || settings.data === undefined}
            onClick={() => {
              setProblem(null);
              startRecording().then(
                (rec) => {
                  live.current = rec;
                  started.current = Date.now();
                  setSeconds(0);
                  setRecording(rec);
                },
                (err: unknown) =>
                  setProblem(
                    err instanceof NoMicrophone ? err.message : 'The microphone could not start.',
                  ),
              );
            }}
          >
            <Mic className="size-5" aria-hidden="true" />
            {hear.isPending ? 'Writing it down…' : label}
          </button>
        </>
      ) : (
        <>
          <span role="status" className="flex min-h-11 items-center gap-2 font-bold text-stamp">
            <span aria-hidden="true" className="size-3 animate-pulse rounded-full bg-stamp" />
            Recording {clock} of {Math.floor(most / 60)}:00
          </span>
          <button type="button" className={go} onClick={() => void stop(recording)}>
            <Square className="size-5" aria-hidden="true" />
            Stop and write it down
          </button>
          <button
            type="button"
            className={button}
            onClick={() => {
              live.current = null;
              recording.cancel();
              setRecording(null);
            }}
          >
            <X className="size-5" aria-hidden="true" />
            Cancel
          </button>
        </>
      )}
      {problem !== null && (
        <p role="alert" className="w-full text-base font-semibold text-red">
          {problem}
        </p>
      )}
      <Said error={hear.error} />
    </div>
  );
}

/** Voice notes left on a paper or a Matter: play, read in the language spoken or in English. */
export function VoiceNotes({ documentId, matterId }: { documentId?: string; matterId?: string }) {
  const on = documentId !== undefined ? { documentId } : { matterId: matterId ?? '' };
  const client = useQueryClient();
  const key = ['voice-notes', documentId ?? matterId];
  const notes = useQuery({ queryKey: key, queryFn: () => fetchVoiceNotes(on) });
  const [draft, setDraft] = useState<{ heard: Heard; sound: string } | null>(null);
  const [text, setText] = useState('');
  const [english, setEnglish] = useState('');
  const [playing, setPlaying] = useState<{ id: string; address: string } | null>(null);
  const [inEnglish, setInEnglish] = useState<Set<string>>(new Set());
  const keep = useMutation({
    mutationFn: () =>
      keepVoiceNote(on, {
        clipId: draft?.heard.clipId ?? '',
        text,
        english: english.trim() === '' ? null : english,
      }),
    onSuccess: () => {
      setDraft(null);
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const play = useMutation({
    mutationFn: async (clipId: string) => ({ id: clipId, address: await fetchVoiceAudio(clipId) }),
    onSuccess: setPlaying,
  });
  useEffect(() => () => void (draft !== null && URL.revokeObjectURL(draft.sound)), [draft]);
  useEffect(() => () => void (playing !== null && URL.revokeObjectURL(playing.address)), [playing]);

  return (
    <section
      aria-label="Voice notes"
      className="mt-3 flex flex-col gap-3 rounded-lg border border-ruled bg-sheet p-3"
    >
      <h3 className="flex items-center gap-2 text-lg font-bold">
        <Mic className="size-5" aria-hidden="true" />
        Voice notes
      </h3>
      {draft === null ? (
        <VoiceButton
          purpose="note"
          {...on}
          label="Leave a voice note"
          onHeard={(heard, sound) => {
            setDraft({ heard, sound: URL.createObjectURL(sound) });
            setText(heard.text);
            setEnglish(heard.english ?? '');
          }}
        />
      ) : (
        <div className="flex flex-col gap-2 rounded-md bg-white p-3">
          <audio controls src={draft.sound} aria-label="Your recording" className="w-full" />
          <label className="flex flex-col gap-1 text-base font-semibold">
            What you said — listen, and correct any word
            <textarea
              className="min-h-24 rounded-md border-2 border-pen bg-white p-2 text-lg"
              lang={draft.heard.language}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {(draft.heard.english !== null || english !== '') && (
            <label className="flex flex-col gap-1 text-base font-semibold">
              In English
              <textarea
                className="min-h-20 rounded-md border-2 border-pen bg-white p-2 text-base"
                value={english}
                onChange={(e) => setEnglish(e.target.value)}
              />
            </label>
          )}
          {text.includes('[unclear]') && (
            <p className="text-base font-semibold">
              The AI could not make out a word where it says [unclear]. Listen and write it in.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={go}
              disabled={text.trim() === '' || keep.isPending}
              onClick={() => keep.mutate()}
            >
              {keep.isPending ? 'Keeping…' : 'Keep the note'}
            </button>
            <button type="button" className={button} onClick={() => setDraft(null)}>
              Throw it away
            </button>
          </div>
          <Said error={keep.error} />
        </div>
      )}
      {notes.data !== undefined && notes.data.rows.length === 0 && draft === null && (
        <p className="text-base text-pencil">No voice notes yet.</p>
      )}
      <ul className="flex flex-col gap-2">
        {notes.data?.rows.map((note) => {
          const english = inEnglish.has(note.id) && note.english !== null;
          return (
            <li key={note.id} className="rounded-md bg-white p-3">
              <p className="text-base text-pencil">
                {note.by.name ?? 'Someone'} ({note.roleLabel}) · {officeTime(note.at)} ·{' '}
                {note.languageName} · {Math.round(note.seconds)} s
              </p>
              <p className="mt-1 whitespace-pre-wrap text-lg" lang={english ? 'en' : note.language}>
                {english ? note.english : note.text}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={play.isPending}
                  onClick={() => play.mutate(note.clipId)}
                >
                  <Play className="size-5" aria-hidden="true" />
                  Play
                </button>
                {note.english !== null && (
                  <button
                    type="button"
                    className={button}
                    aria-pressed={english}
                    onClick={() =>
                      setInEnglish((was) => {
                        const next = new Set(was);
                        if (next.has(note.id)) next.delete(note.id);
                        else next.add(note.id);
                        return next;
                      })
                    }
                  >
                    {english ? `Show in ${note.languageName}` : 'Show in English'}
                  </button>
                )}
              </div>
              {playing?.id === note.clipId && (
                <audio controls autoPlay src={playing.address} className="mt-2 w-full" />
              )}
            </li>
          );
        })}
      </ul>
      <Said error={notes.error ?? play.error} />
    </section>
  );
}

type Side = { ref: string; label: string };
const sidesOf = (card: PaperCard): Side[] => [
  ...card.versions.map((v) => ({ ref: `v${v.n}`, label: `Version ${v.n}` })),
  ...card.revisions
    .filter((r) => r.withdrawn === null)
    .map((r) => ({ ref: `rev:${r.id}`, label: `Rev ${r.label}` })),
  ...(card.room === 'working' ? [{ ref: 'working', label: 'Working file (now)' }] : []),
];

/**
 * Two versions of this paper, or this paper and another, side by side (Batch 19). Each paragraph of the
 * left can be copied, or brought into the working paper as a tracked change; the AI can be asked what
 * differs.
 */
export function SideBySide({
  paper,
  canBringIn,
  onChanged,
}: {
  paper: PaperCard;
  canBringIn: boolean;
  onChanged: () => void;
}) {
  const latest = paper.versions[0]?.n ?? 0;
  const mine = sidesOf(paper);
  const newest = paper.room === 'working' ? 'working' : `v${latest}`;
  const [source, setSource] = useState<'this' | 'other'>('this');
  const [otherId, setOtherId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  // The left side to start from: the version before the newest, so the changes show at once.
  const firstLeft =
    latest >= 2 ? `v${latest - 1}` : (mine.find((s) => s.ref !== newest)?.ref ?? newest);
  const [fromRef, setFromRef] = useState(firstLeft);
  const [toRef, setToRef] = useState(newest);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [question, setQuestion] = useState('');
  const [copied, setCopied] = useState<number | null>(null);
  const found = useQuery({
    queryKey: ['compare-find', q],
    queryFn: () => fetchSearch(q, 1),
    enabled: source === 'other' && q.trim().length >= 2,
  });
  const other = useQuery({
    queryKey: ['card', otherId],
    queryFn: () => fetchCard(otherId ?? ''),
    enabled: otherId !== null,
  });
  const theirs = other.data === undefined ? [] : sidesOf(other.data);
  const leftDoc = source === 'other' ? (otherId ?? undefined) : undefined;
  const ready = source === 'this' ? mine.length >= 2 : other.data !== undefined;
  const compare = useQuery({
    queryKey: ['paper-compare', paper.id, latest, leftDoc, fromRef, toRef],
    queryFn: () => compareDocumentVersions(paper.id, fromRef, toRef, leftDoc),
    enabled: ready,
  });
  const ask = useMutation({
    mutationFn: () =>
      askAboutTwo(paper.id, {
        from: fromRef,
        to: toRef,
        ...(leftDoc === undefined ? {} : { fromDoc: leftDoc }),
        ...(question.trim() === '' ? {} : { question: question.trim() }),
      }),
  });
  const bring = useMutation({
    mutationFn: (body: { op: 'replace' | 'add'; index: number; expected: string; text: string }) =>
      changeParagraph(paper.id, body),
    onSuccess: onChanged,
  });

  // Where each row stands in the right-hand paper, to bring a left paragraph in at the right place.
  let right = -1;
  const rows = (compare.data?.paragraphs ?? []).map((d) => {
    if (d.after !== null) right += 1;
    return { ...d, rightIndex: right };
  });
  const rightTexts = rows.filter((r) => r.after !== null).map((r) => r.after ?? '');

  return (
    <section aria-label="Side by side" className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 text-xl font-bold">
        <ArrowLeftRight className="size-5" aria-hidden="true" />
        Side by side
      </h3>
      <div role="group" aria-label="Compare with" className="flex flex-wrap gap-2">
        {(
          [
            ['this', 'Another version of this paper'],
            ['other', 'Another paper'],
          ] as const
        ).map(([key, words]) => (
          <button
            key={key}
            type="button"
            aria-pressed={source === key}
            className={`min-h-11 rounded-full border-2 border-pen px-4 font-bold ${source === key ? 'bg-press text-press-ink' : ''}`}
            onClick={() => {
              setSource(key);
              if (key === 'this') {
                setOtherId(null);
                setFromRef(firstLeft);
              }
            }}
          >
            {words}
          </button>
        ))}
      </div>

      {source === 'other' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-base font-semibold">
            Find the other paper
            <input
              className={box}
              type="search"
              value={q}
              placeholder="Its title or words in it"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {otherId === null && (
            <ul aria-label="Papers found" className="flex flex-col gap-1">
              {found.data?.rows
                .filter((hit) => hit.id !== paper.id)
                .slice(0, 8)
                .map((hit) => (
                  <li key={hit.id}>
                    <button
                      type="button"
                      className={`${button} w-full text-left`}
                      onClick={() => {
                        setOtherId(hit.id);
                        setFromRef('working');
                      }}
                    >
                      {hit.title}
                      <span className="font-normal text-pencil">
                        · {hit.business.code} · {hit.matter.title}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
          {other.data !== undefined && (
            <p className="text-base">
              Comparing with{' '}
              <Link
                className="inline-flex min-h-11 items-center font-bold underline"
                to={`/documents/${other.data.id}`}
              >
                {other.data.title}
              </Link>{' '}
              <button
                type="button"
                className="min-h-11 px-2 underline"
                onClick={() => setOtherId(null)}
              >
                Pick another
              </button>
            </p>
          )}
          <Said error={found.error ?? other.error} />
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-base font-semibold">
          Left
          <select
            className={box}
            value={fromRef}
            disabled={source === 'other' && other.data === undefined}
            onChange={(e) => setFromRef(e.target.value)}
          >
            {(source === 'this' ? mine : theirs).map((s) => (
              <option key={s.ref} value={s.ref}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-base font-semibold">
          Right (this paper)
          <select className={box} value={toRef} onChange={(e) => setToRef(e.target.value)}>
            {mine.map((s) => (
              <option key={s.ref} value={s.ref}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Said error={compare.error ?? bring.error} />
      {compare.data !== undefined && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base">
              {compare.data.summary.changed} changed · {compare.data.summary.added} only on the
              right · {compare.data.summary.removed} only on the left
            </p>
            <label className="flex min-h-11 items-center gap-2 text-base font-semibold">
              <input
                type="checkbox"
                checked={onlyDiff}
                onChange={(e) => setOnlyDiff(e.target.checked)}
              />
              Only the differences
            </label>
          </div>
          <ol aria-label="Paragraphs side by side" className="flex flex-col gap-2">
            {rows
              .filter((r) => !onlyDiff || r.kind !== 'same')
              .map((r) => {
                const may =
                  canBringIn &&
                  toRef === 'working' &&
                  r.before !== null &&
                  (r.kind === 'changed' || (r.kind === 'removed' && r.rightIndex >= 0));
                const words =
                  r.kind === 'same'
                    ? 'Same'
                    : r.kind === 'changed'
                      ? 'Changed'
                      : r.kind === 'added'
                        ? 'Only on the right'
                        : 'Only on the left';
                return (
                  <li
                    key={`${r.index}-${r.kind}`}
                    className="grid gap-2 rounded-lg border border-ruled bg-white p-2 md:grid-cols-2"
                  >
                    <div
                      className={`rounded p-2 ${r.kind === 'same' ? '' : 'bg-red-tint'}`}
                      aria-label="Left"
                    >
                      <p className="text-sm font-bold text-pencil">Left · {words}</p>
                      <p className="whitespace-pre-wrap text-base">{r.before ?? '—'}</p>
                      {r.before !== null && (
                        <div className="mt-1 flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={button}
                            onClick={() => {
                              void navigator.clipboard?.writeText(r.before ?? '');
                              setCopied(r.index);
                            }}
                          >
                            <Copy className="size-4" aria-hidden="true" />
                            {copied === r.index ? 'Copied' : 'Copy'}
                          </button>
                          {may && (
                            <button
                              type="button"
                              className={button}
                              disabled={bring.isPending}
                              onClick={() =>
                                bring.mutate(
                                  r.kind === 'changed'
                                    ? {
                                        op: 'replace',
                                        index: r.rightIndex,
                                        expected: r.after ?? '',
                                        text: r.before ?? '',
                                      }
                                    : {
                                        op: 'add',
                                        index: r.rightIndex,
                                        expected: rightTexts[r.rightIndex] ?? '',
                                        text: r.before ?? '',
                                      },
                                )
                              }
                            >
                              {r.kind === 'changed' ? 'Use this wording' : 'Bring it in here'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div
                      className={`rounded p-2 ${r.kind === 'same' ? '' : 'bg-green-tint'}`}
                      aria-label="Right"
                    >
                      <p className="text-sm font-bold text-pencil">Right · {words}</p>
                      <p className="whitespace-pre-wrap text-base">{r.after ?? '—'}</p>
                    </div>
                  </li>
                );
              })}
          </ol>
          <p className="text-base text-pencil">
            A paragraph brought in is a tracked change in your name, in a new version.
          </p>
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-ruled bg-sheet p-3">
            <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-base font-semibold">
              Ask the AI about the two
              <input
                className={box}
                value={question}
                placeholder="What differs that matters? Which is safer for us?"
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={go}
              disabled={ask.isPending}
              onClick={() => ask.mutate()}
            >
              <Sparkles className="size-5" aria-hidden="true" />
              {ask.isPending ? 'Reading both…' : 'Ask'}
            </button>
            <Said error={ask.error} />
            {ask.data !== undefined && (
              <div aria-live="polite" className="w-full rounded-md bg-white p-3">
                <p className="whitespace-pre-wrap text-lg">{ask.data.answer}</p>
                <p className="text-base text-pencil">
                  Answered by {ask.data.model}. It only advises: nothing changes.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The AI level (Batch 20): people pick Low, Medium, Top or Topmost, with its cost in ₹ signs, not a
 * model's name. It starts at the cheapest; the admin decides the highest level offered.
 */
export function LevelPicker({
  models,
  value,
  onChange,
}: {
  models: LevelledModel[];
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  const picked = models.find((m) => m.id === value) ?? models[0];
  if (models.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-base font-semibold">
        AI level
        <select className={box} value={picked?.id ?? ''} onChange={(e) => onChange(e.target.value)}>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.levelName ?? m.label} {m.cost ?? ''} · {m.label}
              {m.web === false ? ' (no web)' : ''}
            </option>
          ))}
        </select>
      </label>
      {picked?.says !== undefined && <span className="text-sm text-pencil">{picked.says}</span>}
    </div>
  );
}

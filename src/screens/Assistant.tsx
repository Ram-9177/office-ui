import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, FileText, Paperclip, Plus, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  addAssistantFile,
  askAssistant,
  fetchAssistantChat,
  fetchAssistantChats,
  fetchAssistantUsage,
  fetchSearch,
  noSignal,
  putAwayAssistantChat,
  type AssistantAdded,
  type AssistantMessage,
  type AssistantUsage,
} from '../api';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { field, indian, plain, Said, strong } from '../ui/words';
import { Answer, paperOf } from './assistantText';

/**
 * The Assistant (Batch 37, Sri, 23 Dec 2026: "they use full Claude here only, instead of the Claude
 * app"): each person's own chats with the office's AI. Ask anything, follow up, add a paper or a photo.
 * The AI only answers; "Make this a Word paper" opens the office's own editor, and the person saves.
 */

/** Ready-made starts for what the office asks most: each fills the box, to finish in your own words. */
export const STARTERS: readonly { label: string; text: string }[] = [
  { label: 'Write a letter', text: 'Write a formal letter to … about …' },
  { label: 'Reply to a letter', text: 'Write a polite reply to the letter added here, saying …' },
  { label: 'Translate into Telugu', text: 'Translate this into Telugu:\n\n' },
  { label: 'Translate into English', text: 'Translate this into English:\n\n' },
  { label: 'Summarise', text: 'Summarise the paper added here in five short points.' },
  { label: 'Check my draft', text: 'Check this draft for mistakes and make it read well:\n\n' },
  { label: 'Write an email', text: 'Write a short email to … about …' },
];

const rupees = (paise: number) =>
  paise < 100 ? `₹${(paise / 100).toFixed(2)}` : `₹${indian(Math.round(paise / 100))}`;

/** One model for each level, the cheapest of that level first: Low, Medium, Top, Topmost. */
function levelsOf(usage: AssistantUsage) {
  const seen = new Set<string>();
  return usage.models.filter((m) => {
    if (seen.has(m.level)) return false;
    seen.add(m.level);
    return true;
  });
}

export function AssistantScreen() {
  const [params, setParams] = useSearchParams();
  const chatId = params.get('chat');
  const client = useQueryClient();
  const usage = useQuery({ queryKey: ['assistant-usage'], queryFn: fetchAssistantUsage });
  const list = useQuery({ queryKey: ['assistant-chats'], queryFn: fetchAssistantChats });
  const [showList, setShowList] = useState(false);
  const chat = useQuery({
    queryKey: ['assistant-chat', chatId],
    queryFn: () => fetchAssistantChat(chatId ?? ''),
    enabled: chatId !== null,
  });

  if (usage.isPending) return <Loading page what="the Assistant" />;
  if (usage.isError)
    return noSignal(usage.error) ? (
      <NoSignal page onRetry={() => void usage.refetch()} />
    ) : (
      <Failed
        page
        title="The Assistant could not be opened."
        error={usage.error}
        onRetry={() => void usage.refetch()}
      />
    );
  if (!usage.data.connected)
    return (
      <Empty
        page
        title="The Assistant is not connected yet."
        hint="No AI is connected to the office. The admin connects one in Admin → Connections."
      />
    );

  const open = (id: string | null) => {
    setShowList(false);
    setParams(id === null ? {} : { chat: id }, { replace: false });
  };
  const spent = usage.data.spentPaise;
  const budget = usage.data.budgetPaise;
  const share = budget === 0 ? 100 : Math.min(100, Math.round((spent / budget) * 100));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Assistant</h1>
        <p className="text-lg text-muted">
          Ask anything, in English or Telugu. Add a paper or a photo. It answers; what you do with
          the answer is yours.
        </p>
        <div aria-label="This month's AI cost" className="flex flex-col gap-1 text-base">
          <p>
            This month: <b>{rupees(spent)}</b> of {rupees(budget)} for the office · yours{' '}
            {rupees(usage.data.minePaise)}
          </p>
          <div
            role="meter"
            aria-label="Share of the month's AI budget used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share}
            className="h-2 w-full max-w-md overflow-hidden rounded-full bg-paper ring-1 ring-line"
          >
            <div
              className={`h-full ${share >= 90 ? 'bg-red' : share >= 70 ? 'bg-amber' : 'bg-mint-ink'}`}
              style={{ width: `${share}%` }}
            />
          </div>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="Your chats" className="flex flex-col gap-2">
          <button
            type="button"
            className={`${strong} flex items-center gap-2`}
            onClick={() => open(null)}
          >
            <Plus aria-hidden className="size-5" /> New chat
          </button>
          {list.isPending ? (
            <Loading what="your chats" />
          ) : list.isError ? (
            <Failed title="Your chats could not be listed." error={list.error} />
          ) : list.data.rows.length === 0 ? (
            <p className="text-base text-muted">
              Your chats will be listed here. Only you see them.
            </p>
          ) : (
            <ul className={`${showList ? 'flex' : 'hidden'} flex-col gap-1 lg:flex`}>
              {list.data.rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    aria-current={row.id === chatId ? 'page' : undefined}
                    onClick={() => open(row.id)}
                    className={`min-h-11 w-full truncate rounded-xl px-3 text-left text-base ${row.id === chatId ? 'bg-pink font-semibold text-pink-ink' : 'hover:bg-hover'}`}
                  >
                    {row.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>

        <section aria-label="The chat" className="flex min-w-0 flex-col gap-4">
          {chatId !== null && chat.isPending && <Loading what="the chat" />}
          {chatId !== null && chat.isError && (
            <Failed title="This chat could not be opened." error={chat.error} />
          )}
          {chatId !== null && chat.data !== undefined && (
            <Conversation
              title={chat.data.title}
              messages={chat.data.messages}
              onPutAway={async () => {
                await putAwayAssistantChat(chat.data.id);
                await client.invalidateQueries({ queryKey: ['assistant-chats'] });
                open(null);
              }}
            />
          )}
          {chatId === null && (
            <p className="rounded-2xl bg-nav p-4 text-lg text-nav-ink">
              Start with a question, or pick one of the ready-made starts below. Each answer says
              what it cost.
            </p>
          )}
          <Composer
            key={chatId ?? 'new'}
            usage={usage.data}
            chatId={chatId}
            onAnswered={async (id) => {
              await Promise.all([
                client.invalidateQueries({ queryKey: ['assistant-chat', id] }),
                client.invalidateQueries({ queryKey: ['assistant-chats'] }),
                client.invalidateQueries({ queryKey: ['assistant-usage'] }),
              ]);
              if (id !== chatId) open(id);
            }}
          />
        </section>
      </div>
    </div>
  );
}

function AddedList({
  added,
  onRemove,
}: {
  added: AssistantAdded[];
  onRemove?: (i: number) => void;
}) {
  if (added.length === 0) return null;
  return (
    <ul aria-label="Added to the question" className="flex flex-wrap gap-2">
      {added.map((a, i) => (
        <li
          key={`${a.kind}-${a.id}`}
          className="flex min-h-9 items-center gap-2 rounded-full border border-line bg-card px-3 text-base"
        >
          <FileText aria-hidden className="size-4" />
          <span>
            {a.kind === 'paper' ? `${a.title} · ${a.business}` : a.name}
            {a.kind === 'file' && a.state === 'no_words' && ' · no words could be read'}
          </span>
          {onRemove !== undefined && (
            <button
              type="button"
              aria-label={`Take out ${a.kind === 'paper' ? a.title : a.name}`}
              className="grid size-9 place-items-center rounded-full hover:bg-hover"
              onClick={() => onRemove(i)}
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Conversation({
  title,
  messages,
  onPutAway,
}: {
  title: string;
  messages: AssistantMessage[];
  onPutAway: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  // In braces: a browser whose scrolling answers with a promise must not have it taken for a clean-up
  // (23 Dec walk: the page stopped working after the first answer).
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-0 flex-1 truncate text-xl font-semibold">{title}</h2>
        <button type="button" className={plain} onClick={() => void onPutAway()}>
          Put this chat away
        </button>
      </div>
      <ol aria-label="Questions and answers" className="flex flex-col gap-4">
        {messages.map((m) =>
          m.speaker === 'person' ? (
            <li
              key={m.id}
              className="ml-auto flex max-w-[85%] flex-col gap-2 rounded-2xl bg-pink p-4"
            >
              <p className="sr-only">You asked:</p>
              <p className="whitespace-pre-wrap text-lg text-pink-ink">{m.text}</p>
              <AddedList added={m.added} />
            </li>
          ) : (
            <li
              key={m.id}
              className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs"
            >
              <p className="sr-only">The Assistant answered:</p>
              <Answer text={m.text} />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={`${plain} flex items-center gap-2`}
                  onClick={() => {
                    void navigator.clipboard?.writeText(m.text);
                    setCopied(m.id);
                  }}
                >
                  <Copy aria-hidden className="size-4" /> {copied === m.id ? '✓ Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  className={`${plain} flex items-center gap-2`}
                  onClick={() =>
                    void navigate('/write', { state: { fromAssistant: paperOf(m.text) } })
                  }
                >
                  <FileText aria-hidden className="size-4" /> Make this a Word paper
                </button>
                <span className="text-base text-muted">
                  {m.level === null ? '' : `${m.level[0]!.toUpperCase()}${m.level.slice(1)} · `}
                  about {rupees(m.costPaise)}
                </span>
              </div>
            </li>
          ),
        )}
      </ol>
      <div ref={end} />
    </>
  );
}

function Composer({
  usage,
  chatId,
  onAnswered,
}: {
  usage: AssistantUsage;
  chatId: string | null;
  onAnswered: (chatId: string) => Promise<void>;
}) {
  const levels = levelsOf(usage);
  const [text, setText] = useState('');
  const [model, setModel] = useState(levels[0]?.id ?? '');
  const [added, setAdded] = useState<AssistantAdded[]>([]);
  const [findingPaper, setFindingPaper] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const ask = useMutation({
    mutationFn: () =>
      askAssistant({
        ...(chatId === null ? {} : { chatId }),
        text: text.trim(),
        ...(model === '' ? {} : { model }),
        paperIds: added.filter((a) => a.kind === 'paper').map((a) => a.id),
        fileIds: added.filter((a) => a.kind === 'file').map((a) => a.id),
      }),
    onSuccess: async (done) => {
      setText('');
      setAdded([]);
      await onAnswered(done.chatId);
    },
  });
  const addFile = useMutation({
    mutationFn: addAssistantFile,
    onSuccess: (file) =>
      setAdded((now) => [
        ...now,
        { kind: 'file', id: file.id, name: file.name, chars: file.chars, state: file.state },
      ]),
  });
  const send = () => {
    if (text.trim() !== '' && !ask.isPending) ask.mutate();
  };

  return (
    <form
      aria-label="Ask the Assistant"
      className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-xs"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div role="group" aria-label="Ready-made starts" className="flex flex-wrap gap-2">
        {STARTERS.map((starter) => (
          <button
            key={starter.label}
            type="button"
            className="min-h-11 rounded-full border border-press-hover bg-nav px-4 text-base font-semibold text-nav-ink hover:bg-press"
            onClick={() => {
              setText(starter.text);
              box.current?.focus();
            }}
          >
            {starter.label}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Your question
        <textarea
          ref={box}
          className={`${field} min-h-32 py-2 font-normal`}
          value={text}
          maxLength={20_000}
          placeholder="Type in English or Telugu. Ctrl + Enter sends."
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              send();
            }
          }}
        />
      </label>
      <AddedList added={added} onRemove={(i) => setAdded((now) => now.filter((_, j) => j !== i))} />
      {findingPaper && (
        <PaperFinder
          onPick={(paper) => {
            setAdded((now) => (now.some((a) => a.id === paper.id) ? now : [...now, paper]));
            setFindingPaper(false);
          }}
          onClose={() => setFindingPaper(false)}
        />
      )}
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="button"
          className={`${plain} flex items-center gap-2`}
          disabled={added.length >= 5}
          onClick={() => setFindingPaper(true)}
        >
          <FileText aria-hidden className="size-5" /> Add a paper
        </button>
        <button
          type="button"
          className={`${plain} flex items-center gap-2`}
          disabled={added.length >= 5 || addFile.isPending}
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip aria-hidden className="size-5" />
          {addFile.isPending ? 'Reading the file…' : 'Add a file or photo'}
        </button>
        <input
          ref={fileInput}
          type="file"
          aria-label="A file or photo for the question"
          className="sr-only"
          tabIndex={-1}
          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,image/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) addFile.mutate(file);
          }}
        />
        {levels.length > 1 && (
          <label className="flex flex-col gap-1 text-base font-semibold">
            How careful
            <select
              className={field}
              value={model}
              onChange={(event) => setModel(event.target.value)}
            >
              {levels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.levelName} {m.cost}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="submit"
          className={`${strong} ml-auto flex items-center gap-2`}
          disabled={text.trim() === '' || ask.isPending}
        >
          <Send aria-hidden className="size-5" /> {ask.isPending ? 'Thinking…' : 'Ask'}
        </button>
      </div>
      {ask.isPending && (
        <p role="status" className="text-lg text-muted">
          The Assistant is thinking. A long letter can take half a minute.
        </p>
      )}
      <Said error={ask.error ?? addFile.error} />
      <p className="text-base text-muted">
        Only you see your chats. A paper of the Confidential room is not sent to the AI company.{' '}
        <Link to="/write" className="underline">
          Write a paper yourself
        </Link>
      </p>
    </form>
  );
}

/** Find a paper to add: the office's own search, within what the person may open. */
function PaperFinder({
  onPick,
  onClose,
}: {
  onPick: (paper: Extract<AssistantAdded, { kind: 'paper' }>) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const found = useQuery({
    queryKey: ['assistant-find', q],
    queryFn: () => fetchSearch(q, 1),
    enabled: q.length >= 2,
  });
  return (
    <div
      role="group"
      aria-label="Add a paper"
      className="flex flex-col gap-2 rounded-xl bg-paper p-3"
    >
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-base font-semibold">
          Find the paper
          <input
            className={field}
            value={typed}
            placeholder="Its title or words in it"
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                setQ(typed.trim());
              }
            }}
          />
        </label>
        <button type="button" className={`${plain} self-end`} onClick={() => setQ(typed.trim())}>
          Look for it
        </button>
        <button type="button" className={`${plain} self-end`} onClick={onClose}>
          Close
        </button>
      </div>
      {found.isFetching && <p className="text-base text-muted">Looking…</p>}
      <Said error={found.error} />
      {found.data !== undefined && found.data.rows.length === 0 && (
        <p className="text-base text-muted">No paper open to you has those words.</p>
      )}
      {found.data !== undefined && found.data.rows.length > 0 && (
        <ul aria-label="Papers found" className="flex flex-col gap-1">
          {found.data.rows.slice(0, 8).map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className="min-h-11 w-full rounded-xl px-3 text-left text-base hover:bg-hover"
                onClick={() =>
                  onPick({
                    kind: 'paper',
                    id: row.id,
                    title: row.title,
                    business: row.business.code,
                    matter: row.matter.title,
                  })
                }
              >
                <b>{row.title}</b> · {row.business.code} · {row.matter.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

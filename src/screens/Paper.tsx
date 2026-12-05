import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useEffect, useState, type MouseEvent } from 'react';
import {
  askAiToRewrite,
  changeParagraph,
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

export function PaperDesk({
  paper,
  canEdit,
  onChanged,
}: {
  paper: PaperCard;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const [view, setView] = useState<View>('inside');
  const preview = useQuery({
    queryKey: ['preview', paper.id, paper.versions[0]?.n ?? 0],
    queryFn: () => fetchPreview(paper.id),
  });
  const kind = preview.data?.kind;
  const editable = canEdit && paper.room === 'working' && paper.ext.toLowerCase() === 'docx';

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

      <div className="mt-4 flex flex-wrap items-start gap-5">
        <div className="min-w-0 flex-[999_1_560px]">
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
            <OutsideSheet paragraphs={preview.data.paragraphs} />
          ) : (
            <InsideSheet
              paperId={paper.id}
              paragraphs={preview.data.paragraphs}
              editable={editable}
              onChanged={onChanged}
            />
          )}
        </div>
        <FileHistory id={paper.id} key={paper.versions[0]?.n ?? 0} />
      </div>
    </section>
  );
}

function OutsideSheet({ paragraphs }: { paragraphs: PreviewParagraph[] }) {
  return (
    <article
      aria-label="The paper as it goes out"
      className="rounded-sm border border-ruled bg-white px-6 py-8 text-lg leading-relaxed text-pen shadow-sm sm:px-12"
    >
      {paragraphs
        .filter((each) => each.status !== 'removed')
        .map((each, i) => (
          <p key={i} className="mb-4 whitespace-pre-wrap">
            {each.runs
              .filter((run) => run.change !== 'removed')
              .map((run) => run.text)
              .join('')}
          </p>
        ))}
      <p className="mt-6 border-t border-ruled pt-3 text-base text-pencil">
        This is what leaves the office: no tag, no name, no version number. Printing and mailing
        start from it.
      </p>
    </article>
  );
}

type Tool = { index: number; kind: 'change' | 'add' | 'ai' } | null;

function InsideSheet({
  paperId,
  paragraphs,
  editable,
  onChanged,
}: {
  paperId: string;
  paragraphs: PreviewParagraph[];
  editable: boolean;
  onChanged: () => void;
}) {
  const [tool, setTool] = useState<Tool>(null);
  const open = (index: number | null, kind: 'change' | 'add' | 'ai') => (event?: MouseEvent) => {
    if (index === null || !editable) return;
    event?.preventDefault();
    setTool({ index, kind });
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
            <div className="min-w-0">
              <p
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
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-base lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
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
        {editable && ' Right-click a paragraph to ask the AI.'}
      </p>
    </article>
  );
}

function ParagraphTool({
  paperId,
  paragraph,
  kind,
  onClose,
  onChanged,
}: {
  paperId: string;
  paragraph: PreviewParagraph;
  kind: 'change' | 'add' | 'ai';
  onClose: () => void;
  onChanged: () => void;
}) {
  const index = paragraph.index ?? 0;
  const [words, setWords] = useState(kind === 'change' ? paragraph.text : '');
  const [ask, setAsk] = useState('');
  const save = useMutation({
    mutationFn: (body: { op: 'replace' | 'add' | 'remove'; text?: string; viaAi?: boolean }) =>
      changeParagraph(paperId, { index, expected: paragraph.text, ...body }),
    onSuccess: onChanged,
  });
  const ai = useMutation({ mutationFn: () => askAiToRewrite(paperId, paragraph.text, ask) });

  const box = 'w-full rounded-lg border-2 border-pen bg-white p-3 text-lg text-pen';
  const go = 'min-h-11 rounded-md bg-stamp px-4 font-bold text-sheet disabled:opacity-60';
  const quiet = 'min-h-11 rounded-md border-2 border-pen px-4 font-bold';

  return (
    <div className="mt-2 flex flex-col gap-3 rounded-lg border border-ruled bg-white p-3">
      {kind === 'ai' ? (
        <>
          <label className="flex flex-col gap-1 text-base font-semibold">
            What should the AI do with this paragraph?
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
                    save.mutate({ op: 'replace', text: ai.data.suggestion, viaAi: true })
                  }
                >
                  Replace the paragraph
                </button>
                <button
                  type="button"
                  className={quiet}
                  disabled={save.isPending}
                  onClick={() => save.mutate({ op: 'add', text: ai.data.suggestion, viaAi: true })}
                >
                  Add it below
                </button>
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

import { EyeOff, Folder, Lock, Tag } from 'lucide-react';
import type { Paper, Revision } from '../api';

/**
 * The marks that say what state a paper is in. Each says it in words; the colour and the shape only
 * repeat it. Pencil is a draft. The stamp is a final. Ink, plain, is a paper kept as it came.
 */
export function StateMark({ paper }: { paper: Pick<Paper, 'status' | 'currentRevision'> }) {
  if (paper.status === 'final' && paper.currentRevision !== null) {
    return <span className="stamp text-base">Final · Rev {paper.currentRevision}</span>;
  }
  if (paper.status === 'draft') return <span className="pencil text-base">Draft</span>;
  const words = { record: 'Kept as it came', reference: 'Reference', legacy: 'Old file' } as const;
  return (
    <span className="inline-block rounded-md border-2 border-ink px-2 py-0.5 text-base font-semibold whitespace-nowrap">
      {words[paper.status as keyof typeof words] ?? paper.status}
    </span>
  );
}

/** Flag shown on Library AI-saved notes until a person marks them Checked. */
export function ResearchCheckMark({ checked, room }: { checked: boolean; room: string }) {
  if (room !== 'library' || checked) return null;
  return (
    <span className="inline-block rounded-md bg-amber-tint px-2.5 py-0.5 text-base font-bold whitespace-nowrap text-amber">
      Unchecked AI research
    </span>
  );
}

/** The mark of one stamped copy: the current final, one that a newer one replaced, or one withdrawn. */
export function RevisionMark({
  revision,
}: {
  revision: Pick<Revision, 'label' | 'current' | 'withdrawn'>;
}) {
  if (revision.withdrawn !== null) {
    return <span className="stamp stamp--withdrawn text-base">Rev {revision.label}</span>;
  }
  return (
    <span className={`stamp text-base ${revision.current ? '' : 'stamp--old'}`}>
      Rev {revision.label}
    </span>
  );
}

export const revisionWords = (revision: Pick<Revision, 'current' | 'superseded' | 'withdrawn'>) =>
  revision.withdrawn !== null
    ? 'Withdrawn'
    : revision.current
      ? 'The current final'
      : revision.superseded
        ? 'Superseded: a newer final replaced it'
        : '';

/** Said beside a Business that only the people named may open. */
export const Limited = () => (
  <span className="inline-flex items-center gap-1 rounded-md bg-amber-tint px-2 py-0.5 text-base font-semibold text-amber">
    <Lock className="size-4" aria-hidden="true" />
    Named people only
  </span>
);

/** Said beside something only the person looking at it can see. */
export const OnlyYou = () => (
  <span className="inline-flex items-center gap-1 rounded-md bg-blue-tint px-2 py-0.5 text-base font-semibold text-blue">
    <EyeOff className="size-4" aria-hidden="true" />
    Only you see this
  </span>
);

const ROOM_WORDS: Record<string, string> = {
  working: 'Working',
  records: 'Records',
  library: 'Library',
  confidential: 'Confidential',
  legacy: 'Old files',
};
export const roomWords = (room: string): string => ROOM_WORDS[room] ?? room;

/**
 * What a found paper is, as badges you can pick out at a glance (22 Dec, Sri): its Business, its
 * subfolder (the Matter), its room, its state, then its tags (kind, party, reference). Each badge is a
 * word; the colour only helps.
 */
export function PaperBadges(props: {
  business: string;
  matter?: string | undefined;
  room: string;
  status?: string | undefined;
  revision?: string | null | undefined;
  tags: readonly (string | null | undefined)[];
}) {
  const pill = 'inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-sm font-semibold';
  const state =
    props.status === 'final' && props.revision != null
      ? { words: `Final · Rev ${props.revision}`, tone: 'bg-mint text-mint-ink' }
      : props.status === 'draft'
        ? { words: 'Draft', tone: 'bg-pink text-pink-ink' }
        : props.status !== undefined
          ? {
              words:
                (
                  {
                    record: 'Kept as it came',
                    reference: 'Reference',
                    legacy: 'Old file',
                  } as Record<string, string>
                )[props.status] ?? props.status,
              tone: 'bg-paper text-ink border border-line',
            }
          : null;
  // Each tag once: a party that is also the kind of paper is not shown twice.
  const tags = [
    ...new Set(
      props.tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim() !== ''),
    ),
  ];
  return (
    <ul aria-label="About this paper" className="flex flex-wrap items-center gap-1.5">
      <li className={`${pill} bg-nav font-mono text-press-ink`}>{props.business}</li>
      {props.matter !== undefined && (
        <li className={`${pill} border border-line bg-card text-ink`}>
          <Folder aria-hidden="true" className="size-3.5 shrink-0" />
          {props.matter}
        </li>
      )}
      <li
        className={`${pill} ${props.room === 'confidential' ? 'bg-red-tint text-red' : 'bg-paper text-ink'}`}
      >
        {roomWords(props.room)}
      </li>
      {state !== null && <li className={`${pill} ${state.tone}`}>{state.words}</li>}
      {tags.map((tag) => (
        <li key={tag} className={`${pill} border border-edge bg-card font-medium text-muted`}>
          <Tag aria-hidden="true" className="size-3.5 shrink-0" />
          {tag}
        </li>
      ))}
    </ul>
  );
}

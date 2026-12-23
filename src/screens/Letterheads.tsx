import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp } from 'lucide-react';
import { useState } from 'react';
import { addLetterhead, fetchKeptLetterheads, noSignal, retireLetterhead } from '../api';
import { officeTime } from '../time';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

/**
 * The office's letterheads (Batch 17). Each is a Word file with the page, margins, header, logo and
 * footer of one letterhead. A paragraph that says {{letter}} marks where the letter goes; without it,
 * the letter follows what the letterhead's body holds. A letterhead is retired, never deleted.
 */
export function LetterheadsScreen() {
  const client = useQueryClient();
  const kept = useQuery({ queryKey: ['letterheads', 'kept'], queryFn: fetchKeptLetterheads });
  const again = () => void client.invalidateQueries({ queryKey: ['letterheads'] });
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const add = useMutation({
    mutationFn: () => addLetterhead(name.trim(), file as File),
    onSuccess: () => {
      setName('');
      setFile(null);
      again();
    },
  });
  const retire = useMutation({ mutationFn: retireLetterhead, onSuccess: again });

  return (
    <>
      <h1 className="text-4xl font-bold">Letterheads</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        A paper downloaded on a letterhead takes its page, margins, header, logo and footer. Make
        each one in Word; type {'{{letter}}'} on its own line where the letter should go.
      </p>
      <div className="mt-6 max-w-2xl">
        <Card title="Add a letterhead">
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Its name
            <input
              className={field}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sunrise Educational Trust"
            />
          </label>
          <label className={`${plain} flex cursor-pointer items-center justify-center gap-3`}>
            <FileUp className="size-6" aria-hidden="true" />
            {file === null ? 'Choose the Word file' : file.name}
            <input
              type="file"
              accept=".docx"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            type="button"
            className={strong}
            disabled={name.trim().length < 2 || file === null || add.isPending}
            onClick={() => add.mutate()}
          >
            {add.isPending ? 'Adding…' : 'Add the letterhead'}
          </button>
          <Said error={add.error} />
        </Card>
      </div>

      <h2 className="mt-8 text-2xl">The letterheads</h2>
      {kept.isPending ? (
        <Loading what="the letterheads" />
      ) : kept.isError ? (
        noSignal(kept.error) ? (
          <NoSignal onRetry={() => void kept.refetch()} />
        ) : (
          <Failed
            title="The letterheads could not be loaded."
            onRetry={() => void kept.refetch()}
            error={kept.error}
          />
        )
      ) : kept.data.length === 0 ? (
        <Empty
          title="No letterhead has been added yet."
          hint="Papers download plain until one is added."
        />
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {kept.data.map((each) => (
            <li
              key={each.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3"
            >
              <span className="min-w-0 flex-1 text-lg">
                <b>{each.name}</b>
                <span className="text-muted">
                  {' · added '}
                  {officeTime(each.addedAt)}
                  {each.retiredAt ? ` · retired ${officeTime(each.retiredAt)}` : ''}
                </span>
              </span>
              {!each.retiredAt && (
                <button
                  type="button"
                  className={plain}
                  disabled={retire.isPending}
                  onClick={() => retire.mutate(each.id)}
                >
                  Retire it
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Said error={retire.error} />
    </>
  );
}

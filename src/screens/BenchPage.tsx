import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  benchSaveOverWorking,
  benchSaveToInbox,
  fetchBench,
  lookInVault,
  setBenchClock,
} from '../api';
import { session } from '../session';
import { officeTime } from '../time';
import { Card, field, plain, Said, strong } from '../ui/words';

/**
 * The test bench, for development only. It plays what the app cannot have on a laptop: the shared
 * Microsoft account, where Word and Excel save without telling the app, and a clock that can be moved.
 * It is loaded only in development, and a production build does not contain it.
 */
export default function BenchPage() {
  const client = useQueryClient();
  const [params] = useSearchParams();
  const bench = useQuery({ queryKey: ['bench'], queryFn: fetchBench });
  const [at, setAt] = useState('');
  const [name, setName] = useState('Letter typed in Word.docx');
  const [text, setText] = useState(
    'Dear Sir, this was typed in Word and saved in the shared account.',
  );
  const [paper, setPaper] = useState(params.get('paper') ?? '');
  const [edit, setEdit] = useState('The same letter, with a paragraph changed in Word.');
  const everything = () => void client.invalidateQueries();

  const clock = useMutation({
    mutationFn: (to: string | null) => setBenchClock(to),
    onSuccess: (answer) => {
      // Moving the clock signs nobody out: the bench hands back a pass by the new time.
      session.renew(answer.pass);
      everything();
    },
  });
  const toInbox = useMutation({
    mutationFn: async () => {
      await benchSaveToInbox(name, text);
      return lookInVault();
    },
    onSuccess: everything,
  });
  const overWorking = useMutation({
    mutationFn: async () => {
      await benchSaveOverWorking(paper, edit);
      return lookInVault();
    },
    onSuccess: everything,
  });

  return (
    <>
      <p className="inline-block rounded-full bg-amber-tint px-4 py-1 text-base font-semibold text-amber">
        Development only
      </p>
      <h1 className="mt-3 font-display text-4xl">Test bench</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        The bench plays the shared Microsoft account and the clock. Nothing here ships.
      </p>

      <div className="mt-6 grid max-w-5xl gap-5 lg:grid-cols-2">
        <Card title="The clock">
          <p className="text-lg">
            {bench.data === undefined
              ? 'Reading the clock…'
              : bench.data.clock.standsAt === null
                ? `It runs: ${officeTime(bench.data.clock.now)}`
                : `It stands at ${officeTime(bench.data.clock.standsAt)}`}
          </p>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Stand the clock at (India time)
            <input
              type="datetime-local"
              className={field}
              value={at}
              onChange={(event) => setAt(event.target.value)}
            />
          </label>
          <Said error={clock.error} />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={strong}
              disabled={clock.isPending || at === ''}
              onClick={() => clock.mutate(`${at}:00+05:30`)}
            >
              Set the clock
            </button>
            <button
              type="button"
              className={plain}
              disabled={clock.isPending}
              onClick={() => clock.mutate(null)}
            >
              Let it run again
            </button>
          </div>
        </Card>

        <Card title="Save a file from Word into the shared account">
          <p className="text-base text-muted">
            As if someone opened Word first, by habit, and saved into the Inbox folder. Nobody is
            signed in to the app when that happens.
          </p>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            File name
            <input
              className={field}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            What it says
            <textarea
              className={`${field} py-3`}
              rows={3}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <Said error={toInbox.error} />
          {toInbox.isSuccess && (
            <p role="status" className="text-lg font-semibold text-green">
              Saved, and the app has looked: {toInbox.data.arrived} new in the Inbox.
            </p>
          )}
          <button
            type="button"
            className={strong}
            disabled={toInbox.isPending}
            onClick={() => toInbox.mutate()}
          >
            Save it, then look
          </button>
        </Card>

        <Card title="Save over a working paper, as Word would">
          <p className="text-base text-muted">
            As if someone edited the working file in Word and pressed Save. Open a working paper and
            copy the last part of its address here.
          </p>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            The paper (its id)
            <input
              className={`${field} font-mono`}
              value={paper}
              onChange={(event) => setPaper(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            What it says now
            <textarea
              className={`${field} py-3`}
              rows={3}
              value={edit}
              onChange={(event) => setEdit(event.target.value)}
            />
          </label>
          <Said error={overWorking.error} />
          {overWorking.isSuccess && (
            <p role="status" className="text-lg font-semibold text-green">
              Saved, and the app has looked: {overWorking.data.versions} new version.
            </p>
          )}
          <button
            type="button"
            className={strong}
            disabled={overWorking.isPending || paper.trim() === ''}
            onClick={() => overWorking.mutate()}
          >
            Save it, then look
          </button>
        </Card>
      </div>
    </>
  );
}

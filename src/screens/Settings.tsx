import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { changeOfficeSetting, fetchSettings, noSignal, type OfficeSetting } from '../api';
import { Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, Said, strong } from '../ui/words';

/**
 * Admin → Settings (law 10): every limit and choice the office's rules use. A change holds from now
 * and is written in the history; the old value is kept beside it.
 */
export function SettingsScreen() {
  const now = useQuery({ queryKey: ['settings'], queryFn: fetchSettings });
  if (now.isPending) return <Loading page what="the settings" />;
  if (now.isError) {
    return noSignal(now.error) ? (
      <NoSignal page onRetry={() => void now.refetch()} />
    ) : (
      <Failed
        page
        title="The settings could not be read."
        onRetry={() => void now.refetch()}
        error={now.error}
      />
    );
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-4xl font-bold">Settings</h1>
      <p className="text-lg text-muted">
        The limits and choices the office&rsquo;s rules use. A change holds from now on and is
        written in the history.
      </p>
      {now.data.map((setting) => (
        <SettingCard key={setting.key} setting={setting} />
      ))}
    </div>
  );
}

function SettingCard({ setting }: { setting: OfficeSetting }) {
  const client = useQueryClient();
  const [typed, setTyped] = useState(String(setting.value));
  const save = useMutation({
    mutationFn: (value: number | boolean) => changeOfficeSetting(setting.key, value),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['settings'] }),
  });
  const usual = setting.kind === 'yes-no' ? (setting.usual ? 'yes' : 'no') : String(setting.usual);
  return (
    <Card title={setting.label}>
      {setting.kind === 'yes-no' ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-lg font-semibold">Now: {setting.value ? 'Yes' : 'No'}</p>
          <button
            type="button"
            role="switch"
            aria-checked={setting.value === true}
            aria-label={`${setting.label}: ${setting.value ? 'yes' : 'no'}`}
            className={strong}
            disabled={save.isPending}
            onClick={() => save.mutate(!setting.value)}
          >
            {setting.value ? 'Change to no' : 'Change to yes'}
          </button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(Number(typed));
          }}
        >
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Value
            <input
              className={`${field} w-32`}
              type="number"
              inputMode="numeric"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className={strong}
            disabled={save.isPending || typed.trim() === '' || Number(typed) === setting.value}
          >
            Save
          </button>
        </form>
      )}
      <p className="text-base text-muted">
        {setting.set ? `Set by the office. Usually ${usual}.` : `The usual value (${usual}).`}
      </p>
      <Said error={save.error} />
    </Card>
  );
}

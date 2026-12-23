import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  fetchAiApps,
  fetchAiCalls,
  noSignal,
  saveAiApp,
  sentenceOf,
  setMyAiConnection,
  switchAiConnection,
  type Me,
} from '../api';
import { officeTime } from '../time';
import { useCan } from '../ui/role';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

/**
 * AI doors screen: shows the office's MCP endpoint, admin-approved AI clients, personal connect/switch
 * controls, admin kill-switch controls, and the append-only call audit log.
 */
export function AiConnectionsScreen({ me }: { me: Me }) {
  const can = useCan(me);
  const client = useQueryClient();
  const [clientKey, setClientKey] = useState('');
  const [name, setName] = useState('');

  const apps = useQuery({ queryKey: ['ai-apps'], queryFn: fetchAiApps });
  const calls = useQuery({ queryKey: ['ai-calls'], queryFn: fetchAiCalls });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['ai-apps'] });
    void client.invalidateQueries({ queryKey: ['ai-calls'] });
  };

  const addApp = useMutation({
    mutationFn: () => saveAiApp({ clientKey, name, enabled: true }),
    onSuccess: () => {
      setClientKey('');
      setName('');
      refresh();
    },
  });

  const toggleApp = useMutation({
    mutationFn: (app: { clientKey: string; name: string; enabled: boolean }) => saveAiApp(app),
    onSuccess: refresh,
  });

  const connectMine = useMutation({
    mutationFn: ({ appId, active }: { appId: string; active: boolean }) =>
      setMyAiConnection(appId, active),
    onSuccess: refresh,
  });

  const adminSwitch = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => switchAiConnection(id, active),
    onSuccess: refresh,
  });

  return (
    <>
      <h1 className="text-4xl font-bold">AI apps</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        The outside AI apps the office allows, such as Claude, and what each asked. They may only
        find and read papers: never the Confidential room, and they never stamp, delete, send or
        change a role.
      </p>

      {apps.isPending && <Loading what="AI apps and connections" />}
      {apps.isError &&
        (noSignal(apps.error) ? (
          <NoSignal onRetry={() => void apps.refetch()} />
        ) : (
          <Failed
            title="AI connections could not be loaded."
            hint={sentenceOf(apps.error)}
            onRetry={() => void apps.refetch()}
            error={apps.error}
          />
        ))}

      {apps.data !== undefined && (
        <div className="mt-6 grid max-w-5xl gap-5 lg:grid-cols-2">
          <Card title="Approved AI tools">
            {apps.data.apps.length === 0 ? (
              <p className="text-lg text-muted">
                No external AI tools have been approved by the Admin yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {apps.data.apps.map((app) => {
                  const mine = apps.data.connections.find(
                    (c) => c.appId === app.id && c.user.id === me.person.id,
                  );
                  return (
                    <li
                      key={app.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3"
                    >
                      <div>
                        <p className="text-xl font-bold">{app.name}</p>
                        <p className="font-mono text-sm text-muted">
                          {app.clientKey} · {app.enabled ? 'Allowed by Admin' : 'Disabled by Admin'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {can('office.ai.connect') && app.enabled && (
                          <button
                            type="button"
                            className={mine?.active ? plain : strong}
                            disabled={connectMine.isPending}
                            onClick={() =>
                              connectMine.mutate({
                                appId: app.id,
                                active: !(mine?.active ?? false),
                              })
                            }
                          >
                            {mine?.active ? 'Switch mine off' : 'Connect my account'}
                          </button>
                        )}
                        {can('office.ai.manage') && (
                          <button
                            type="button"
                            className={plain}
                            disabled={toggleApp.isPending}
                            onClick={() =>
                              toggleApp.mutate({
                                clientKey: app.clientKey,
                                name: app.name,
                                enabled: !app.enabled,
                              })
                            }
                          >
                            {app.enabled ? 'Disable tool' : 'Enable tool'}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <Said error={connectMine.error ?? toggleApp.error} />
          </Card>

          {can('office.ai.manage') && (
            <Card title="Approve an AI tool">
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  addApp.mutate();
                }}
              >
                <label className="flex flex-col gap-1 text-lg font-semibold">
                  Tool identifier (letters, digits, hyphen)
                  <input
                    required
                    className={`${field} font-mono`}
                    placeholder="claude-desktop"
                    value={clientKey}
                    onChange={(event) => setClientKey(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-lg font-semibold">
                  Display name
                  <input
                    required
                    className={field}
                    placeholder="Claude Desktop"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <Said error={addApp.error} />
                <button
                  type="submit"
                  className={strong}
                  disabled={addApp.isPending || clientKey.trim() === '' || name.trim() === ''}
                >
                  {addApp.isPending ? 'Saving…' : 'Approve tool'}
                </button>
              </form>
            </Card>
          )}
        </div>
      )}

      {apps.data !== undefined && apps.data.connections.length > 0 && (
        <section aria-label="Active and past AI connections" className="mt-8">
          <h2 className="text-2xl font-bold">Connections</h2>
          <ul className="mt-3 flex max-w-5xl flex-col gap-3">
            {apps.data.connections.map((conn) => {
              const app = apps.data.apps.find((a) => a.id === conn.appId);
              return (
                <li
                  key={conn.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-5 py-3"
                >
                  <div>
                    <p className="text-lg font-bold">
                      {conn.user.name ?? 'Staff'} — {app?.name ?? 'AI tool'}
                    </p>
                    <span
                      className={`inline-block rounded-md px-2 py-0.5 text-sm font-bold whitespace-nowrap ${
                        conn.active ? 'bg-green-tint text-green' : 'bg-red-tint text-red'
                      }`}
                    >
                      {conn.active ? 'Connected' : 'Switched off'}
                    </span>
                  </div>
                  {can('office.ai.manage') && (
                    <button
                      type="button"
                      className={plain}
                      disabled={adminSwitch.isPending}
                      onClick={() => adminSwitch.mutate({ id: conn.id, active: !conn.active })}
                    >
                      {conn.active ? 'Switch off' : 'Restore'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Recent AI tool calls" className="mt-8">
        <h2 className="text-2xl font-bold">Recent AI tool calls</h2>
        {calls.isPending && <Loading what="the call log" />}
        {calls.data !== undefined && calls.data.rows.length === 0 && (
          <Empty
            title="No AI calls yet."
            hint="Every question an AI app asks is written down here."
          />
        )}
        {calls.data !== undefined && calls.data.rows.length > 0 && (
          <ul className="mt-3 flex max-w-5xl flex-col gap-2">
            {calls.data.rows.map((call) => (
              <li
                key={call.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 text-base"
              >
                <div>
                  <span className="font-mono font-bold">{call.toolName}</span> ·{' '}
                  <span className="font-semibold">{call.user.name ?? 'Staff'}</span>
                  {call.summary !== '' && ` · ${call.summary}`} · {officeTime(call.createdAt)}
                </div>
                <span
                  className={`inline-block rounded-md px-2 py-0.5 text-sm font-bold whitespace-nowrap ${
                    call.allowed ? 'bg-green-tint text-green' : 'bg-red-tint text-red'
                  }`}
                >
                  {call.allowed ? 'Allowed' : 'Blocked'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

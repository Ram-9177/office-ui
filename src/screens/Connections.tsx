import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  fetchConnections,
  findSite,
  noSignal,
  pickLibrary,
  saveAi,
  saveFlow,
  addMailAccount,
  fetchMailAccounts,
  switchMailAccount,
  testMailAccount,
  saveMicrosoft,
  switchConnection,
  testConnection,
  type AiProviderKey,
  type Connection,
  type ConnectionKind,
  type Connections,
  type Library,
  fetchFilesReading,
  type FilesReading,
} from '../api';
import { officeDay, officeTime } from '../time';
import { Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, indian, plain, Said, sizeWords, strong } from '../ui/words';
import { SecretInput } from '../ui/SecretInput';

/**
 * Admin → Connections (Batch 16). Like the Claude console: paste a key, test it, switch it on or off.
 * A pasted key is never shown again: only its last four letters and when it was pasted. The server
 * decides everything; the screen shows what it says.
 */
export function ConnectionsScreen() {
  const now = useQuery({ queryKey: ['connections'], queryFn: fetchConnections });
  if (now.isPending) return <Loading page what="the connections" />;
  if (now.isError) {
    return noSignal(now.error) ? (
      <NoSignal page onRetry={() => void now.refetch()} />
    ) : (
      <Failed
        page
        title="The connections could not be read."
        onRetry={() => void now.refetch()}
        error={now.error}
      />
    );
  }
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-4xl font-bold">Connections</h1>
      <p className="text-lg text-muted">
        Paste a key, test it, then switch it on. A key you paste is never shown again: only its last
        four letters. To change it, paste a new one.
      </p>
      <MicrosoftCard connections={now.data} />
      <ReadingCard />
      <AiCard connections={now.data} />
      {now.data.flow !== undefined && <FlowCard connection={now.data.flow} />}
      <MoreMicrosoftCard />
    </div>
  );
}

/**
 * Batch 37 (Sri: 300 GB to bring in): how far the server is in reading the words of the files, about how
 * long is left, and how full the OneDrive is. The pace is the admin's setting "seconds of each minute".
 */
export function ReadingCard() {
  const reading = useQuery({
    queryKey: ['files-reading'],
    queryFn: fetchFilesReading,
    refetchInterval: 60_000,
  });
  return (
    <Card title="Reading the files, so they can be searched">
      {reading.isPending && <Loading what="how far the reading is" />}
      <Said error={reading.error} />
      {reading.data !== undefined && <ReadingWords reading={reading.data} />}
    </Card>
  );
}

function ReadingWords({ reading }: { reading: FilesReading }) {
  const { total, read, noWords, tooBig, waiting } = reading.papers;
  const done = total === 0 ? 100 : Math.round(((total - waiting) / total) * 100);
  const left =
    waiting === 0
      ? 'Every file is read.'
      : reading.minutesLeft === null
        ? `${indian(waiting)} files wait. Nothing was read in the last hour: is Microsoft 365 connected?`
        : `${indian(waiting)} files wait: about ${timeLeft(reading.minutesLeft)} at the pace of the last hour (${indian(reading.readLastHour)} an hour).`;
  return (
    <>
      <p className="text-lg">
        <b>{indian(read)}</b> of {indian(total)} files read ({done}%). {left}
      </p>
      <div
        role="meter"
        aria-label="Share of the files read"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={done}
        className="h-2 w-full overflow-hidden rounded-full bg-paper ring-1 ring-line"
      >
        <div className="h-full bg-mint-ink" style={{ width: `${done}%` }} />
      </div>
      {(noWords > 0 || tooBig > 0) && (
        <p className="text-base text-muted">
          {noWords > 0 &&
            `${indian(noWords)} have no words to read (a photo with no writing, or a kind of file with no reader here). `}
          {tooBig > 0 &&
            `${indian(tooBig)} are too big to read (over 25 MB): found by their name and tags only.`}
        </p>
      )}
      <p className="text-lg">
        {reading.space === null
          ? 'OneDrive space: not known here (the practice vault has no limit).'
          : `OneDrive: ${sizeWords(reading.space.usedBytes)} used of ${sizeWords(reading.space.totalBytes)} (${Math.round((reading.space.usedBytes / reading.space.totalBytes) * 100)}%). Every version the app saves counts in it.`}
      </p>
      <p className="text-base text-muted">
        To read faster, raise "seconds of each minute" in Admin → Settings. The server stays quick
        for people either way.
      </p>
    </>
  );
}

/** About how long, in words: "40 minutes", "6 hours", "3 days". */
export function timeLeft(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, minutes)} minutes`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} hours`;
  return `${Math.round(minutes / 1440)} days`;
}

function useSaved() {
  const client = useQueryClient();
  return (saved: Connection) =>
    client.setQueryData<Connections>(['connections'], (before) =>
      before === undefined ? before : { ...before, [saved.kind]: saved },
    );
}

/** Where a connection stands, in words: never a colour alone. */
function Status({ connection }: { connection: Connection }) {
  const { check, enabled } = connection;
  const state = enabled ? 'On' : 'Off';
  const tested =
    check === null
      ? 'Not tested since the last change.'
      : `${check.ok ? 'Test passed' : 'Test failed'} at ${officeTime(check.at)}: ${check.message ?? ''}`;
  return (
    <div
      className={`rounded-xl px-4 py-3 text-lg ${enabled ? 'bg-green-tint' : 'bg-paper'}`}
      aria-live="polite"
    >
      <p className="font-semibold">{state}</p>
      <p className={check !== null && !check.ok ? 'font-semibold text-red' : ''}>{tested}</p>
    </div>
  );
}

function KeyLine({ connection, what }: { connection: Connection; what: string }) {
  const { key } = connection;
  if (!key.set) return <p className="text-lg text-muted">No {what} pasted yet.</p>;
  return (
    <div className="text-lg">
      <p>
        {what[0]?.toUpperCase()}
        {what.slice(1)} pasted{key.setAt === null ? '' : ` on ${officeTime(key.setAt)}`}: ••••
        {key.hint ?? ''}
      </p>
      {!key.opens && (
        <p className="font-semibold text-red">
          This server cannot open the {what}. Paste it again.
        </p>
      )}
      {key.expiresOn !== null && (
        <p
          className={
            key.daysLeft !== null && key.daysLeft <= 30 ? 'font-semibold text-red' : 'text-muted'
          }
        >
          {key.daysLeft !== null && key.daysLeft < 0
            ? `It expired on ${officeDay(key.expiresOn)}. Make a new one in Microsoft and paste it here.`
            : key.daysLeft !== null && key.daysLeft <= 30
              ? `It expires on ${officeDay(key.expiresOn)}, in ${key.daysLeft} days. Make a new one in Microsoft and paste it here before then.`
              : `It expires on ${officeDay(key.expiresOn)}.`}
        </p>
      )}
    </div>
  );
}

/** Test and the on/off switch: the same two controls on every card. */
function TestAndSwitch({ connection }: { connection: Connection }) {
  const saved = useSaved();
  const test = useMutation({
    mutationFn: () => testConnection(connection.kind),
    onSuccess: saved,
  });
  const flip = useMutation({
    mutationFn: (on: boolean) => switchConnection(connection.kind, on),
    onSuccess: saved,
  });
  const name =
    connection.kind === 'microsoft'
      ? 'Microsoft 365'
      : connection.kind === 'flow'
        ? 'Mail through Power Automate'
        : 'AI inside the app';
  return (
    <>
      <Status connection={connection} />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={plain}
          disabled={test.isPending}
          onClick={() => test.mutate()}
        >
          {test.isPending ? 'Testing…' : 'Test the connection'}
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={connection.enabled}
          aria-label={`${name}: ${connection.enabled ? 'on' : 'off'}`}
          className={connection.enabled ? plain : strong}
          disabled={flip.isPending}
          onClick={() => flip.mutate(!connection.enabled)}
        >
          {connection.enabled ? 'Switch off' : 'Switch on'}
        </button>
      </div>
      <Said error={test.error ?? flip.error} />
    </>
  );
}

function MicrosoftCard({ connections }: { connections: Connections }) {
  const connection = connections.microsoft;
  const saved = useSaved();
  const [tenantId, setTenantId] = useState(connection.settings.tenantId ?? '');
  const [clientId, setClientId] = useState(connection.settings.clientId ?? '');
  const [secret, setSecret] = useState('');
  const [expiresOn, setExpiresOn] = useState(connection.key.expiresOn ?? '');
  const [siteUrl, setSiteUrl] = useState(connection.settings.siteUrl ?? '');
  const [libraries, setLibraries] = useState<Library[]>([]);

  const save = useMutation({
    mutationFn: () =>
      saveMicrosoft({
        tenantId: tenantId.trim(),
        clientId: clientId.trim(),
        ...(secret.trim() === '' ? {} : { clientSecret: secret.trim() }),
        ...(expiresOn === '' ? {} : { secretExpiresOn: expiresOn }),
      }),
    onSuccess: (done) => {
      setSecret('');
      saved(done);
    },
  });
  const site = useMutation({
    mutationFn: () => findSite(siteUrl.trim()),
    onSuccess: (found) => {
      setLibraries(found.libraries);
      saved(found.connection);
    },
  });
  const library = useMutation({ mutationFn: pickLibrary, onSuccess: saved });

  const changed =
    tenantId.trim() !== (connection.settings.tenantId ?? '') ||
    clientId.trim() !== (connection.settings.clientId ?? '') ||
    secret.trim() !== '' ||
    expiresOn !== (connection.key.expiresOn ?? '');

  return (
    <Card title="Microsoft 365">
      <p className="text-lg text-muted">
        Where the office&rsquo;s files live. The values come from the app registered in Microsoft
        Entra (the Microsoft setup page says where to find each).
      </p>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Tenant id
        <input
          className={`${field} font-mono`}
          value={tenantId}
          autoComplete="off"
          onChange={(event) => setTenantId(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Client id
        <input
          className={`${field} font-mono`}
          value={clientId}
          autoComplete="off"
          onChange={(event) => setClientId(event.target.value)}
        />
      </label>
      <KeyLine connection={connection} what="client secret" />
      <SecretInput
        label={connection.key.set ? 'Paste a new client secret' : 'Client secret'}
        what="client secret"
        className={`${field} font-mono`}
        autoComplete="off"
        placeholder={connection.key.set ? `••••${connection.key.hint ?? ''}` : ''}
        value={secret}
        onChange={(event) => setSecret(event.target.value)}
      />
      <label className="flex flex-col gap-1 text-lg font-semibold">
        The day the secret expires
        <input
          className={field}
          type="date"
          value={expiresOn}
          onChange={(event) => setExpiresOn(event.target.value)}
        />
      </label>
      <Said error={save.error} />
      <button
        type="button"
        className={strong}
        disabled={!changed || save.isPending || tenantId.trim() === '' || clientId.trim() === ''}
        onClick={() => save.mutate()}
      >
        Save
      </button>

      <h3 className="mt-2 text-lg font-semibold">The site and its library</h3>
      {connection.settings.siteName !== undefined && (
        <p className="text-lg">
          Site: <strong>{connection.settings.siteName}</strong>
          {connection.settings.driveName === undefined ? (
            ' · pick its library below.'
          ) : (
            <>
              {' '}
              · library: <strong>{connection.settings.driveName}</strong>
            </>
          )}
        </p>
      )}
      <label className="flex flex-col gap-1 text-lg font-semibold">
        The site&rsquo;s address
        <input
          className={field}
          inputMode="url"
          placeholder="https://smru.sharepoint.com/sites/ChairmanOffice"
          value={siteUrl}
          onChange={(event) => setSiteUrl(event.target.value)}
        />
      </label>
      <button
        type="button"
        className={plain}
        disabled={siteUrl.trim() === '' || site.isPending || !connection.key.set}
        onClick={() => site.mutate()}
      >
        {site.isPending ? 'Looking…' : 'Find its libraries'}
      </button>
      <Said error={site.error} />
      {libraries.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-lg font-semibold">
            Pick the library for the office&rsquo;s files
          </legend>
          {libraries.map((each) => (
            <label key={each.id} className="flex min-h-11 items-center gap-3 text-lg">
              <input
                type="radio"
                name="library"
                className="size-5"
                checked={connection.settings.driveId === each.id}
                disabled={library.isPending}
                onChange={() => library.mutate(each.id)}
              />
              {each.name}
            </label>
          ))}
        </fieldset>
      )}
      <Said error={library.error} />
      <TestAndSwitch connection={connection} />
    </Card>
  );
}

function AiCard({ connections }: { connections: Connections }) {
  const connection = connections.ai;
  const saved = useSaved();
  const [provider, setProvider] = useState<AiProviderKey>(connection.settings.provider ?? 'claude');
  const [model, setModel] = useState(connection.settings.model ?? '');
  const [apiKey, setApiKey] = useState('');
  const chosen = connections.providers.find((each) => each.key === provider);
  const save = useMutation({
    mutationFn: () =>
      saveAi({
        provider,
        ...(model.trim() === '' ? {} : { model: model.trim() }),
        ...(apiKey.trim() === '' ? {} : { apiKey: apiKey.trim() }),
      }),
    onSuccess: (done) => {
      setApiKey('');
      setModel(done.settings.model ?? '');
      saved(done);
    },
  });
  const changed =
    provider !== connection.settings.provider ||
    (model.trim() !== '' && model.trim() !== connection.settings.model) ||
    apiKey.trim() !== '';

  return (
    <Card title="AI inside the app">
      <p className="text-lg text-muted">
        Suggests tags, answers questions from the office&rsquo;s own papers with their sources, and
        drafts change notes. Off, the app uses its offline helper. The Confidential room is never
        sent.
      </p>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Provider
        <select
          className={field}
          value={provider}
          onChange={(event) => setProvider(event.target.value as AiProviderKey)}
        >
          {connections.providers.map((each) => (
            <option key={each.key} value={each.key}>
              {each.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-lg font-semibold">
        Model
        <input
          className={`${field} font-mono`}
          placeholder={chosen?.defaultModel ?? ''}
          value={model}
          onChange={(event) => setModel(event.target.value)}
        />
      </label>
      <KeyLine connection={connection} what="API key" />
      <SecretInput
        label={connection.key.set ? 'Paste a new API key' : 'API key'}
        what="API key"
        className={`${field} font-mono`}
        autoComplete="off"
        placeholder={connection.key.set ? `••••${connection.key.hint ?? ''}` : ''}
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
      />
      <Said error={save.error} />
      <button
        type="button"
        className={strong}
        disabled={!changed || save.isPending}
        onClick={() => save.mutate()}
      >
        Save
      </button>
      <TestAndSwitch connection={connection} />
    </Card>
  );
}

/**
 * Mail through Power Automate (Batch 17). The office's own flow sends each mail from the office
 * mailbox, with the clean file attached. The admin pastes the address of the flow's first step; it is
 * kept sealed like a key.
 */
function FlowCard({ connection }: { connection: Connection }) {
  const saved = useSaved();
  const [address, setAddress] = useState('');
  const save = useMutation({
    mutationFn: () => saveFlow(address.trim()),
    onSuccess: (done) => {
      setAddress('');
      saved(done);
    },
  });
  return (
    <Card title="Mail through Power Automate">
      <p className="text-lg text-muted">
        Sends a paper from the office mailbox, as a clean PDF or Word file with no tags, names or
        versions. In Power Automate, make a flow that starts with &ldquo;When an HTTP request is
        received&rdquo; and sends an email with the attachment it is given. Paste that step&rsquo;s
        address here.
      </p>
      <p className="text-base text-muted">
        Logins and &ldquo;Forgot your password?&rdquo; links go through the same flow with no
        attachment: they arrive with <code>kind</code> set to <code>notice</code> and{' '}
        <code>attachment</code> empty. Add a condition in the flow so it sends those without one.
      </p>
      <KeyLine connection={connection} what="flow address" />
      <SecretInput
        label={connection.key.set ? 'Paste a new flow address' : 'Flow address'}
        what="flow address"
        className={`${field} font-mono`}
        autoComplete="off"
        placeholder="https://…logic.azure.com/…"
        value={address}
        onChange={(event) => setAddress(event.target.value)}
      />
      <Said error={save.error} />
      <button
        type="button"
        className={strong}
        disabled={address.trim() === '' || save.isPending}
        onClick={() => save.mutate()}
      >
        Save
      </button>
      <TestAndSwitch connection={connection} />
    </Card>
  );
}

/**
 * More Microsoft accounts under the office's umbrella (Batch 18). The office's own Microsoft 365 above
 * holds the files and its mailboxes; a Business with a Microsoft 365 of its own is added here, so its
 * mailboxes can be read too. Each is tested before it is switched on; its secret is never shown again.
 */
function MoreMicrosoftCard() {
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['mail-accounts'], queryFn: fetchMailAccounts });
  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const refresh = () => void client.invalidateQueries({ queryKey: ['mail-accounts'] });
  const add = useMutation({
    mutationFn: () => addMailAccount({ name, tenantId, clientId, secret }),
    onSuccess: () => {
      setName('');
      setTenantId('');
      setClientId('');
      setSecret('');
      refresh();
    },
  });
  const test = useMutation({ mutationFn: testMailAccount, onSuccess: refresh });
  const flip = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => switchMailAccount(id, on),
    onSuccess: refresh,
  });
  return (
    <Card title="More Microsoft accounts, for mail">
      <p className="text-lg text-muted">
        For a Business with its own Microsoft 365. Its mailboxes are then read like the
        office&rsquo;s, and its mail is shown only to that Business&rsquo;s people and the Chairman.
        In that Microsoft account, register an app with the Mail.Read permission (given by its
        admin) and paste its three values here.
      </p>
      {(list.data?.rows.length ?? 0) > 0 && (
        <ul className="flex flex-col gap-2">
          {list.data?.rows.map((account) => (
            <li
              key={account.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-lg font-bold">{account.name}</p>
                <p className="text-base text-muted">
                  Secret ending {account.key.hint ?? '—'} · {account.enabled ? 'On' : 'Off'}
                  {account.check === null
                    ? ' · not tested yet'
                    : ` · ${account.check.ok ? 'tested, works' : (account.check.message ?? 'test failed')}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={plain}
                  disabled={test.isPending}
                  onClick={() => test.mutate(account.id)}
                >
                  Test
                </button>
                <button
                  type="button"
                  className={account.enabled ? plain : strong}
                  disabled={flip.isPending || (!account.enabled && account.check?.ok !== true)}
                  onClick={() => flip.mutate({ id: account.id, on: !account.enabled })}
                >
                  {account.enabled ? 'Switch off' : 'Switch on'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        aria-label="Add a Microsoft account"
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Name, as the office calls it
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Its tenant id
          <input
            className={`${field} font-mono`}
            value={tenantId}
            onChange={(e) => setTenantId(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-lg font-semibold">
          Its client id
          <input
            className={`${field} font-mono`}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <SecretInput
          label="Its client secret"
          what="client secret"
          className={`${field} font-mono`}
          autoComplete="off"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
        <Said error={add.error ?? test.error ?? flip.error} />
        <button
          type="submit"
          className={strong}
          disabled={
            add.isPending ||
            name.trim() === '' ||
            tenantId.trim() === '' ||
            clientId.trim() === '' ||
            secret.trim() === ''
          }
        >
          Add the account
        </button>
      </form>
    </Card>
  );
}

export type { ConnectionKind };

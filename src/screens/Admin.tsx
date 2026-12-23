import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  changeBusiness,
  closeBusiness,
  createBusiness,
  endRole,
  fetchBusinesses,
  fetchPeople,
  fetchRoles,
  giveRole,
  noSignal,
  reopenBusiness,
  type Business,
  type Me,
} from '../api';
import { officeTime } from '../time';
import { Limited } from '../ui/marks';
import { useCan, useLists } from '../ui/role';
import { Done, Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, field, plain, Said, strong } from '../ui/words';

/**
 * Keeping the list of Businesses (the plan: creating a Business is a controlled step). The records owner
 * and the admin create, rename, limit, close and reopen. The short code never changes.
 */
export function KeepBusinesses({ me }: { me: Me }) {
  const client = useQueryClient();
  // Who a Business is open to is a right, and rights are the admin's (Sri, 6 Dec).
  const mayLimit = useCan(me)('office.business.limit');
  const lists = useLists();
  const all = useQuery({ queryKey: ['businesses', 'all'], queryFn: () => fetchBusinesses('all') });
  const again = () => void client.invalidateQueries({ queryKey: ['businesses'] });
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('institution');
  const [limited, setLimited] = useState(false);
  const create = useMutation({
    mutationFn: () => createBusiness({ code, name, kind, limited }),
    onSuccess: () => {
      setCode('');
      setName('');
      setLimited(false);
      again();
    },
  });

  return (
    <>
      <h1 className="text-4xl font-bold">Add or close Businesses</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        One Business for each letterhead. A department or a one-time project is a Matter, not a
        Business. Close, never delete.
      </p>

      <div className="mt-6 max-w-2xl">
        <Card title="A new Business">
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}
          >
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Name
              <input
                className={field}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Short code (2 to 6 letters or digits). It never changes.
              <input
                className={`${field} font-mono uppercase`}
                value={code}
                maxLength={6}
                onChange={(event) =>
                  setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
              />
            </label>
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Kind
              <select
                className={field}
                value={kind}
                onChange={(event) => setKind(event.target.value)}
              >
                {(lists.data?.businessKinds ?? []).map((each) => (
                  <option key={each.key} value={each.key}>
                    {each.label}
                  </option>
                ))}
              </select>
            </label>
            {mayLimit && (
              <label className="flex min-h-11 items-center gap-3 text-lg">
                <input
                  type="checkbox"
                  className="size-6 shrink-0"
                  checked={limited}
                  onChange={(event) => setLimited(event.target.checked)}
                />
                Only the people named may see it
              </label>
            )}
            <Said error={create.error} />
            {create.isSuccess && (
              <Done>
                Created {create.data.name} ({create.data.code}). Its first Matter, General, is
                ready.
              </Done>
            )}
            <button
              type="submit"
              className={strong}
              disabled={create.isPending || name.trim() === '' || code.length < 2}
            >
              Create the Business
            </button>
          </form>
        </Card>
      </div>

      <h2 className="mt-10 text-2xl">Every Business</h2>
      {all.isPending && <Loading what="the Businesses" />}
      {all.isError &&
        (noSignal(all.error) ? (
          <NoSignal onRetry={() => void all.refetch()} />
        ) : (
          <Failed
            title="The Businesses could not be loaded."
            onRetry={() => void all.refetch()}
            error={all.error}
          />
        ))}
      <ul className="mt-3 flex flex-col gap-4">
        {all.data?.rows.map((business) => (
          <KeptBusiness key={business.id} business={business} onDone={again} mayLimit={mayLimit} />
        ))}
      </ul>
    </>
  );
}

function KeptBusiness({
  business,
  onDone,
  mayLimit,
}: {
  business: Business;
  onDone: () => void;
  mayLimit: boolean;
}) {
  const [name, setName] = useState(business.name);
  const [reason, setReason] = useState('');
  const rename = useMutation({
    mutationFn: () => changeBusiness(business.id, { name }),
    onSuccess: onDone,
  });
  const limit = useMutation({
    mutationFn: (limited: boolean) => changeBusiness(business.id, { limited }),
    onSuccess: onDone,
  });
  const close = useMutation({
    mutationFn: () => closeBusiness(business.id, reason),
    onSuccess: onDone,
  });
  const reopen = useMutation({ mutationFn: () => reopenBusiness(business.id), onSuccess: onDone });

  return (
    <li className="rounded-2xl border border-line bg-card p-5">
      <p className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-2xl font-bold tracking-wider">{business.code}</span>
        <span className="font-display text-2xl">{business.name}</span>
        {business.limited && <Limited />}
        {business.state === 'closed' && (
          <span className="text-base font-semibold text-red">Closed: {business.closedReason}</span>
        )}
      </p>
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">
          Change {business.code}
        </summary>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-lg font-semibold">
              Name (the code stays)
              <input
                className={field}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <Said error={rename.error} />
            <button
              type="button"
              className={plain}
              disabled={rename.isPending || name.trim() === '' || name === business.name}
              onClick={() => rename.mutate()}
            >
              Save the new name
            </button>
            {mayLimit ? (
              <label className="flex min-h-11 items-center gap-3 text-lg">
                <input
                  type="checkbox"
                  className="size-6 shrink-0"
                  checked={business.limited}
                  disabled={limit.isPending}
                  onChange={(event) => limit.mutate(event.target.checked)}
                />
                Only the people named may see it
              </label>
            ) : (
              business.limited && <p className="text-lg">Only the people named may see it.</p>
            )}
            <Said error={limit.error} />
          </div>
          <div className="flex flex-col gap-3">
            {business.state === 'open' ? (
              <>
                <label className="flex flex-col gap-1 text-lg font-semibold">
                  Why is it being closed?
                  <input
                    className={field}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <Said error={close.error} />
                <button
                  type="button"
                  className={plain}
                  disabled={close.isPending || reason.trim().length < 3}
                  onClick={() => close.mutate()}
                >
                  Close {business.code}
                </button>
              </>
            ) : (
              <>
                <Said error={reopen.error} />
                <button
                  type="button"
                  className={plain}
                  disabled={reopen.isPending}
                  onClick={() => reopen.mutate()}
                >
                  Reopen {business.code}
                </button>
              </>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}

/** Who holds which role. Only the admin gives one or ends one; nobody gives one to themselves. */
export function PeopleAndRoles({ me }: { me: Me }) {
  const can = useCan(me);
  const client = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => fetchRoles('live') });
  const again = () => void client.invalidateQueries({ queryKey: ['roles'] });
  const end = useMutation({ mutationFn: endRole, onSuccess: again });

  return (
    <>
      <h1 className="text-4xl font-bold">People and roles</h1>
      <p className="mt-2 max-w-2xl text-lg text-muted">
        A role is held for the whole office, or it names one Business. Naming is how a person gets
        into a Business that only named people may see.
      </p>
      {can('office.role.give') && <GiveRole onDone={again} />}

      <h2 className="mt-10 text-2xl">Roles held now</h2>
      {roles.isPending && <Loading what="the roles" />}
      {roles.isError &&
        (noSignal(roles.error) ? (
          <NoSignal onRetry={() => void roles.refetch()} />
        ) : (
          <Failed
            title="The roles could not be loaded."
            onRetry={() => void roles.refetch()}
            error={roles.error}
          />
        ))}
      {roles.data?.rows.length === 0 && (
        <Empty title="Nobody holds a role yet." hint="Open a person below to give them a role." />
      )}
      <Said error={end.error} />
      <ul className="mt-3 flex flex-col gap-3">
        {roles.data?.rows.map((row) => (
          <li
            key={row.assignmentId}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-card px-5 py-3"
          >
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-xl font-bold">{row.name ?? 'Name not received yet'}</span>
              <span className="text-lg">
                {row.label} ·{' '}
                {row.business === null ? 'the whole office' : `${row.business.name} only`}
              </span>
              {row.endsAt !== null && (
                <span className="block text-base text-muted">Ends {officeTime(row.endsAt)}</span>
              )}
            </span>
            {can('office.role.give') && (
              <button
                type="button"
                className={plain}
                disabled={end.isPending}
                onClick={() => end.mutate(row.assignmentId)}
              >
                End this role
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function GiveRole({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState('');
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState('staff');
  const [businessId, setBusinessId] = useState('');
  const people = useQuery({ queryKey: ['people', q], queryFn: () => fetchPeople(q) });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => fetchRoles('live') });
  const businesses = useQuery({
    queryKey: ['businesses', 'all'],
    queryFn: () => fetchBusinesses('all'),
  });
  const give = useMutation({
    mutationFn: () => giveRole({ userId, role, businessId: businessId === '' ? null : businessId }),
    onSuccess: () => {
      setUserId('');
      onDone();
    },
  });

  return (
    <div className="mt-6 max-w-2xl">
      <Card title="Give a role">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            give.mutate();
          }}
        >
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Find the person
            <input
              className={field}
              value={q}
              placeholder="Type part of a name"
              onChange={(event) => setQ(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Person
            <select
              className={field}
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
            >
              <option value="">Pick the person</option>
              {(people.data?.rows ?? []).map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Role
            <select
              className={field}
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              {(roles.data?.roles ?? []).map((each) => (
                <option key={each.role} value={each.role}>
                  {each.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-lg font-semibold">
            Where it holds
            <select
              className={field}
              value={businessId}
              onChange={(event) => setBusinessId(event.target.value)}
            >
              <option value="">The whole office</option>
              {(businesses.data?.rows ?? []).map((each) => (
                <option key={each.id} value={each.id}>
                  {each.code} · {each.name} only
                </option>
              ))}
            </select>
          </label>
          <Said error={give.error} />
          {give.isSuccess && (
            <Done>
              {give.data.name ?? 'The person'} now holds: {give.data.label}.
            </Done>
          )}
          <button type="submit" className={strong} disabled={give.isPending || userId === ''}>
            Give the role
          </button>
        </form>
      </Card>
    </div>
  );
}

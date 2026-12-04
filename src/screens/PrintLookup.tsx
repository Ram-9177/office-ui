import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { lookupPrint, noSignal, savePrintPdf, saveSignedScan } from '../api';
import { officeTime } from '../time';
import { RevisionMark, revisionWords } from '../ui/marks';
import { Empty, Failed, Loading, NoSignal } from '../ui/states';
import { Card, plain } from '../ui/words';

/**
 * Printed copy lookup (`/p/:code`): reached when a phone scans the QR code on a printed page,
 * or from a print line on a paper's card. Shows which stamped copy it came from and whether a
 * newer final exists. An outsider or someone without access to that Business sees nothing.
 */
export function PrintLookupScreen() {
  const { code = '' } = useParams();
  const lookup = useQuery({
    queryKey: ['print-lookup', code],
    queryFn: () => lookupPrint(code),
    enabled: code !== '',
    retry: false,
  });

  if (code === '') {
    return (
      <>
        <h1 className="font-display text-4xl">Printed copy</h1>
        <Empty page title="No print code was given." />
      </>
    );
  }
  if (lookup.isPending) {
    return (
      <>
        <h1 className="font-display text-4xl">Printed copy</h1>
        <Loading what="the printed copy" />
      </>
    );
  }
  if (lookup.isError) {
    return noSignal(lookup.error) ? (
      <>
        <h1 className="font-display text-4xl">Printed copy</h1>
        <NoSignal onRetry={() => void lookup.refetch()} />
      </>
    ) : (
      <>
        <h1 className="font-display text-4xl">Printed copy</h1>
        <Failed
          title="There is no print with this code."
          hint="It may not belong to this office, or it is in a Business not open to you."
        />
      </>
    );
  }

  const data = lookup.data;
  return (
    <>
      <p className="text-lg">
        <Link to={`/businesses/${data.business.id}`} className="font-semibold underline">
          {data.business.name}
        </Link>{' '}
        ›{' '}
        <Link to={`/matters/${data.matter.id}`} className="font-semibold underline">
          {data.matter.title ?? 'Matter'}
        </Link>
      </p>
      <h1 className="mt-2 font-display text-4xl">{data.document.title}</h1>
      <p className="mt-2 text-lg text-muted">
        Print code <span className="font-mono font-semibold text-ink">{data.print.code}</span> ·{' '}
        {data.print.pageCount} page{data.print.pageCount === 1 ? '' : 's'} · printed by{' '}
        {data.print.printedBy.name ?? 'someone'} · {officeTime(data.print.printedAt)}
      </p>

      {data.newerFinalExists && data.currentRevision !== null && (
        <p className="mt-4 rounded-xl bg-amber-tint px-4 py-3 text-lg font-semibold text-amber">
          A newer final exists: Rev {data.currentRevision.label}. This printed copy is Rev{' '}
          {data.revision.label}.
        </p>
      )}

      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <Card title="The stamped copy printed">
          <div className="flex flex-wrap items-center gap-4">
            <RevisionMark revision={data.revision} />
            <p className="text-lg font-semibold">{revisionWords(data.revision)}</p>
          </div>
          <p className="text-base text-muted">{data.revision.changeNote}</p>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/documents/${data.document.id}`}
              className={`${plain} inline-flex items-center justify-center`}
            >
              Open the paper
            </Link>
            <button
              type="button"
              className={plain}
              onClick={() => void savePrintPdf(data.print.id, data.print.fileName)}
            >
              Save print PDF
            </button>
          </div>
        </Card>

        <Card title="Signed scans attached to this print">
          {data.scans.length === 0 ? (
            <p className="text-base text-muted">
              No signed scan has been attached to this print yet. Drop the scan into the Inbox to
              file it here.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.scans.map((scan) => (
                <li key={scan.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-base">
                    {officeTime(scan.scannedAt)} · {scan.scannedBy.name ?? 'someone'}
                    {scan.handChanges && (
                      <span className="ml-2 inline-block whitespace-nowrap rounded-lg bg-amber-tint px-2 py-0.5 text-sm font-semibold text-amber">
                        Changed by hand
                      </span>
                    )}
                    {scan.note !== null && <span className="text-muted"> · {scan.note}</span>}
                  </span>
                  <button
                    type="button"
                    className={plain}
                    onClick={() => void saveSignedScan(scan.id, scan.fileName)}
                  >
                    Open signed scan
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

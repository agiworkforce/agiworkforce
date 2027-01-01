'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction, translateUiPlural } from '@agiworkforce/ui';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@/shared/utils/api-error';
import { requestJson } from '@/shared/utils/request-json';
import type {
  DataRightsRequestType,
  OpenDataRightsRequest,
} from '@/lib/server/data-rights-requests';
import type { AnonymousTableErasure } from '@/lib/server/anonymous-erasure';
import { countOf, formatCount, formatDateTime } from '../lib/operator-format';
import { DESTRUCTIVE_CLASS } from '../lib/operator-styles';

const REQUESTS_ENDPOINT = '/api/admin/privacy/requests';
const ERASURES_ENDPOINT = '/api/admin/privacy/erasures';

const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS =
  'relative max-w-full min-w-0 overflow-x-auto rounded-xl border border-border';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';

function describeClock(deadline: OpenDataRightsRequest['deadline']): string {
  const days = Math.abs(deadline.daysRemaining);
  if (deadline.overdue) {
    return translateUiPlural('settings', 'counts.daysOverdue', days, {
      one: '{{count}} day overdue',
      other: '{{count}} days overdue',
    });
  }
  if (deadline.daysRemaining === 0) return 'due today';
  return translateUiPlural('settings', 'counts.daysLeft', days, {
    one: '{{count}} day left',
    other: '{{count}} days left',
  });
}

const REQUEST_TYPE_LABEL: Record<DataRightsRequestType, string> = {
  access: 'Access',
  correction: 'Correction',
  erasure: 'Erasure',
  withdrawal: 'Withdraw consent',
  nomination: 'Nomination',
  grievance: 'Grievance',
};

interface OpenQueueWindow {
  requests: OpenDataRightsRequest[];
  count: number;
  total: number;
  hasMore: boolean;
}

interface ErasureReport {
  complete: boolean;
  deleted: number;
  accountBound: number;
  tables: Record<string, AnonymousTableErasure>;
}

export default function PrivacyRequestsPanel() {
  const [requests, setRequests] = useState<OpenDataRightsRequest[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [erasing, setErasing] = useState(false);
  const [report, setReport] = useState<ErasureReport | null>(null);
  const [erasureError, setErasureError] = useState<string | null>(null);
  const { confirm: confirmDestructive, dialog: destructiveConfirmDialog } = useConfirmAction();

  const load = useCallback(async () => {
    setListError(null);
    try {
      const body = await requestJson<OpenQueueWindow>(REQUESTS_ENDPOINT);
      setRequests(body.requests);
      setTotal(body.total);
    } catch (error) {
      setListError(toUserMessage(error, 'Could not load data rights requests.'));
    }
  }, []);

  const loadMore = useCallback(async () => {
    setListError(null);
    setLoadingMore(true);
    try {
      const loaded = requests?.length ?? 0;
      const body = await requestJson<OpenQueueWindow>(`${REQUESTS_ENDPOINT}?offset=${loaded}`);
      setRequests((current) => [...(current ?? []), ...body.requests]);
      setTotal(body.total);
    } catch (error) {
      setListError(toUserMessage(error, 'Could not load more data rights requests.'));
    } finally {
      setLoadingMore(false);
    }
  }, [requests]);

  useEffect(() => {
    void load();
  }, [load]);

  // A partial erasure answers with an error status and a report body; show the report.
  async function eraseSubject() {
    const contactEmail = email.trim();
    const recordedReason = reason.trim();
    if (!contactEmail || !recordedReason) {
      setErasureError('An email address and a reason are both required.');
      return;
    }
    confirmDestructive({
      title: `Erase every record held against ${contactEmail}?`,
      description:
        'Deletes this address from the waitlist, consent records and data rights log for good. Data of a signed-up account stays; delete that account instead. Your reason goes to the audit log.',
      confirmLabel: 'Erase subject',
      destructive: true,
      onConfirm: async () => {
        setErasing(true);
        setErasureError(null);
        setReport(null);
        try {
          const response = await fetch(ERASURES_ENDPOINT, {
            method: 'POST',
            headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ email: contactEmail, reason: recordedReason }),
          });
          const body = await response.json().catch(() => null);
          const candidate = body as ErasureReport | null;
          if (candidate && typeof candidate.complete === 'boolean' && candidate.tables) {
            setReport(candidate);
            if (candidate.complete) {
              setEmail('');
              setReason('');
            }
            await load();
            return;
          }
          throw new Error(apiErrorMessage(body, `Request failed (${response.status})`));
        } catch (error) {
          setErasureError(toUserMessage(error, 'Could not erase that subject.'));
        } finally {
          setErasing(false);
        }
      },
    });
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="privacy-requests-title">
      <div>
        <h2 id="privacy-requests-title" className="text-h5">
          Data rights requests
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Open requests, oldest first, up to 100 each. Requests without a known location get the
          shorter deadline of one month. Signed-in people delete their data in settings.
        </p>
      </div>

      {destructiveConfirmDialog}

      {listError ? (
        <p role="alert" className="text-sm text-danger">
          {listError}
        </p>
      ) : requests === null ? (
        <div className={`${CARD_CLASS} flex items-center gap-3`}>
          <Spinner size="sm" />
          <span className="text-sm text-muted-foreground">Reading the request queue…</span>
        </div>
      ) : requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No open requests. Access, correction, erasure, consent, nomination and grievance requests
          appear here.
        </p>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-card text-start">
              <tr>
                <th className="p-3 font-medium">Reference</th>
                <th className="p-3 font-medium">Kind</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium">Contact</th>
                <th className="p-3 font-medium">Account</th>
                <th className="p-3 font-medium">Received</th>
                <th className="p-3 font-medium">Due</th>
                <th className="p-3 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.reference} className="border-t border-border">
                  <td className="p-3 font-mono text-sm">{request.reference}</td>
                  <td className="p-3">{REQUEST_TYPE_LABEL[request.requestType]}</td>
                  <td className="p-3 text-sm">{request.status.replace('_', ' ')}</td>
                  <td className="max-w-xs truncate p-3 text-sm">{request.contactEmail}</td>
                  <td className="p-3 font-mono text-sm">{request.userId ?? 'no account'}</td>
                  <td className="p-3 text-sm text-muted-foreground">
                    {formatDateTime(request.createdAt)}
                  </td>
                  <td
                    className="p-3 text-sm"
                    data-overdue={request.deadline.overdue ? 'true' : 'false'}
                  >
                    <span className="text-muted-foreground">
                      {formatDateTime(request.deadline.dueAt)}
                    </span>
                    <br />
                    <span
                      className={
                        request.deadline.overdue
                          ? 'font-medium text-danger'
                          : 'text-muted-foreground'
                      }
                    >
                      {describeClock(request.deadline)}
                    </span>
                  </td>
                  <td className="max-w-sm p-3 text-sm text-muted-foreground">
                    {request.details ?? 'none given'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {requests !== null && requests.length > 0 ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted-foreground">
            Showing {formatCount(requests.length)} of {formatCount(total)} open requests.
          </p>
          {requests.length < total ? (
            <button
              type="button"
              className="rounded-lg border border-border px-3 py-1.5 text-sm"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={CARD_CLASS}>
        <h3 className="text-h5">Erase a subject with no account</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Deletes one address from the waitlist, consent records and data rights log. Data of a
          signed-up account is reported, not deleted.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Subject email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={FIELD_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Reason, recorded on the audit entry
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className={FIELD_CLASS}
            />
          </label>
          <button
            onClick={() => void eraseSubject()}
            disabled={erasing}
            className={DESTRUCTIVE_CLASS}
          >
            {erasing ? 'Erasing…' : 'Erase subject'}
          </button>
        </div>

        {erasureError ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {erasureError}
          </p>
        ) : null}

        {report ? (
          <div className="mt-4 border-t border-border pt-4">
            <p role="status" className="text-sm">
              {report.complete
                ? `Erased ${countOf(report.deleted, 'row', 'rows')}. ${formatCount(report.accountBound)} ${report.accountBound === 1 ? 'belongs to an account and was left' : 'belong to an account and were left'} for account deletion.`
                : `Partly erased: ${countOf(report.deleted, 'row', 'rows')} removed, but a table refused. See below. The request isn't finished.`}
            </p>
            <div className={`mt-3 ${TABLE_WRAP_CLASS}`}>
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-card text-start">
                  <tr>
                    <th className="p-3 font-medium">Table</th>
                    <th className="p-3 font-medium">Deleted</th>
                    <th className="p-3 font-medium">Left for account deletion</th>
                    <th className="p-3 font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(report.tables).map(([table, outcome]) => (
                    <tr key={table} className="border-t border-border">
                      <td className="p-3 font-mono text-sm">{table}</td>
                      <td className="p-3 tabular-nums">{formatCount(outcome.deleted)}</td>
                      <td className="p-3 tabular-nums">{formatCount(outcome.accountBound)}</td>
                      <td className="p-3 text-sm text-muted-foreground">
                        {outcome.error ?? 'done'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

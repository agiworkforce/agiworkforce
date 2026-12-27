'use client';

import { useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  SUPPORT_REPORT_FIELDS,
  SUPPORT_REPORT_FIELD_LABEL,
  SUPPORT_TICKET_MAX_TAGS,
  SUPPORT_TICKET_TAG_PATTERN,
  TICKET_STATUS_LABEL,
  describeDiagnostics,
  type SupportDeskCaseDetail,
  type SupportDeskCaseReport,
} from '@agiworkforce/cloud-contracts/support';

import { feedbackScreenshotUrl } from '@/features/admin/services/founder-console-client';
import {
  REFUND_ASSESSMENT_LABELS,
  REFUND_REQUEST_STATUS_LABELS,
} from '@/lib/billing/refund-requests';

import { UNPROVEN_LABEL, caseEventText, formatDateTime, formatMoney } from '../lib/desk-format';
import { DeskCaseActions } from './DeskCaseActions';
import type { DeskViewer } from './desk-viewer';
import { inPhrase } from '@shared/utils/format';

const SECTION = 'flex flex-col gap-2 border-b border-border p-4';
const HEADING = 'text-xs font-semibold text-muted-foreground';
const DL = 'grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

/** The case's context: customer, the assistant's investigation, refunds, notes and history. */
export function DeskCasePanel({
  detail,
  viewer,
  busy,
  onTags,
  onOpenCase,
}: {
  detail: SupportDeskCaseDetail;
  viewer: DeskViewer;
  busy: boolean;
  onTags: (tags: string[]) => void;
  onOpenCase: (ticketId: string) => void;
}) {
  const { case: deskCase, customer } = detail;
  const handover = deskCase.handover;
  // A form gives its title as the issue, which stands above the conversation already.
  const issue = handover.issue === deskCase.title ? '' : handover.issue;
  const hasHandover =
    issue.length > 0 ||
    handover.findings.length > 0 ||
    handover.stepsTried.length > 0 ||
    handover.actionsTaken.length > 0 ||
    Object.keys(handover.references).length > 0;

  return (
    <div className="flex flex-col text-sm">
      {deskCase.customer.isSender ? null : (
        <section className={SECTION} aria-labelledby="desk-sender">
          <h3 id="desk-sender" className={HEADING}>
            Who sent this
          </h3>
          <p className="text-warning-text">{UNPROVEN_LABEL.signed_out}</p>
          <dl className={DL}>
            <Fact label="Address given">
              {deskCase.customer.senderEmail ??
                (deskCase.customer.email ? 'The account’s own' : 'Not shown')}
            </Fact>
          </dl>
        </section>
      )}
      <section className={SECTION} aria-labelledby="desk-customer">
        <h3 id="desk-customer" className={HEADING}>
          {deskCase.customer.isSender ? 'Customer' : 'Account this is about'}
        </h3>
        <dl className={DL}>
          <Fact label="Name">{deskCase.customer.displayName ?? 'Not given'}</Fact>
          <Fact label="Email">{deskCase.customer.email ?? 'Not shown'}</Fact>
          <Fact label="Account">
            {deskCase.customer.userId ? (
              <span className="font-mono text-xs">{deskCase.customer.userId}</span>
            ) : (
              'Signed-out visitor'
            )}
          </Fact>
          <Fact label="Plan">{deskCase.customer.plan ?? 'None'}</Fact>
          {customer ? (
            <>
              <Fact label="Subscription">{customer.subscriptionStatus ?? 'Unknown'}</Fact>
              {customer.currentPeriodEnd ? (
                <Fact label="Period ends">{formatDateTime(customer.currentPeriodEnd)}</Fact>
              ) : null}
              <Fact label="Usage">
                {customer.usagePercentage === null
                  ? 'Unknown'
                  : `${Math.round(customer.usagePercentage)}% used${
                      customer.usageResetAt
                        ? `, resets ${formatDateTime(customer.usageResetAt)}`
                        : ''
                    }`}
              </Fact>
              {customer.accountCreatedAt ? (
                <Fact label="Joined">{formatDateTime(customer.accountCreatedAt)}</Fact>
              ) : null}
            </>
          ) : null}
          <Fact label="Platform">{deskCase.productSurface ?? 'Unknown'}</Fact>
          <Fact label="Opened">{formatDateTime(deskCase.createdAt)}</Fact>
          {deskCase.reopenedCount > 0 ? (
            <Fact label="Reopened">{deskCase.reopenedCount} times</Fact>
          ) : null}
        </dl>
        {customer?.unavailable.length ? (
          <p className="text-xs text-warning-text">
            Not available: {customer.unavailable.join('; ')}.
          </p>
        ) : null}
        {deskCase.diagnostics ? (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">
              Diagnostics the customer shared
            </summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-2 font-mono text-xs">
              {describeDiagnostics(deskCase.diagnostics)}
            </pre>
          </details>
        ) : null}
        {customer && customer.previousCases.length > 0 ? (
          <div className="flex flex-col gap-1">
            <h4 className="text-xs text-muted-foreground">Previous cases</h4>
            <ul className="flex flex-col gap-1">
              {customer.previousCases.map((previous) => (
                <li key={previous.ticketId}>
                  <button
                    type="button"
                    onClick={() => onOpenCase(previous.ticketId)}
                    className="w-full truncate text-left text-sm underline-offset-2 hover:underline"
                  >
                    <span className="font-mono text-xs">{previous.reference}</span> {previous.title}
                    {', '}
                    {inPhrase(TICKET_STATUS_LABEL[previous.status])}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {detail.report ? <ReportSection report={detail.report} /> : null}

      <DeskCaseActions detail={detail} viewer={viewer} />

      <section className={SECTION} aria-labelledby="desk-investigation">
        <h3 id="desk-investigation" className={HEADING}>
          Assistant investigation
        </h3>
        {hasHandover ? (
          <div className="flex flex-col gap-2">
            {issue ? (
              <div>
                {/* The customer, a visitor, the assistant or the server may have written it. */}
                <h4 className="text-xs text-muted-foreground">What it is about</h4>
                <p className="whitespace-pre-wrap break-words">{issue}</p>
              </div>
            ) : null}
            {handover.findings.length > 0 ? (
              <dl className={DL}>
                {handover.findings.map((finding, index) => (
                  <Fact key={`${finding.label}-${index}`} label={finding.label}>
                    {finding.value}
                  </Fact>
                ))}
              </dl>
            ) : null}
            <ListBlock title="Steps tried" items={handover.stepsTried} />
            <ListBlock title="Actions taken" items={handover.actionsTaken} />
            {Object.keys(handover.references).length > 0 ? (
              <dl className={DL}>
                {Object.entries(handover.references).map(([key, value]) => (
                  <Fact key={key} label={key}>
                    <span className="font-mono text-xs">{value}</span>
                  </Fact>
                ))}
              </dl>
            ) : null}
          </div>
        ) : (
          <p className="text-muted-foreground">No handover was written for this case.</p>
        )}
        {detail.toolRuns.length > 0 ? (
          <ol className="flex flex-col gap-2">
            {detail.toolRuns.map((run) => (
              <li key={run.id} className="rounded-lg border border-border p-2">
                <p className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono">{run.tool}</span>
                  <span
                    className={
                      run.status === 'succeeded'
                        ? 'text-success-text'
                        : run.status === 'pending'
                          ? 'text-muted-foreground'
                          : 'text-destructive-text'
                    }
                  >
                    {run.status}
                    {run.errorCode ? ` (${run.errorCode})` : ''}
                  </span>
                </p>
                <p className="mt-1">{run.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {run.actorKind === 'ai'
                    ? 'Assistant'
                    : run.actorKind === 'staff'
                      ? 'Specialist'
                      : 'Customer'}{' '}
                  {run.kind === 'action' ? 'action' : 'check'}, {formatDateTime(run.startedAt)}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-muted-foreground">
            The assistant ran no checks in this conversation.
          </p>
        )}
      </section>

      <section className={SECTION} aria-labelledby="desk-refunds">
        <h3 id="desk-refunds" className={HEADING}>
          Refunds
        </h3>
        {detail.refundRequests.length === 0 ? (
          <p className="text-muted-foreground">No refund request on this case.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {detail.refundRequests.map((refund) => (
              <li key={refund.id} className="rounded-lg border border-border p-2">
                <p className="flex justify-between gap-2">
                  <span>{formatMoney(refund.chargeAmountCents, refund.currency)} charge</span>
                  <span className={refund.status === 'pending' ? 'text-warning-text' : ''}>
                    {REFUND_REQUEST_STATUS_LABELS[refund.status]}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {REFUND_ASSESSMENT_LABELS[refund.assessment]}
                  {refund.assessedRefundCents !== null
                    ? `, assessed ${formatMoney(refund.assessedRefundCents, refund.currency)}`
                    : ''}
                  {refund.refundAmountCents !== null
                    ? `, refunded ${formatMoney(refund.refundAmountCents, refund.currency)}`
                    : ''}
                </p>
                {refund.status === 'pending' ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Finance or the CEO decides it in Refund review.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={SECTION} aria-labelledby="desk-notes">
        <h3 id="desk-notes" className={HEADING}>
          Internal notes
        </h3>
        {detail.notes.length === 0 ? (
          <p className="text-muted-foreground">No notes yet.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {detail.notes.map((note) => (
              <li key={note.id} className="rounded-lg border border-border bg-card p-2">
                <p className="text-xs text-muted-foreground">
                  {note.author.displayName}, {formatDateTime(note.createdAt)}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words">{note.body}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <TagEditor tags={deskCase.tags} busy={busy} onChange={onTags} />

      {detail.engineeringEscalations.length > 0 ? (
        <section className={SECTION} aria-labelledby="desk-engineering">
          <h3 id="desk-engineering" className={HEADING}>
            Engineering
          </h3>
          <ul className="flex flex-col gap-1">
            {detail.engineeringEscalations.map((escalation) => (
              <li key={escalation.id}>
                <span className="font-mono text-xs">{escalation.referenceId}</span>{' '}
                {escalation.severity}, {escalation.resolvedAt ? 'resolved' : 'open'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={SECTION} aria-labelledby="desk-history">
        <h3 id="desk-history" className={HEADING}>
          History
        </h3>
        <ol className="flex flex-col gap-1.5">
          {detail.events.map((event) => {
            const { label, actor } = caseEventText(event, {
              isSender: deskCase.customer.isSender,
              visitor: detail.conversation.visitor,
            });
            return (
              <li key={event.id} className="text-xs">
                <span className="text-foreground">{label}</span>
                <span className="text-muted-foreground">
                  {', '}
                  {actor}, {formatDateTime(event.createdAt)}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

/** What the customer's app sent with the report this case answers, and the way back to it. */
function ReportSection({ report }: { report: SupportDeskCaseReport }) {
  const [missing, setMissing] = useState(false);
  const screenshot = report.screenshotKey ? feedbackScreenshotUrl(report.screenshotKey) : null;
  return (
    <section className={SECTION} aria-labelledby="desk-report">
      <h3 id="desk-report" className={HEADING}>
        Report
      </h3>
      <dl className={DL}>
        <Fact label="Sent">{formatDateTime(report.sentAt)}</Fact>
        {report.writtenAt ? <Fact label="Written">{formatDateTime(report.writtenAt)}</Fact> : null}
        {report.pagePath ? <Fact label="Page">{report.pagePath}</Fact> : null}
        {SUPPORT_REPORT_FIELDS.map((field) => {
          const value = report.context[field];
          return value ? (
            <Fact key={field} label={SUPPORT_REPORT_FIELD_LABEL[field]}>
              {value}
            </Fact>
          ) : null;
        })}
      </dl>
      {screenshot === null ? null : missing ? (
        <p className="text-xs text-muted-foreground">Screenshot unavailable</p>
      ) : (
        <a
          href={screenshot}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden rounded-lg border border-border"
        >
          <img
            src={screenshot}
            alt="Screenshot attached to this report"
            className="block w-full"
            onError={() => setMissing(true)}
          />
        </a>
      )}
      <Link
        href={`/admin/support?pane=feedback&report=${encodeURIComponent(report.feedbackId)}`}
        className="self-start text-sm underline underline-offset-2"
      >
        Open the report
      </Link>
    </section>
  );
}

function ListBlock({ title, items }: { title: string; items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="text-xs text-muted-foreground">{title}</h4>
      <ul className="ml-4 list-disc">
        {items.map((item, index) => (
          <li key={`${index}-${item}`}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function TagEditor({
  tags,
  busy,
  onChange,
}: {
  tags: readonly string[];
  busy: boolean;
  onChange: (tags: string[]) => void;
}) {
  const [value, setValue] = useState('');
  const id = useId();
  const candidate = value.trim().toLowerCase();
  const valid = SUPPORT_TICKET_TAG_PATTERN.test(candidate) && !tags.includes(candidate);
  const full = tags.length >= SUPPORT_TICKET_MAX_TAGS;

  return (
    <section className={SECTION} aria-labelledby={`${id}-tags`}>
      <h3 id={`${id}-tags`} className={HEADING}>
        Tags
      </h3>
      {tags.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onChange(tags.filter((existing) => existing !== tag))}
                aria-label={`Remove tag ${tag}`}
                className="inline-flex min-h-7 items-center gap-1 rounded-md border border-border px-2 text-xs hover:bg-muted disabled:opacity-50"
              >
                {tag} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid || full) return;
          onChange([...tags, candidate]);
          setValue('');
        }}
      >
        <label htmlFor={`${id}-input`} className="sr-only">
          Add a tag
        </label>
        <input
          id={`${id}-input`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={full ? 'Tag limit reached' : 'Add a tag'}
          disabled={busy || full}
          maxLength={32}
          className="min-h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy || full || !valid}
          className="min-h-9 rounded-lg border border-border px-3 text-sm hover:bg-muted disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {candidate && !SUPPORT_TICKET_TAG_PATTERN.test(candidate) ? (
        <p className="text-xs text-muted-foreground">
          Lowercase letters, digits, hyphens and underscores, up to 32 characters.
        </p>
      ) : null}
    </section>
  );
}

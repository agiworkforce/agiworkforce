'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type {
  ImprovementFixView,
  ImprovementReleaseView,
} from '@agiworkforce/cloud-contracts/improvement';

import { formatDateTime } from '@/features/admin/lib/operator-format';
import type { ConsoleIssueDetail, ConsoleIssueEvent } from '@/lib/improvement/console/contract';
import { consoleHref } from '@/lib/improvement/console/paths';

import { count, formatAgo, shortSha } from '../lib/format';
import {
  FIX_STATE_LABEL,
  HISTORY_KIND_LABEL,
  ISSUE_KIND_LABEL,
  ISSUE_STATUS_LABEL,
  RELEASE_LABEL,
  RISK_LABEL,
  SEVERITY_LABEL,
  SURFACE_LABEL,
  actorName,
  eventLabel,
  surfaceList,
} from '../lib/labels';
import { useIssue } from '../lib/queries';
import { useConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { ApprovalCard, ChangeEvidence } from './ApprovalCard';
import {
  Facts,
  IssueLink,
  LINK_CLASS,
  LONE_LINK_CLASS,
  LoadError,
  Loading,
  Mark,
  Prose,
  StaleNotice,
  riskTone,
  severityTone,
} from './ConsoleParts';
import { ProblemActions } from './ProblemActions';
import { ReportCard } from './ReportCard';
import { TaskCard } from './TaskCard';

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h3 className="text-h4">{title}</h3>
      {children}
    </section>
  );
}

function Described({ label, text }: { label: string; text: string | null }) {
  if (!text) return null;
  return (
    <div>
      <h4 className="text-xs text-muted-foreground">{label}</h4>
      <Prose>{text}</Prose>
    </div>
  );
}

function ReleaseRow({ release, now }: { release: ImprovementReleaseView; now: number }) {
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <Mark
        tone={
          release.state === 'released'
            ? 'good'
            : release.state === 'rolled_back'
              ? 'warning'
              : 'plain'
        }
      >
        {RELEASE_LABEL[release.state]}
      </Mark>
      <span>
        {SURFACE_LABEL[release.surface]}
        {release.version ? ` ${release.version}` : ''}
      </span>
      <span className="min-w-0 break-words text-xs text-muted-foreground">
        {release.evidence ? `${release.evidence} ` : ''}Checked {formatAgo(release.observedAt, now)}
        .
      </span>
    </li>
  );
}

function FixCard({
  fix,
  now,
  inQuestion,
}: {
  fix: ImprovementFixView;
  now: number;
  /** Its files and tests are already on screen, in the question above. */
  inQuestion: boolean;
}) {
  return (
    <article
      aria-label={`Pull request ${fix.pullRequestNumber}`}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Mark tone={fix.state === 'merged' ? 'good' : 'plain'}>{FIX_STATE_LABEL[fix.state]}</Mark>
        <Mark tone={riskTone(fix.riskClass)}>{RISK_LABEL[fix.riskClass]}</Mark>
        <span className="text-xs text-muted-foreground">
          {fix.mergedAt ? `Merged ${formatDateTime(fix.mergedAt)}, commit ` : 'Commit '}
          <span className="font-mono">{shortSha(fix.mergeSha ?? fix.headSha)}</span>
        </span>
      </div>
      {fix.riskReasons.length > 0 ? (
        <p className="break-words text-sm text-muted-foreground">
          Touches {fix.riskReasons.join(', ')}.
        </p>
      ) : null}
      {fix.notAsRecorded && fix.state === 'open' ? (
        <p className="break-words text-sm">
          The engine will not merge this pull request: {fix.notAsRecorded}. Read it on GitHub, then
          merge or close it there.
        </p>
      ) : null}
      {fix.mergedOutside ? (
        <p className="text-sm text-muted-foreground">
          Merged on GitHub without an approval given here.
        </p>
      ) : null}
      {inQuestion ? (
        <p className="text-sm text-muted-foreground">
          Its files and tests are in the question above.
        </p>
      ) : (
        <ChangeEvidence fix={fix} />
      )}
      {fix.releases.length > 0 ? (
        <div>
          <h4 className="text-xs text-muted-foreground">Where it is live</h4>
          <ul className="mt-1 flex flex-col gap-1">
            {fix.releases.map((release) => (
              <ReleaseRow key={release.surface} release={release} now={now} />
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

function EventRow({ event }: { event: ConsoleIssueEvent }) {
  const moved = event.kind === 'status_changed' && event.toStatus !== null;
  return (
    <li className="border-t border-border py-2 text-sm">
      <p>
        {moved && event.toStatus
          ? `${event.fromStatus ? `From “${ISSUE_STATUS_LABEL[event.fromStatus]}” to` : 'Status:'} “${ISSUE_STATUS_LABEL[event.toStatus]}”`
          : eventLabel(event.kind)}
      </p>
      {event.note ? <p className="break-words text-muted-foreground">{event.note}</p> : null}
      <p className="text-xs text-muted-foreground">
        {actorName(event)}, {formatDateTime(event.createdAt)}
      </p>
    </li>
  );
}

function reportSummary(issue: ConsoleIssueDetail, now: number): string {
  const told =
    issue.notifiedReports > 0
      ? ` ${count(issue.notifiedReports, 'person has', 'people have')} been told about the fix.`
      : '';
  const last = issue.lastReportedAt ? `, the last one ${formatAgo(issue.lastReportedAt, now)}` : '';
  return `${count(issue.reportCount, 'report', 'reports')} from ${count(issue.accountCount, 'account', 'accounts')}${last}.${told}`;
}

function Body({
  issue,
  viewer,
  now,
}: {
  issue: ConsoleIssueDetail;
  viewer: ImprovementViewer;
  now: number;
}) {
  const action = useConsoleAction();
  const waiting = issue.approvals.filter((approval) => approval.state === 'pending');
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{issue.ref}</span>
          <Mark tone={severityTone(issue.severity)}>{SEVERITY_LABEL[issue.severity]}</Mark>
          <Mark tone={issue.status === 'reopened' ? 'warning' : 'plain'}>
            {ISSUE_STATUS_LABEL[issue.status]}
          </Mark>
          {issue.agentsWaitForPerson ? <Mark tone="warning">Agents wait for you</Mark> : null}
        </div>
        <h2 className="break-words text-h3">{issue.title}</h2>
        {issue.duplicateOf ? (
          <p className="text-sm">
            Part of <IssueLink issue={issue.duplicateOf} />
          </p>
        ) : null}
        <ProblemActions issue={issue} viewer={viewer} action={action} />
      </header>

      {waiting.map((approval) => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          viewer={viewer}
          now={now}
          action={action}
          namesIssue={false}
        />
      ))}

      <Part title="What happens">
        <Prose>{issue.problem}</Prose>
        <Described label="What should happen" text={issue.expected} />
        <Described label="How to make it happen" text={issue.reproduction} />
        <Described label="Cause" text={issue.rootCause} />
        <Described label="How it was solved" text={issue.resolution} />
        <Facts
          facts={[
            { label: 'Kind', value: ISSUE_KIND_LABEL[issue.kind] },
            { label: 'Apps', value: surfaceList(issue.surfaces) },
            { label: 'Parts of the product', value: issue.components.join(', ') || 'None named' },
            {
              label: 'Risk of a fix',
              value: issue.riskClass ? RISK_LABEL[issue.riskClass] : 'Not known yet',
            },
            { label: 'With', value: issue.assigneeName ?? 'Nobody' },
            {
              label: 'Came back',
              value:
                issue.reopenedCount === 0 ? 'Never' : count(issue.reopenedCount, 'time', 'times'),
            },
          ]}
        />
      </Part>

      <Part title="Fixes">
        {issue.fixes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No fix yet.</p>
        ) : (
          issue.fixes.map((fix) => (
            <FixCard
              key={fix.id}
              fix={fix}
              now={now}
              inQuestion={waiting.some((approval) => approval.fix?.id === fix.id)}
            />
          ))
        )}
      </Part>

      <Part title="Work by agents">
        {issue.tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">No agent has worked on it yet.</p>
        ) : (
          issue.tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              viewer={viewer}
              now={now}
              action={action}
              namesIssue={false}
            />
          ))
        )}
      </Part>

      <Part title="Reports">
        <p className="text-sm text-muted-foreground">
          {reportSummary(issue, now)}
          {viewer.mayReadReports && issue.reportCount > 0 ? (
            <>
              {' '}
              <Link href={consoleHref('reports', { reported: issue.id })} className={LINK_CLASS}>
                Read what people wrote
              </Link>
            </>
          ) : null}
        </p>
        <ul>
          {issue.reports.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              viewer={viewer}
              now={now}
              action={action}
              namesIssue={false}
            />
          ))}
        </ul>
        {issue.reportCount > issue.reports.length ? (
          <p className="text-sm text-muted-foreground">
            Showing the newest {issue.reports.length}.
          </p>
        ) : null}
      </Part>

      {issue.duplicates.length > 0 ? (
        <Part title="Joined into this one">
          <ul className="flex flex-col gap-1 text-sm">
            {issue.duplicates.map((duplicate) => (
              <li key={duplicate.id}>
                <IssueLink issue={duplicate} />
              </li>
            ))}
          </ul>
        </Part>
      ) : null}

      {issue.relatedRecords.length > 0 ? (
        <Part title="Earlier work that reads like it">
          <ul className="flex flex-col gap-1 text-sm">
            {issue.relatedRecords.map((record) => (
              <li key={`${record.kind}:${record.ref}`} className="break-words">
                {HISTORY_KIND_LABEL[record.kind]} {record.ref}: {record.title} ({record.state})
              </li>
            ))}
          </ul>
        </Part>
      ) : null}

      <Part title="History">
        <ul>
          {issue.events.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </ul>
      </Part>
    </div>
  );
}

export function ProblemDetail({
  issueId,
  viewer,
  now,
  backHref,
}: {
  issueId: string;
  viewer: ImprovementViewer;
  now: number;
  backHref: string;
}) {
  const issue = useIssue(issueId);
  return (
    <div className="flex flex-col gap-4">
      <p>
        <Link href={backHref} className={LONE_LINK_CLASS}>
          All problems
        </Link>
      </p>
      {issue.isPending ? (
        <Loading what="the problem" />
      ) : !issue.data ? (
        <LoadError error={issue.error} what="The problem" onRetry={issue.refetch} />
      ) : (
        <>
          <StaleNotice show={issue.isError} />
          <Body issue={issue.data} viewer={viewer} now={now} />
        </>
      )}
    </div>
  );
}

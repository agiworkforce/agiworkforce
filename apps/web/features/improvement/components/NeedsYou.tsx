'use client';

import Link from 'next/link';
import type { ImprovementAttentionItem } from '@agiworkforce/cloud-contracts/improvement';

import type { ConsoleOverview } from '@/lib/improvement/console/contract';
import { consoleHref } from '@/lib/improvement/console/paths';

import { count, formatSpend } from '../lib/format';
import { ISSUE_KIND_LABEL, SURFACE_LABEL } from '../lib/labels';
import { useApprovals, useOverview } from '../lib/queries';
import { useConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { mayDecide } from './ApprovalCard';
import { PendingApprovals } from './Approvals';
import { Facts, LONE_LINK_CLASS, LoadError, Loading, Mark, StaleNotice } from './ConsoleParts';

const APPROVALS_INLINE = 3;

const LEVEL: Readonly<
  Record<ImprovementAttentionItem['level'], { label: string; tone: 'danger' | 'warning' | 'plain' }>
> = {
  critical: { label: 'Now', tone: 'danger' },
  warning: { label: 'Today', tone: 'warning' },
  normal: { label: 'When you can', tone: 'plain' },
};

/** What needs the person, worst first. Each entry is a link to where it is dealt with. */
export function AttentionList({ items }: { items: readonly ImprovementAttentionItem[] }) {
  if (items.length === 0) {
    return <p className="py-3 text-sm text-muted-foreground">Nothing needs you right now.</p>;
  }
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
      {items.map((item) => (
        <li key={`${item.kind}:${item.title}`}>
          <Link
            href={item.href}
            prefetch={false}
            className="flex min-h-11 flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Mark tone={LEVEL[item.level].tone}>{LEVEL[item.level].label}</Mark>
            <span className="min-w-0 flex-1 basis-56">
              <span className="block break-words text-sm font-medium">{item.title}</span>
              {item.detail ? (
                <span className="block break-words text-sm text-muted-foreground">
                  {item.detail}
                </span>
              ) : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Day({ day }: { day: ConsoleOverview['day'] }) {
  return (
    <section aria-labelledby="improvement-day" className="flex flex-col gap-3">
      <h2 id="improvement-day" className="text-h4">
        Last 24 hours
      </h2>
      <Facts
        facts={[
          { label: 'Reports in', value: day.reports },
          { label: 'Read by the analyst', value: day.analyzed },
          { label: 'New problems', value: day.newIssues },
          { label: 'Reports of known problems', value: day.duplicates },
          { label: 'Problems that came back', value: day.regressions },
          {
            label: 'Engineering tasks',
            value: `${day.tasksSucceeded} done, ${day.tasksFailed} stopped`,
          },
          { label: 'Fixes merged', value: day.fixesMerged },
          { label: 'Problems fixed', value: day.issuesResolved },
          { label: 'Spent on models', value: formatSpend(day.spentMicrousd) },
        ]}
      />
    </section>
  );
}

function Economics({ economics }: { economics: ConsoleOverview['economics'] }) {
  return (
    <section aria-labelledby="improvement-cost" className="flex flex-col gap-3">
      <h2 id="improvement-cost" className="text-h4">
        Cost, last {economics.windowDays} days
      </h2>
      <Facts
        facts={[
          { label: 'Per report read', value: formatSpend(economics.costPerReportMicrousd) },
          {
            label: 'Per search for a cause',
            value: formatSpend(economics.costPerInvestigationMicrousd),
          },
          {
            label: 'Per problem fixed',
            value: formatSpend(economics.costPerResolvedIssueMicrousd),
          },
          { label: 'Reading reports, in total', value: formatSpend(economics.triageMicrousd) },
          { label: 'Engineering, in total', value: formatSpend(economics.engineeringMicrousd) },
        ]}
      />
    </section>
  );
}

const CELL = 'py-2 pr-4 text-left text-sm';

function Trends({ overview }: { overview: ConsoleOverview }) {
  const { surfaces, kinds } = overview.trends;
  const { helpful, unhelpful } = overview.answers;
  return (
    <section aria-labelledby="improvement-trends" className="flex flex-col gap-3">
      <h2 id="improvement-trends" className="text-h4">
        What people report, last {overview.economics.windowDays} days
      </h2>
      {surfaces.length === 0 && kinds.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reports in this time.</p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2">
          <table className="w-full self-start">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={`${CELL} font-medium`}>
                  App
                </th>
                <th scope="col" className={`${CELL} font-medium`}>
                  Reports
                </th>
                <th scope="col" className={`${CELL} font-medium`}>
                  Open problems
                </th>
              </tr>
            </thead>
            <tbody>
              {surfaces.map((row) => (
                <tr key={row.surface} className="border-b border-border">
                  <th scope="row" className={`${CELL} font-normal`}>
                    {SURFACE_LABEL[row.surface]}
                  </th>
                  <td className={`${CELL} tabular-nums`}>{row.reports}</td>
                  <td className={`${CELL} tabular-nums`}>{row.open}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full self-start">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={`${CELL} font-medium`}>
                  Kind
                </th>
                <th scope="col" className={`${CELL} font-medium`}>
                  Reports
                </th>
              </tr>
            </thead>
            <tbody>
              {kinds.map((row) => (
                <tr key={row.kind} className="border-b border-border">
                  <th scope="row" className={`${CELL} font-normal`}>
                    {ISSUE_KIND_LABEL[row.kind]}
                  </th>
                  <td className={`${CELL} tabular-nums`}>{row.reports}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Answers rated by people: {count(helpful, 'thumbs up', 'thumbs up')},{' '}
        {count(unhelpful, 'thumbs down', 'thumbs down')}.
      </p>
    </section>
  );
}

export function NeedsYou({ viewer, now }: { viewer: ImprovementViewer; now: number }) {
  const overview = useOverview();
  const approvals = useApprovals();
  const action = useConsoleAction();
  if (overview.isPending) return <Loading what="what needs you" />;
  if (!overview.data) {
    return <LoadError error={overview.error} what="The overview" onRetry={overview.refetch} />;
  }
  const mine = (approvals.data?.pending ?? []).filter((approval) => mayDecide(approval, viewer));
  return (
    <div className="flex flex-col gap-8">
      <StaleNotice show={overview.isError} />
      <AttentionList items={overview.data.attention} />
      {action.outlet}
      {mine.length > 0 ? (
        <section aria-labelledby="improvement-decide" className="flex flex-col gap-3">
          <h2 id="improvement-decide" className="text-h4">
            Decide now
          </h2>
          <PendingApprovals
            pending={mine.slice(0, APPROVALS_INLINE)}
            viewer={viewer}
            now={now}
            action={action}
          />
          {mine.length > APPROVALS_INLINE ? (
            <Link href={consoleHref('approvals')} className={LONE_LINK_CLASS}>
              See all {mine.length} decisions
            </Link>
          ) : null}
        </section>
      ) : null}
      <Day day={overview.data.day} />
      <Economics economics={overview.data.economics} />
      <Trends overview={overview.data} />
    </div>
  );
}

'use client';

import { useCallback, useId, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_ISSUE_STATUSES,
  IMPROVEMENT_SEVERITIES,
  IMPROVEMENT_SURFACES,
  IMPROVEMENT_VERDICTS,
} from '@agiworkforce/cloud-contracts/improvement';
import { cn, useTablistKeyboard } from '@agiworkforce/ui';

import { PageTitle } from '@shared/components/PaneTitle';
import { useNow } from '@/features/support-desk/lib/use-now';
import { ISSUE_GROUPS, REPORT_GROUPS, TASK_GROUPS } from '@/lib/improvement/console/contract';
import {
  CONSOLE_SECTIONS,
  consoleHref,
  type ConsoleSection,
} from '@/lib/improvement/console/paths';

import { SECTION_LABEL } from '../lib/labels';
import { useOverview } from '../lib/queries';
import type { ImprovementViewer } from '../lib/viewer';
import { Agents } from './Agents';
import { Approvals } from './Approvals';
import { EngineState } from './EngineState';
import { Engineering } from './Engineering';
import { NeedsYou } from './NeedsYou';
import { LONE_LINK_CLASS } from './ConsoleParts';
import { ProblemDetail } from './ProblemDetail';
import { Problems } from './Problems';
import { Reports } from './Reports';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return value !== null && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

const uuidOf = (value: string | null) => (value && UUID.test(value) ? value : undefined);

/** Every filter lives in the address, so a view can be shared and the back button works. */
function problemFilters(params: URLSearchParams) {
  return {
    group: pick(params.get('group'), ISSUE_GROUPS) ?? 'open',
    q: params.get('q')?.trim().slice(0, 200) || undefined,
    status: pick(params.get('status'), IMPROVEMENT_ISSUE_STATUSES),
    kind: pick(params.get('kind'), IMPROVEMENT_ISSUE_KINDS),
    surface: pick(params.get('surface'), IMPROVEMENT_SURFACES),
    severity: pick(params.get('severity'), IMPROVEMENT_SEVERITIES),
  };
}

function reportFilters(params: URLSearchParams) {
  return {
    group: pick(params.get('reports'), REPORT_GROUPS) ?? 'all',
    surface: pick(params.get('surface'), IMPROVEMENT_SURFACES),
    verdict: pick(params.get('verdict'), IMPROVEMENT_VERDICTS),
    issueId: uuidOf(params.get('reported')),
  };
}

/**
 * The improvement console: what needs the founder first, then the problems, the reports they
 * come from, the engineering on them, the decisions and the AI employees.
 */
export default function ImprovementConsole({ viewer }: { viewer: ImprovementViewer }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const params = useMemo(() => new URLSearchParams(search.toString()), [search]);
  const now = useNow();
  const overview = useOverview();
  const tabs = useId();

  const sections = useMemo(
    () => CONSOLE_SECTIONS.filter((name) => name !== 'reports' || viewer.mayReadReports),
    [viewer.mayReadReports],
  );
  const section = pick(params.get('section'), sections) ?? 'needs-you';
  const issueId = section === 'problems' ? uuidOf(params.get('issue')) : undefined;

  const show = useCallback(
    (next: ConsoleSection) => router.replace(consoleHref(next), { scroll: false }),
    [router],
  );
  const onFilter = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const tabId = useCallback((index: number) => `${tabs}-tab-${index}`, [tabs]);
  const active = sections.indexOf(section);
  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: sections.length,
    active,
    onSelect: (index) => show(sections[index] ?? 'needs-you'),
    tabId,
  });
  const panelId = `${tabs}-panel`;
  const needsYou = overview.data?.attention.length ?? 0;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="flex flex-col gap-3">
        <a href={viewer.homeHref} className={LONE_LINK_CLASS}>
          Back to the console
        </a>
        <PageTitle>Product improvement</PageTitle>
        <EngineState engine={overview.data?.engine ?? null} viewer={viewer} now={now} />
      </header>
      <div
        role="tablist"
        aria-label="Product improvement"
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-2"
      >
        {sections.map((name, index) => (
          <button
            key={name}
            id={tabId(index)}
            type="button"
            role="tab"
            aria-selected={name === section}
            aria-controls={panelId}
            tabIndex={tabIndexFor(index)}
            onClick={() => show(name)}
            className={cn(
              'min-h-9 rounded-full border px-4 text-sm tabular-nums transition-colors pointer-coarse:min-h-11 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
              name === section
                ? 'border-foreground bg-accent text-accent-foreground'
                : 'border-border text-muted-foreground hover:text-foreground',
            )}
          >
            {name === 'needs-you' && needsYou > 0
              ? `${SECTION_LABEL[name]} ${needsYou}`
              : SECTION_LABEL[name]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(active)}
        tabIndex={0}
        className="min-w-0 rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        {section === 'needs-you' ? <NeedsYou viewer={viewer} now={now} /> : null}
        {section === 'problems' && issueId ? (
          <ProblemDetail
            key={issueId}
            issueId={issueId}
            viewer={viewer}
            now={now}
            backHref={consoleHref('problems')}
          />
        ) : null}
        {section === 'problems' && !issueId ? (
          <Problems filters={problemFilters(params)} now={now} onFilter={onFilter} />
        ) : null}
        {section === 'reports' ? (
          <Reports filters={reportFilters(params)} viewer={viewer} now={now} onFilter={onFilter} />
        ) : null}
        {section === 'engineering' ? (
          <Engineering
            viewer={viewer}
            now={now}
            group={pick(params.get('tasks'), TASK_GROUPS) ?? 'all'}
            onGroup={(group) => onFilter({ tasks: group === 'all' ? null : group })}
          />
        ) : null}
        {section === 'approvals' ? <Approvals viewer={viewer} now={now} /> : null}
        {section === 'agents' ? <Agents viewer={viewer} /> : null}
      </div>
    </div>
  );
}

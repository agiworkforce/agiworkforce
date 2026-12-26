'use client';

import { translateUiPlural } from '@agiworkforce/ui';
import { useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { formatCredits, getProviderDisplayLabel, usageWorkloadLabel } from '@agiworkforce/types';

import { WorkspaceSpendLimit } from './WorkspaceSpendLimit';
import {
  useWorkspaceUsage,
  type UsageBreakdownOmitted,
  type UsageBreakdownRow,
  type UsageDayRow,
} from '../hooks/use-workspace-usage';
import { useTeamMembers } from '@/features/settings/hooks/use-settings-queries';
import { toUserMessage } from '@/lib/user-error-message';

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
} as const;

const WINDOWS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
] as const;

function compact(n: number): string {
  return n.toLocaleString();
}

function utcDayLabel(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return day;
  return `${date.toLocaleDateString(undefined, { timeZone: 'UTC' })} UTC`;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 px-5 py-4">
      <span className="text-caption font-medium" style={{ color: 'var(--text-3)' }}>
        {label}
      </span>
      <span className="text-xl font-semibold tabular-nums" style={{ color: 'var(--text-1)' }}>
        {value}
      </span>
      {note ? (
        <span className="text-caption" style={{ color: 'var(--text-3)' }}>
          {note}
        </span>
      ) : null}
    </div>
  );
}

/**
 * A bar per day, sized against the busiest day in the window.
 *
 * Deliberately not a charting library: the shape an administrator needs from a
 * spend series is "is it flat or is it climbing", and that reads at a glance
 * from relative height without shipping a dependency to draw it.
 */
function Sparkline({ days }: { days: UsageDayRow[] }) {
  if (days.length === 0) return null;
  const peak = Math.max(...days.map((d) => d.credits), 1);

  return (
    <div
      className="flex h-16 items-end gap-[2px] px-5 pb-4"
      role="img"
      aria-label="Daily credits used"
    >
      {days.map((day) => (
        <span
          key={day.day}
          title={`${utcDayLabel(day.day)}, ${formatCredits(day.credits)}`}
          style={{
            flex: 1,
            minWidth: 2,
            height: `${Math.max(2, (day.credits / peak) * 100)}%`,
            background: 'var(--text-3)',
            borderRadius: 'var(--corner-detail)',
          }}
        />
      ))}
    </div>
  );
}

function activeMembersValue(active: number, seatsInUse: number | null): string {
  return seatsInUse === null ? compact(active) : `${compact(active)} / ${compact(seatsInUse)}`;
}

function BreakdownTable({
  title,
  caption,
  rows,
  labelFor,
  ranked = false,
  omitted,
}: {
  title: string;
  caption: string;
  rows: UsageBreakdownRow[];
  labelFor?: (key: string) => string;
  ranked?: boolean;
  omitted?: UsageBreakdownOmitted;
}) {
  const headingId = `${title.toLowerCase().replace(/\s+/g, '-')}-heading`;

  return (
    <section style={cardStyle} aria-labelledby={headingId}>
      <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
        <h2 id={headingId} className="text-h5" style={{ color: 'var(--text-1)' }}>
          {title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          {caption}
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs" style={{ color: 'var(--text-3)' }}>
          Nothing in this window.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: 'var(--text-3)' }}>
                {ranked ? <th className="w-12 px-5 py-2 font-medium">Rank</th> : null}
                <th className="px-5 py-2 font-medium">Name</th>
                <th className="px-5 py-2 text-end font-medium">Turns</th>
                <th className="px-5 py-2 text-end font-medium">Tokens in</th>
                <th className="px-5 py-2 text-end font-medium">Tokens out</th>
                <th className="px-5 py-2 text-end font-medium">Credits</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.key} style={{ borderTop: '1px solid var(--settings-border)' }}>
                  {ranked ? (
                    <td className="px-5 py-2.5 tabular-nums" style={{ color: 'var(--text-3)' }}>
                      {index + 1}
                    </td>
                  ) : null}
                  <td
                    className="max-w-[16rem] truncate px-5 py-2.5"
                    style={{ color: 'var(--text-1)' }}
                  >
                    {labelFor ? labelFor(row.key) : row.key}
                  </td>
                  <td
                    className="px-5 py-2.5 text-end tabular-nums"
                    style={{ color: 'var(--text-2)' }}
                  >
                    {compact(row.requests)}
                  </td>
                  <td
                    className="px-5 py-2.5 text-end tabular-nums"
                    style={{ color: 'var(--text-2)' }}
                  >
                    {compact(row.inputTokens)}
                  </td>
                  <td
                    className="px-5 py-2.5 text-end tabular-nums"
                    style={{ color: 'var(--text-2)' }}
                  >
                    {compact(row.outputTokens)}
                  </td>
                  <td
                    className="px-5 py-2.5 text-end tabular-nums"
                    style={{ color: 'var(--text-1)' }}
                  >
                    {formatCredits(row.credits)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {omitted && omitted.requests > 0 ? (
        <p
          className="border-t px-5 py-3 text-xs leading-relaxed"
          style={{ borderColor: 'var(--settings-border)', color: 'var(--text-3)' }}
        >
          {`Showing the top ${rows.length}. ${compact(omitted.requests)} more turns and ${formatCredits(omitted.credits)} are not listed here; the totals above include them.`}
        </p>
      ) : null}
    </section>
  );
}

export function WorkspaceUsageAnalytics() {
  const [days, setDays] = useState<number>(30);
  const { data, isPending, isError, error, refetch } = useWorkspaceUsage(days);
  const members = useTeamMembers(data?.usage.organizationId);
  const memberName = (userId: string) => {
    const member = members.data?.find((entry) => entry.userId === userId);
    return member ? member.name || member.email : userId;
  };

  if (isPending) {
    return (
      <div
        role="status"
        style={{ ...cardStyle, padding: 'var(--space-5)', color: 'var(--text-3)', fontSize: 13 }}
      >
        Loading workspace usage…
      </div>
    );
  }

  if (isError) {
    return (
      <div style={{ ...cardStyle, padding: 'var(--space-5)' }}>
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          We could not load your workspace usage
        </p>
        <p className="mt-1.5 text-xs" style={{ color: 'var(--text-3)' }}>
          {toUserMessage(error, 'Could not load workspace usage.')}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (data === null) {
    return (
      <div style={{ ...cardStyle, padding: 'var(--space-5)' }}>
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          You do not administer this workspace
        </p>
        <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          Per-member usage is limited to owners and admins.
        </p>
      </div>
    );
  }

  const { usage } = data;
  const empty = usage.totals.requests === 0;
  const activeMembers = usage.members.active;
  const creditsPerActiveMember =
    activeMembers > 0 ? formatCredits(usage.totals.credits / activeMembers) : 'None';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {WINDOWS.map((window) => (
            <button
              key={window.days}
              type="button"
              aria-pressed={days === window.days}
              onClick={() => setDays(window.days)}
              className="rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{
                borderColor: 'var(--settings-border)',
                background: days === window.days ? 'var(--surface-active)' : undefined,
                color: days === window.days ? 'var(--text-1)' : 'var(--text-3)',
              }}
            >
              {window.label}
            </button>
          ))}
        </div>
        <a
          href={`/api/settings/organization/usage-analytics/export?from=${encodeURIComponent(usage.from)}&to=${encodeURIComponent(usage.to)}&dimension=daily`}
          download
          className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
        >
          <Download aria-hidden className="h-3.5 w-3.5" />
          Export daily CSV
        </a>
      </div>

      <section style={cardStyle} aria-labelledby="totals-heading">
        <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
          <h2 id="totals-heading" className="text-h5" style={{ color: 'var(--text-1)' }}>
            Managed cloud usage
          </h2>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
            Settled requests only. Totals may change as pending ones settle.
          </p>
        </div>
        <div
          className="grid grid-cols-2 divide-x md:grid-cols-3"
          style={{ borderColor: 'var(--settings-border)' }}
        >
          <Stat label="Credits used" value={formatCredits(usage.totals.credits)} />
          <Stat
            label="Active members"
            value={activeMembersValue(activeMembers, usage.members.seatsInUse)}
            {...(usage.members.seatsInUse === null ? {} : { note: 'Out of seats in use' })}
          />
          <Stat label="Avg credits / active member" value={creditsPerActiveMember} />
          <Stat label="Turns" value={compact(usage.totals.requests)} />
          <Stat label="Tokens in" value={compact(usage.totals.inputTokens)} />
          <Stat label="Tokens out" value={compact(usage.totals.outputTokens)} />
        </div>
        <div className="px-5 pb-4 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          <p>
            Updated{' '}
            <time dateTime={usage.freshness.asOf}>
              {new Date(usage.freshness.asOf).toLocaleString()}
            </time>
          </p>
          {usage.freshness.unsettledRequests > 0 ? (
            <p role="status" className="mt-1">
              {translateUiPlural(
                'settings',
                'counts.requestsAwaitingSettlement',
                usage.freshness.unsettledRequests,
                {
                  one: '{{value}} request is awaiting settlement. Their final usage is not included above.',
                  other:
                    '{{value}} requests are awaiting settlement. Their final usage is not included above.',
                },
                { value: compact(usage.freshness.unsettledRequests) },
              )}
            </p>
          ) : null}
        </div>
        <Sparkline days={usage.daily} />
      </section>

      {empty ? (
        <div style={cardStyle} className="flex flex-col items-center gap-2 px-5 py-10 text-center">
          <BarChart3 aria-hidden className="h-5 w-5" style={{ color: 'var(--text-3)' }} />
          <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
            No settled Cloud usage in this window
          </p>
          <p className="max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
            Settled Cloud usage only. Activity on local models or your own key is not included.
          </p>
        </div>
      ) : (
        <>
          <BreakdownTable
            title="By member"
            caption="Credits by member, most first. What anyone asked is never shown."
            rows={usage.byMember}
            labelFor={memberName}
            omitted={usage.omitted.byMember}
            ranked
          />
          <BreakdownTable
            title="By product area"
            caption="Chat, tasks, Deep Research, Code and browser tasks. Older turns show as not attributed."
            rows={usage.byWorkload}
            omitted={usage.omitted.byWorkload}
            labelFor={usageWorkloadLabel}
          />
          <BreakdownTable
            title="By model"
            caption="Where the credits go, which is usually the fastest lever on a workspace bill."
            rows={usage.byModel}
            omitted={usage.omitted.byModel}
          />
          <BreakdownTable
            title="By provider"
            caption="Grouped by upstream provider."
            rows={usage.byProvider}
            labelFor={getProviderDisplayLabel}
            omitted={usage.omitted.byProvider}
          />
        </>
      )}

      <WorkspaceSpendLimit />
    </div>
  );
}

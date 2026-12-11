'use client';

import { useMemo, useState } from 'react';
import { useUserActivity, type UserActivity } from '@features/settings/hooks/use-settings-queries';

const ACTIVITY_LIMIT = 50;
const VISIBLE_GROUPS = 5;
const PANEL_TITLE = 'Recent activity';
const PANEL_EXPLANATION =
  'Recent account events, newest first. Revoke a session above if something looks unfamiliar.';

interface ActivityGroup {
  id: string;
  sentence: string;
  device: string | null;
  createdAt: string;
  count: number;
}

/**
 * Consecutive identical events are one line with a count. Opening a pane that
 * reads the same sentence eleven times tells the reader nothing eleven times.
 */
export function groupConsecutiveActivity(
  activities: readonly UserActivity[],
): readonly ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const activity of activities) {
    const last = groups.at(-1);
    if (last && last.sentence === activity.sentence && last.device === activity.device) {
      last.count += 1;
      continue;
    }
    groups.push({
      id: activity.id,
      sentence: activity.sentence,
      device: activity.device,
      createdAt: activity.createdAt,
      count: 1,
    });
  }
  return groups;
}

const headingStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 600,
  color: 'var(--text-1)',
  margin: '0 0 var(--space-3)',
};

function formatWhen(createdAt: string): string {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return '';
  return at.toLocaleString();
}

/**
 * The account's own security activity, from the record the server already keeps.
 * It sits under Active sessions because it answers the question a reader has
 * once they have looked at that list: what happened on this account, not just
 * what is signed in right now.
 */
export function RecentActivityPanel() {
  const { data, isPending, error, refetch } = useUserActivity(ACTIVITY_LIMIT);
  const groups = useMemo(() => groupConsecutiveActivity(data ?? []), [data]);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? groups : groups.slice(0, VISIBLE_GROUPS);

  return (
    <div data-testid="recent-activity-panel">
      <h2 style={headingStyle}>{PANEL_TITLE}</h2>
      <p
        style={{
          margin: '0 0 var(--space-3)',
          fontSize: 12,
          color: 'var(--text-3)',
          lineHeight: 1.55,
        }}
      >
        {PANEL_EXPLANATION}
      </p>

      {isPending ? (
        <div
          role="status"
          style={{ padding: 'var(--space-2) 0', fontSize: 13, color: 'var(--text-3)' }}
        >
          Loading recent activity…
        </div>
      ) : error ? (
        <div>
          <p
            role="alert"
            style={{
              margin: '0 0 var(--space-3)',
              fontSize: 13,
              color: 'var(--chat-destructive-text)',
            }}
          >
            Recent activity could not be loaded.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            style={{
              minHeight: 32,
              padding: '0 var(--space-3)',
              fontSize: 13,
              color: 'var(--text-1)',
              background: 'transparent',
              border: '1px solid var(--settings-border)',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </div>
      ) : groups.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-3)' }}>
          Nothing recorded on this account yet.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {shown.map((group) => (
            <li
              key={group.id}
              className="grid grid-cols-1 items-start gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-4"
              style={{
                padding: 'var(--space-3) 0',
                borderTop: '1px solid var(--settings-border)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <span
                  style={{
                    display: 'block',
                    fontSize: 13,
                    color: 'var(--text-1)',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {group.sentence}
                  {group.count > 1 ? (
                    <span style={{ color: 'var(--text-3)' }}>{` \u00d7${group.count}`}</span>
                  ) : null}
                </span>
                {group.device ? (
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)' }}>
                    {group.device}
                  </span>
                ) : null}
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-3)', whiteSpace: 'nowrap' }}>
                {formatWhen(group.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {groups.length > VISIBLE_GROUPS ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
          style={{
            minHeight: 32,
            marginTop: 'var(--space-2)',
            padding: '0 var(--space-3)',
            fontSize: 13,
            color: 'var(--text-1)',
            background: 'transparent',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
          }}
        >
          {showAll ? 'Show fewer' : `Show all ${groups.length}`}
        </button>
      ) : null}
    </div>
  );
}

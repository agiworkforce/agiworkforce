import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { recordIssueEvent, type IssueActor } from '../issue-service';
import { safeText } from '../tasks/safe-text';

import { ApprovalNeedsPersonError, AreaNotPausedError } from './errors';

/**
 * Where autonomous work is stopped. An area is a component of the product, or an app when
 * the problem names no component. A pause covers every problem that names its area either
 * way, so pausing an app stops the work on all of its components.
 */

const AREA_MAX = 80;
const REASON_MAX = 600;

interface Located {
  readonly components: readonly string[];
  readonly surfaces: readonly string[];
}

/** The areas a fault in this problem's fix puts in doubt. */
export function issueAreas(issue: Located): string[] {
  const named = issue.components.length > 0 ? issue.components : issue.surfaces;
  return [...new Set(named.map((area) => area.trim().slice(0, AREA_MAX)))].filter(
    (area) => area !== '' && area !== 'other',
  );
}

export function pausedAreasOf(issue: Located, paused: ReadonlySet<string>): string[] {
  return [...new Set([...issue.components, ...issue.surfaces])]
    .map((area) => area.trim().slice(0, AREA_MAX))
    .filter((area) => paused.has(area));
}

export async function readPausedAreas(db: DatabaseAdapter): Promise<ReadonlySet<string>> {
  const rows = await db.query<{ area: string }>(
    'select area from public.improvement_area_pauses where closed_at is null',
  );
  return new Set(rows.map((row) => row.area));
}

/** Stops autonomous work in an area. Already stopped, it keeps its first reason. */
export async function pauseArea(
  tx: DatabaseAdapter,
  input: { area: string; reason: string; issueId?: string | null; actor: IssueActor },
): Promise<{ paused: boolean }> {
  const area = input.area.trim().slice(0, AREA_MAX);
  if (area === '') return { paused: false };
  const rows = await tx.query(
    `insert into public.improvement_area_pauses (area, reason, issue_id)
     values ($1, $2, $3::uuid)
     on conflict (area) where closed_at is null do nothing
     returning id`,
    [area, safeText(input.reason, REASON_MAX) || 'Stopped', input.issueId ?? null],
  );
  const paused = rows.length > 0;
  if (paused && input.issueId) {
    await recordIssueEvent(tx, {
      issueId: input.issueId,
      kind: 'area_paused',
      actor: input.actor,
      note: input.reason,
      detail: { area },
    });
  }
  return { paused };
}

/** Pauses every area of one problem: what a fix that came back or failed in production does. */
export async function pauseAreasOfIssue(
  tx: DatabaseAdapter,
  input: { issue: Located & { readonly id: string }; reason: string; actor: IssueActor },
): Promise<string[]> {
  const paused: string[] = [];
  for (const area of issueAreas(input.issue)) {
    const result = await pauseArea(tx, {
      area,
      reason: input.reason,
      issueId: input.issue.id,
      actor: input.actor,
    });
    if (result.paused) paused.push(area);
  }
  return paused;
}

/** Only a person lets agents back into an area. */
export async function resumeArea(
  tx: DatabaseAdapter,
  input: { area: string; actor: IssueActor },
): Promise<void> {
  if (input.actor.kind !== 'staff') throw new ApprovalNeedsPersonError();
  const area = input.area.trim().slice(0, AREA_MAX);
  const [closed] = await tx.query<{ issue_id: string | null }>(
    `update public.improvement_area_pauses set closed_at = now(), closed_by = $2
      where area = $1 and closed_at is null
      returning issue_id`,
    [area, input.actor.id],
  );
  if (!closed) throw new AreaNotPausedError(area);
  if (closed.issue_id) {
    await recordIssueEvent(tx, {
      issueId: closed.issue_id,
      kind: 'area_resumed',
      actor: input.actor,
      detail: { area },
    });
  }
}

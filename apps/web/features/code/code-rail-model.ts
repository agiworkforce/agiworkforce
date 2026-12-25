import {
  approvedRootId,
  type DeveloperSessionGroup,
  type LocalDeveloperSession,
} from '@agiworkforce/local-runtime-contract';
import {
  cloudCodeRepositoryLabel,
  cloudCodeSessionIsBusy,
  type CloudCodeSession,
} from '@agiworkforce/types';
import { localSessionIsArchived, localSessionMarker, type LocalSessionMarker } from './local-code';

/** What a row says instead of its age, on this device and in the cloud alike. */
export type RailState = LocalSessionMarker;

export type RailTone = 'strong' | 'plain' | 'quiet';

const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const DAYS_PER_WEEK = 7;
const DAYS_PER_YEAR = 365;
const RECENT_MS = HOURS_PER_DAY * MINUTES_PER_HOUR * MINUTE_MS;
const SEPARATOR = '/';

export function railStateWaits(state: RailState | null): boolean {
  return state === 'needs-approval' || state === 'needs-input';
}

/**
 * A cloud session's state. A running turn comes first, because the approval it
 * waited for has just been answered. A server that does not say whether an
 * approval waits leaves the row with what else is known.
 */
export function cloudRailState(session: CloudCodeSession): RailState | null {
  if (session.archivedAt || session.state === 'closed') return null;
  if (cloudCodeSessionIsBusy(session)) return 'running';
  if (session.awaitingApproval === true) return 'needs-approval';
  return session.state === 'failed' ? 'failed' : null;
}

/** How long ago, in the few letters a row has room for: now, 4m, 2h, 3d, 2w, 1y. */
export function compactAge(at: string, now: number): string {
  const elapsed = now - Date.parse(at);
  if (Number.isNaN(elapsed)) return '';
  const minutes = Math.floor(elapsed / MINUTE_MS);
  if (minutes < 1) return 'now';
  if (minutes < MINUTES_PER_HOUR) return `${minutes}m`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours < HOURS_PER_DAY) return `${hours}h`;
  const days = Math.floor(hours / HOURS_PER_DAY);
  if (days < DAYS_PER_WEEK) return `${days}d`;
  if (days < DAYS_PER_YEAR) return `${Math.floor(days / DAYS_PER_WEEK)}w`;
  return `${Math.floor(days / DAYS_PER_YEAR)}y`;
}

/**
 * How strongly a row's title reads. Nothing records when a session was last
 * opened, so a row that changed in the last day stands in for one not seen yet.
 */
export function railTone(state: RailState | null, updatedAt: string, now: number): RailTone {
  if (state !== null) return 'plain';
  return now - Date.parse(updatedAt) < RECENT_MS ? 'strong' : 'quiet';
}

export interface LocalRailRow {
  session: LocalDeveloperSession;
  state: RailState | null;
  folder: string;
  branch: string | null;
}

export interface LocalRailFolder {
  rootId: string;
  name: string;
  /** False for a worktree listed without its folder, as a search does. */
  startsSessions: boolean;
  /** The folder and its worktrees, for what each of them has to say. */
  groups: DeveloperSessionGroup[];
  rows: LocalRailRow[];
}

function byPinThenRecent(a: LocalRailRow, b: LocalRailRow): number {
  const pinned = Number(b.session.pinned === true) - Number(a.session.pinned === true);
  return pinned !== 0 ? pinned : b.session.updatedAt.localeCompare(a.session.updatedAt);
}

/**
 * The sessions on this device: the ones that wait for the reader, then the rest
 * under the folder they work in. A worktree belongs to its folder, so its
 * sessions stand there and their branch tells them apart. Each session is
 * listed once.
 */
export function localRail(
  groups: readonly DeveloperSessionGroup[],
  activity: Readonly<Record<string, RailState | null>>,
): { waiting: LocalRailRow[]; folders: LocalRailFolder[] } {
  const waiting: LocalRailRow[] = [];
  const folders = new Map<string, LocalRailFolder>();
  const listed = new Set<string>();

  for (const group of groups) {
    const rootId = approvedRootId(group.rootId);
    const isFolder = group.worktree === undefined;
    const folder = folders.get(rootId) ?? {
      rootId,
      name: group.name,
      startsSessions: false,
      groups: [],
      rows: [],
    };
    if (isFolder) {
      folder.name = group.name;
      folder.startsSessions = true;
    }
    folder.groups.push(group);
    folders.set(rootId, folder);

    for (const session of group.sessions) {
      if (session.location === 'cloud' || listed.has(session.id)) continue;
      listed.add(session.id);
      const state = localSessionIsArchived(session)
        ? null
        : localSessionMarker(session, activity[session.id]);
      const row = { session, state, folder: folder.name, branch: group.branch };
      (railStateWaits(state) ? waiting : folder.rows).push(row);
    }
  }

  for (const folder of folders.values()) folder.rows.sort(byPinThenRecent);
  return { waiting: waiting.sort(byPinThenRecent), folders: [...folders.values()] };
}

export interface CloudRailRepository {
  /** Null for the sessions that have no repository. */
  url: string | null;
  name: string | null;
  /** Owner and name, where the short name alone would not say which one. */
  fullName: string | null;
  sessions: CloudCodeSession[];
}

/** The cloud sessions: the ones that wait for the reader, then the rest by repository. */
export function cloudRail(sessions: readonly CloudCodeSession[]): {
  waiting: CloudCodeSession[];
  repositories: CloudRailRepository[];
} {
  const waiting: CloudCodeSession[] = [];
  const byLabel = new Map<string | null, CloudRailRepository>();
  const namedTimes = new Map<string, number>();

  for (const session of sessions) {
    if (railStateWaits(cloudRailState(session))) {
      waiting.push(session);
      continue;
    }
    const label = session.repositoryUrl ? cloudCodeRepositoryLabel(session.repositoryUrl) : null;
    const known = byLabel.get(label);
    if (known) {
      known.sessions.push(session);
      continue;
    }
    const name = label === null ? null : (label.split(SEPARATOR).at(-1) ?? label);
    if (name !== null) namedTimes.set(name, (namedTimes.get(name) ?? 0) + 1);
    byLabel.set(label, { url: session.repositoryUrl, name, fullName: label, sessions: [session] });
  }

  const repositories = [...byLabel.values()].map((repository) =>
    repository.name !== null && (namedTimes.get(repository.name) ?? 0) > 1
      ? { ...repository, name: repository.fullName }
      : repository,
  );
  return {
    waiting,
    repositories: [
      ...repositories.filter((repository) => repository.name !== null),
      ...repositories.filter((repository) => repository.name === null),
    ],
  };
}

import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';

/**
 * The one owner of "Allow for this task". The service worker holds every such grant here; the side
 * panel keeps none and asks by message. No other module decides who holds one.
 *
 * Owner. A grant belongs to one task and is never passed on. A task's name is the id of the chat
 * reply that asked (`siteTaskOf`). An id is made once, for one chat of one account, and never used
 * again. A run that a reply starts is part of that reply's task. A run the person started from the
 * composer has no name: it is never offered such a grant and works on approved sites only.
 *
 * - Create: only the person's press on the site card, for the task that asked, one site at a time.
 * - Use: only a caller that names the owner. Another task on the same site is asked for itself, and a
 *   caller with no task (a run from the composer, the in-page assistant, a shortcut, a schedule, the
 *   paired desktop) never counts a grant. Where a run has been is no permission: it asks again here.
 * - Renew: only the owner's own run, while it is at work, paused for the person or waiting in line.
 *   Without one a grant ends 30 minutes after it was given.
 * - End: the reply ends or is stopped; its tab closes or leaves the site while none of its runs is
 *   going; the person blocks the site; its panel or the last panel closes; the account changes; the
 *   worker restarts (nothing here is stored). Only the owner's runs lose it.
 * - Nothing else touches it: opening another chat, coming back, starting, queueing, pausing or
 *   resuming a task, or the end of another task on the same site.
 */

export const TASK_SITE_GRANT_MAX_MS = 30 * 60_000;
/** How long a grant goes on at a time once it is past its limit and its own task still runs. */
export const TASK_SITE_GRANT_RENEWAL_MS = 60_000;
/** The renewal is decided this long before the grant would end, so it never lapses under the task. */
const RENEWAL_LEAD_MS = 5_000;
const GRANT_ID_PATTERN = /^site_once_[A-Za-z0-9_-]{8,128}$/;
const MAX_NAME_LENGTH = 200;

export type SiteUse = 'read' | 'act';

export interface TaskSiteGrant {
  readonly grantId: string;
  /** The task that owns the grant, as `siteTaskOf` names it. */
  readonly task: string;
  /** The side panel the person answered in. */
  readonly panelId: string;
  readonly origin: string;
  /** The tab the person was asked about. */
  readonly tabId: number;
  readonly use: SiteUse;
  /** Chrome's access to the site came with this grant, so it goes when the last grant for it ends. */
  hostPermissionAdded: boolean;
  expiresAtMs: number;
}

export interface TaskSiteGrantHost {
  /** Whether a run of this task is at work, paused for the person or waiting in line. */
  goesOn(task: string): boolean;
  /** Called once a grant no longer counts; `heir` is another live grant for the same site. */
  ended(grant: TaskSiteGrant, heir: TaskSiteGrant | null): Promise<void> | void;
}

/** A run's name as the owner of a grant: the reply that started it, or none. */
export function siteTaskOf(run: {
  callerHandoff?: { streamId: string } | undefined;
}): string | undefined {
  return run.callerHandoff?.streamId;
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_NAME_LENGTH;
}

export class TaskSiteGrants {
  private readonly grants = new Map<string, TaskSiteGrant>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private cleanup: Promise<void> = Promise.resolve();
  private host: TaskSiteGrantHost = { goesOn: () => false, ended: () => undefined };

  connect(host: TaskSiteGrantHost): void {
    this.host = host;
  }

  /** Records the person's answer; null when the request does not name a task, a site and a tab. */
  give(input: {
    grantId: unknown;
    task: unknown;
    panelId: unknown;
    origin: unknown;
    tabId: unknown;
    use: unknown;
    hostPermissionAdded?: unknown;
  }): TaskSiteGrant | null {
    const { grantId, task, panelId, tabId, use } = input;
    const origin =
      typeof input.origin === 'string' ? normalizeApprovedSiteOrigin(input.origin) : null;
    if (
      typeof grantId !== 'string' ||
      !GRANT_ID_PATTERN.test(grantId) ||
      this.grants.has(grantId) ||
      !isName(task) ||
      !isName(panelId) ||
      !origin ||
      typeof tabId !== 'number' ||
      !Number.isSafeInteger(tabId) ||
      tabId < 0 ||
      (use !== 'read' && use !== 'act')
    )
      return null;
    const grant: TaskSiteGrant = {
      grantId,
      task,
      panelId,
      origin,
      tabId,
      use,
      hostPermissionAdded: input.hostPermissionAdded === true,
      expiresAtMs: Date.now() + TASK_SITE_GRANT_MAX_MS,
    };
    this.grants.set(grantId, grant);
    this.watch(grant);
    return grant;
  }

  /** Whether the task named holds a live grant for the site. No name, no grant. */
  covers(task: string | undefined, origin: string, use: SiteUse = 'act'): boolean {
    const site = normalizeApprovedSiteOrigin(origin);
    return (
      site !== null &&
      this.live(task).some(
        (grant) => grant.origin === site && (use === 'read' || grant.use === use),
      )
    );
  }

  /** The sites the task named may act on. */
  sitesOf(task: string | undefined): string[] {
    return [
      ...new Set(
        this.live(task)
          .filter((grant) => grant.use === 'act')
          .map((grant) => grant.origin),
      ),
    ];
  }

  /** Every site under a live grant, whoever owns it: Chrome's own access to it stays until then. */
  sitesHeld(): string[] {
    return [...new Set([...this.grants.values()].map((grant) => grant.origin))];
  }

  endGrant(grantId: string): Promise<void> {
    return this.end((grant) => grant.grantId === grantId);
  }

  endTask(task: string): Promise<void> {
    return this.end((grant) => grant.task === task);
  }

  endPanel(panelId: string): Promise<void> {
    return this.end((grant) => grant.panelId === panelId);
  }

  /** The tab closed (no address) or shows another page. A task with a run going judges that itself. */
  tabMoved(tabId: number, url?: string): Promise<void> {
    const origin = url === undefined ? null : normalizeApprovedSiteOrigin(url);
    return this.end(
      (grant) => grant.tabId === tabId && grant.origin !== origin && !this.host.goesOn(grant.task),
    );
  }

  endSites(matches: (origin: string) => boolean): Promise<void> {
    return this.end((grant) => matches(grant.origin));
  }

  endAll(): Promise<void> {
    return this.end(() => true);
  }

  /** Waits for ended grants to be cleaned up, so a new answer is never undone by an old ending. */
  settled(): Promise<void> {
    return this.cleanup;
  }

  private live(task: string | undefined): TaskSiteGrant[] {
    if (task === undefined) return [];
    const now = Date.now();
    return [...this.grants.values()].filter(
      (grant) => grant.task === task && grant.expiresAtMs > now,
    );
  }

  private watch(grant: TaskSiteGrant): void {
    clearTimeout(this.timers.get(grant.grantId));
    const now = Date.now();
    if (grant.expiresAtMs - now <= RENEWAL_LEAD_MS && this.host.goesOn(grant.task))
      grant.expiresAtMs = now + TASK_SITE_GRANT_RENEWAL_MS + RENEWAL_LEAD_MS;
    const left = grant.expiresAtMs - now;
    if (left <= 0) {
      void this.endGrant(grant.grantId);
      return;
    }
    this.timers.set(
      grant.grantId,
      setTimeout(() => this.watch(grant), left > RENEWAL_LEAD_MS ? left - RENEWAL_LEAD_MS : left),
    );
  }

  private end(matches: (grant: TaskSiteGrant) => boolean): Promise<void> {
    const ended = [...this.grants.values()].filter(matches);
    for (const grant of ended) {
      this.grants.delete(grant.grantId);
      clearTimeout(this.timers.get(grant.grantId));
      this.timers.delete(grant.grantId);
    }
    for (const grant of ended) {
      const heir = [...this.grants.values()].find((other) => other.origin === grant.origin) ?? null;
      if (heir && grant.hostPermissionAdded) heir.hostPermissionAdded = true;
      const done = Promise.resolve(this.host.ended(grant, heir)).catch(() => undefined);
      this.cleanup = this.cleanup.then(() => done);
    }
    return this.cleanup;
  }
}

export const taskSiteGrants = new TaskSiteGrants();

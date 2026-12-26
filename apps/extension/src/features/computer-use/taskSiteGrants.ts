import {
  sameManagedCloudOwner,
  type ManagedCloudOwner,
} from '../cloud-bridge/managedCloudAuthority';
import { normalizeApprovedSiteOrigin } from '../options/site-allowlist';
import { ONE_TIME_SITE_GRANT_MAX_MS, ONE_TIME_SITE_GRANT_RENEWAL_MS } from './oneTimeSiteGrants';

export interface BrowserTaskGrantContext {
  streamId: string;
  generation: number;
  owner: ManagedCloudOwner;
}

export interface BrowserTaskSiteGrant {
  origin: string;
  tabId: number;
  scope: 'read' | 'act';
  grantId?: string;
  release: () => Promise<void>;
  /** Whether the worker has kept the grant past its limit, because its task still runs. */
  goesOn?: () => Promise<boolean>;
}

interface HeldGrant extends BrowserTaskSiteGrant {
  context: BrowserTaskGrantContext;
  expiresAtMs: number;
  timer: ReturnType<typeof setTimeout>;
}

export class BrowserTaskSiteGrants {
  /** `runsOffScreen` names a reply that goes on while the panel shows another chat: it keeps its grants. */
  constructor(private readonly runsOffScreen: (streamId: string) => boolean = () => false) {}

  private held = new Set<HeldGrant>();
  private cleanup: Promise<void> = Promise.resolve();

  settled(): Promise<void> {
    return this.cleanup;
  }

  async get(
    context: BrowserTaskGrantContext,
    origin: string,
    tabId: number,
    scope: 'read' | 'act',
  ): Promise<BrowserTaskSiteGrant | null> {
    for (const grant of [...this.held])
      if (grant.expiresAtMs <= Date.now()) await this.settle(grant);
    await this.releaseWhere(
      (grant) =>
        !sameManagedCloudOwner(grant.context.owner, context.owner) ||
        (grant.context.generation !== context.generation &&
          !this.runsOffScreen(grant.context.streamId)),
    );
    return (
      [...this.held].find(
        (grant) =>
          grant.context.streamId === context.streamId &&
          grant.origin === origin &&
          grant.tabId === tabId &&
          (scope === 'read' || grant.scope === 'act'),
      ) ?? null
    );
  }

  retain(context: BrowserTaskGrantContext, grant: BrowserTaskSiteGrant): void {
    const held: HeldGrant = {
      ...grant,
      context: { ...context, owner: { ...context.owner } },
      expiresAtMs: Date.now() + ONE_TIME_SITE_GRANT_MAX_MS,
      timer: setTimeout(() => void this.settle(held), ONE_TIME_SITE_GRANT_MAX_MS),
    };
    this.held.add(held);
  }

  private async settle(held: HeldGrant): Promise<void> {
    const goesOn = (await held.goesOn?.().catch(() => false)) === true;
    if (!this.held.has(held)) return;
    if (!goesOn) return this.releaseWhere((entry) => entry === held);
    clearTimeout(held.timer);
    held.expiresAtMs = Date.now() + ONE_TIME_SITE_GRANT_RENEWAL_MS;
    held.timer = setTimeout(() => void this.settle(held), ONE_TIME_SITE_GRANT_RENEWAL_MS);
  }

  /** The chat on screen changes: what its own replies were allowed ends with them. */
  releaseOnScreen(): Promise<void> {
    return this.releaseWhere((grant) => !this.runsOffScreen(grant.context.streamId));
  }

  releaseTask(streamId?: string): Promise<void> {
    return this.releaseWhere(
      (grant) => streamId === undefined || grant.context.streamId === streamId,
    );
  }

  releaseTab(tabId: number, url?: string): Promise<void> {
    const origin = url === undefined ? null : normalizeApprovedSiteOrigin(url);
    return this.releaseWhere((grant) => grant.tabId === tabId && grant.origin !== origin);
  }

  releaseGrant(grant: BrowserTaskSiteGrant): Promise<void> {
    return this.releaseWhere((held) => held === grant);
  }

  discard(release: () => Promise<void>): Promise<void> {
    this.cleanup = this.cleanup.then(async () => {
      await Promise.allSettled([Promise.resolve().then(release)]);
    });
    return this.cleanup;
  }

  private releaseWhere(matches: (grant: HeldGrant) => boolean): Promise<void> {
    const removed = [...this.held].filter(matches);
    for (const grant of removed) {
      this.held.delete(grant);
      clearTimeout(grant.timer);
    }
    if (removed.length === 0) return this.cleanup;
    return this.discard(async () => {
      await Promise.allSettled(removed.map(async (grant) => grant.release()));
    });
  }
}

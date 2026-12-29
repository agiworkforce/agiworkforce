/**
 * The agent home: one E2B desktop per person and agent whose environment is
 * `computer` (docs/specs/cloud-computer-agent/README.md). It runs while a turn
 * drives it, pauses itself after AGENT_HOME_IDLE_MS without a step, and wakes
 * by connect. Its disk is the person's home for that agent: the browser
 * profile, sign-ins and files survive every pause.
 *
 * Every wake installs and runs the in-home lockdown as root
 * (`agent-home-lockdown.ts`). It brings the desktop back after a
 * filesystem-only resume (a cold boot) and re-applies the privilege, egress and
 * display lockdown, before the agent is given any step; a failed check refuses
 * the wake.
 *
 * Machine seconds are reserved per wake and settled per interval through the
 * same sandbox metering every other sandbox uses. A sandbox that paused itself
 * on idle is settled at the moment it paused, read from its last activity.
 */
import 'server-only';

import { getPlanMaxSandboxes, SANDBOX_MINIMUM_FUNDED_RUN_MS } from '@agiworkforce/types';
import { logger } from '@/lib/logger';

import {
  getSandboxComputeMicrousdPerSecond,
  markSandboxComputeStarted,
  meterSandboxComputeInterval,
  releaseSandboxComputeReservation,
  reserveSandboxComputeInterval,
  type SandboxComputeReservationRecord,
} from './compute-metering';
import { e2bExecutionEnabled } from './gate';
import { AGENT_HOME_TEMPLATE_ENV, agentHomeComputeShape } from './templates';
import {
  AGENT_HOME_METADATA_KEY,
  deleteAgentHomeMappingsForAgent,
  deleteE2BSession,
  getE2BSession,
  managedCloudAgentHomeScope,
  saveE2BSession,
  withUserSandboxLock,
  type E2BSession,
} from './session-store';
import { clearAgentHomeControl } from './agent-home-control';
import { applyAgentHomeLockdown, type AgentHomeSiteRules } from './agent-home-lockdown';

export const AGENT_HOME_DISPLAY = ':0';
export const AGENT_HOME_SCREEN = { width: 1280, height: 800 } as const;
export const AGENT_HOME_IDLE_MS = 5 * 60_000;
export const AGENT_HOME_HOLD_MS = 30 * 60_000;
const MILLISECONDS_PER_SECOND = 1_000;
const MIB_PER_GIB = 1_024;

/**
 * Private, link-local and carrier-grade ranges the home's browser and shell
 * may not reach: the open web stays reachable, other machines on E2B's network
 * and cloud metadata endpoints do not.
 */
export const AGENT_HOME_DENIED_EGRESS = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '169.254.0.0/16',
  '100.64.0.0/10',
] as const;

export { AGENT_HOME_TEMPLATE_ENV };

export function agentHomeTemplate(): string | null {
  return process.env[AGENT_HOME_TEMPLATE_ENV]?.trim() || null;
}

export function agentHomeAvailable(): boolean {
  return e2bExecutionEnabled() && agentHomeTemplate() !== null;
}

/** What the home's session record keeps beyond any sandbox's. */
export interface AgentHomeSession extends E2BSession {
  /** When the last step or view kept the home awake; it pauses itself AGENT_HOME_IDLE_MS later. */
  lastActivityMs?: number;
  /** The thread whose turns run here, for attributing machine seconds. */
  conversationId?: string;
}

export interface AgentHomeSandbox {
  readonly sandboxId: string;
  readonly commands: {
    run(
      cmd: string,
      opts?: {
        user?: string;
        envs?: Record<string, string>;
        timeoutMs?: number;
        cwd?: string;
        background?: boolean;
      },
    ): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  };
  readonly files: {
    read(path: string, opts: { format: 'bytes'; user?: string }): Promise<Uint8Array>;
    read(path: string, opts?: { format?: 'text'; user?: string }): Promise<string>;
    write(path: string, data: string, opts?: { user?: string }): Promise<unknown>;
    list(path: string, opts?: { user?: string }): Promise<Array<{ name: string; type?: string }>>;
  };
  setTimeout(timeoutMs: number): Promise<void>;
  getHost(port: number): string;
}

interface SandboxInfoLike {
  state: string;
  cpuCount?: number;
  memoryMB?: number;
  metadata?: Record<string, string>;
  sandboxId: string;
}

interface DesktopSandboxStatics {
  create(
    template: string,
    opts: Record<string, unknown>,
  ): Promise<AgentHomeSandbox & { sandboxId: string }>;
  connect(sandboxId: string, opts: { timeoutMs: number }): Promise<AgentHomeSandbox>;
  pause(sandboxId: string): Promise<boolean>;
  kill(sandboxId: string): Promise<boolean>;
  getInfo(sandboxId: string): Promise<SandboxInfoLike>;
  list(opts: { query: { metadata?: Record<string, string>; state?: string[] } }): {
    hasNext: boolean;
    nextItems(): Promise<SandboxInfoLike[]>;
  };
}

async function importDesktopSandbox(): Promise<DesktopSandboxStatics | null> {
  try {
    const { Sandbox } = await import('@e2b/desktop');
    return Sandbox as unknown as DesktopSandboxStatics;
  } catch (err) {
    logger.warn({ err }, '[agent-home] @e2b/desktop unavailable; fail-closed');
    return null;
  }
}

export type AgentHomeState = 'none' | 'asleep' | 'ready' | 'broken';

export interface AgentHomeStatus {
  state: AgentHomeState;
}

export type AgentHomeUnavailable =
  'not-configured' | 'busy' | 'over-quota' | 'no-capacity' | 'billing' | 'provider-error';

export type AgentHomeWake =
  | { ok: true; sandbox: AgentHomeSandbox; created: boolean }
  | { ok: false; reason: AgentHomeUnavailable; message: string };

export interface AgentHomeOwner {
  userId: string;
  agentId: string;
  planTier: string;
  conversationId?: string;
  /** The turn's workspace site rules for the home's browser; omitted keeps the ones it holds. */
  siteRules?: AgentHomeSiteRules;
}

const UNAVAILABLE_MESSAGES: Readonly<Record<AgentHomeUnavailable, string>> = {
  'not-configured': 'The cloud computer is not available on this server.',
  busy: 'The cloud computer is starting for another request. Try again in a moment.',
  'over-quota': 'Your usage limit does not cover cloud computer time right now.',
  'no-capacity':
    "Your plan's sandboxes are all in use. Close a running Code session or computer and try again.",
  billing: 'Cloud computer time could not be reserved. Try again shortly.',
  'provider-error': 'The cloud computer could not be started. Try again shortly.',
};

function unavailable(reason: AgentHomeUnavailable): AgentHomeWake {
  return { ok: false, reason, message: UNAVAILABLE_MESSAGES[reason] };
}

function fundedMs(session: AgentHomeSession): number {
  const rate = session.computeMicrousdPerSecond ?? 0;
  const reservation = session.computeReservation;
  if (!reservation || rate <= 0) return 0;
  return Math.floor((reservation.estimatedCostMicrousd / rate) * MILLISECONDS_PER_SECOND);
}

/**
 * When an open interval's seconds stopped: now if the sandbox still runs,
 * otherwise when it paused itself (last activity plus the idle window), never
 * past what its reservation funded.
 */
export function agentHomeIntervalEndMs(
  session: AgentHomeSession,
  running: boolean,
  nowMs: number,
): number {
  const startedAtMs = session.activeSinceMs ?? nowMs;
  const fundedEndMs = startedAtMs + fundedMs(session);
  const idleEndMs = (session.lastActivityMs ?? startedAtMs) + AGENT_HOME_IDLE_MS;
  const end = running ? nowMs : Math.min(nowMs, idleEndMs);
  return Math.max(startedAtMs, Math.min(end, fundedEndMs));
}

async function settleOpenInterval(
  owner: Pick<AgentHomeOwner, 'userId' | 'agentId'>,
  session: AgentHomeSession,
  endedAtMs: number,
  reason: 'pause' | 'kill' | 'reclaim',
): Promise<AgentHomeSession> {
  if (typeof session.activeSinceMs !== 'number') return session;
  await meterSandboxComputeInterval({
    userId: owner.userId,
    sandboxId: session.sandboxId,
    ...(session.conversationId ? { conversationId: session.conversationId } : {}),
    ...(session.computeMicrousdPerSecond === undefined
      ? {}
      : { snapshotMicrousdPerSecond: session.computeMicrousdPerSecond }),
    ...(session.computeReservation ? { reservation: session.computeReservation } : {}),
    startedAtMs: session.activeSinceMs,
    endedAtMs,
    reason,
  });
  const {
    activeSinceMs: _closed,
    computeReservation: _settled,
    lastActivityMs: _idle,
    ...rest
  } = session;
  return rest;
}

/** The home's state, settling an interval the sandbox closed by pausing itself. */
export async function agentHomeStatus(
  owner: Pick<AgentHomeOwner, 'userId' | 'agentId'>,
  nowMs: number = Date.now(),
): Promise<AgentHomeStatus> {
  const scope = managedCloudAgentHomeScope(owner.userId, owner.agentId);
  const session = (await getE2BSession(scope)) as AgentHomeSession | null;
  if (!session) return { state: 'none' };
  const Sandbox = await importDesktopSandbox();
  if (!Sandbox) return { state: 'broken' };
  let info: SandboxInfoLike;
  try {
    info = await Sandbox.getInfo(session.sandboxId);
  } catch (err) {
    logger.warn({ err, ...owner }, '[agent-home] home not found at the provider');
    return { state: 'broken' };
  }
  if (info.state === 'paused') {
    if (typeof session.activeSinceMs === 'number') {
      const settled = await settleOpenInterval(
        owner,
        session,
        agentHomeIntervalEndMs(session, false, nowMs),
        'pause',
      );
      await saveE2BSession(scope, settled);
    }
    return { state: 'asleep' };
  }
  return { state: 'ready' };
}

/** The running sandbox's own size when the provider reports it, else the template's. */
async function shapeOf(
  info: SandboxInfoLike | null,
): Promise<{ vcpuCount?: number; memoryGib?: number }> {
  if (info?.cpuCount && info.memoryMB) {
    return { vcpuCount: info.cpuCount, memoryGib: info.memoryMB / MIB_PER_GIB };
  }
  const template = await agentHomeComputeShape();
  return {
    ...(template.vcpuCount === null ? {} : { vcpuCount: template.vcpuCount }),
    ...(template.memoryGib === null ? {} : { memoryGib: template.memoryGib }),
  };
}

async function reserveWake(
  owner: AgentHomeOwner,
  template: string,
  microusdPerSecond: number,
): Promise<
  | { ok: true; reservation: SandboxComputeReservationRecord; ttlMs: number }
  | { ok: false; reason: AgentHomeUnavailable }
> {
  const reserved = await reserveSandboxComputeInterval({
    userId: owner.userId,
    planTier: owner.planTier,
    templateId: template,
    ...(owner.conversationId ? { conversationId: owner.conversationId } : {}),
    microusdPerSecond,
    ttlMs: AGENT_HOME_HOLD_MS,
  });
  if (reserved.outcome === 'refused') {
    const { status, freeReason } = reserved.error;
    const ownLimit = (status === 402 || status === 429) && freeReason !== 'capacity_busy';
    return { ok: false, reason: ownLimit ? 'over-quota' : 'billing' };
  }
  if (reserved.ttlMs < SANDBOX_MINIMUM_FUNDED_RUN_MS) {
    await releaseSandboxComputeReservation({
      userId: owner.userId,
      reservation: reserved.reservation,
      reason: 'agent_home_underfunded',
    });
    return { ok: false, reason: 'over-quota' };
  }
  return { ok: true, reservation: reserved.reservation, ttlMs: reserved.ttlMs };
}

async function bringDesktopUp(
  sandbox: AgentHomeSandbox,
  siteRules: AgentHomeSiteRules,
): Promise<boolean> {
  return (await applyAgentHomeLockdown(sandbox, siteRules)).ok;
}

async function findUnmappedHome(
  Sandbox: DesktopSandboxStatics,
  owner: AgentHomeOwner,
): Promise<string | null> {
  try {
    const paginator = Sandbox.list({
      query: {
        metadata: { userId: owner.userId, [AGENT_HOME_METADATA_KEY]: owner.agentId },
        state: ['running', 'paused'],
      },
    });
    while (paginator.hasNext) {
      const page = await paginator.nextItems();
      const found = page[0];
      if (found) return found.sandboxId;
    }
  } catch (err) {
    logger.warn({ err, ...owner }, '[agent-home] could not look for an unmapped home');
  }
  return null;
}

async function countUserSandboxes(Sandbox: DesktopSandboxStatics, userId: string): Promise<number> {
  const paginator = Sandbox.list({ query: { metadata: { userId }, state: ['running', 'paused'] } });
  let count = 0;
  while (paginator.hasNext) count += (await paginator.nextItems()).length;
  return count;
}

/**
 * Wakes the home, creating it on first use. Runs under the person's sandbox
 * lock so two turns never create two homes. On success the home is running,
 * its desktop is up and locked down, and an interval is open and funded.
 */
export async function wakeAgentHome(
  owner: AgentHomeOwner,
  nowMs: () => number = Date.now,
): Promise<AgentHomeWake> {
  const template = agentHomeTemplate();
  if (!template || !e2bExecutionEnabled()) return unavailable('not-configured');
  const Sandbox = await importDesktopSandbox();
  if (!Sandbox) return unavailable('not-configured');
  const scope = managedCloudAgentHomeScope(owner.userId, owner.agentId);

  const guarded = await withUserSandboxLock(scope, async (): Promise<AgentHomeWake> => {
    let session = (await getE2BSession(scope)) as AgentHomeSession | null;
    if (!session) {
      const adopted = await findUnmappedHome(Sandbox, owner);
      if (adopted) session = { sandboxId: adopted, contexts: {} };
    }

    let info: SandboxInfoLike | null = null;
    if (session) {
      try {
        info = await Sandbox.getInfo(session.sandboxId);
      } catch (err) {
        logger.warn({ err, ...owner }, '[agent-home] mapped home is gone; it is recreated');
        if (typeof session.activeSinceMs === 'number') {
          await settleOpenInterval(
            owner,
            session,
            agentHomeIntervalEndMs(session, false, nowMs()),
            'kill',
          );
        }
        await deleteE2BSession(scope);
        session = null;
      }
    }

    // An interval the sandbox closed itself (idle pause) is settled first; one
    // still running keeps going while its reservation funds the idle window.
    if (session && typeof session.activeSinceMs === 'number') {
      const running = info?.state === 'running';
      const leftMs = (session.activeSinceMs ?? 0) + fundedMs(session) - nowMs();
      if (!running || leftMs < AGENT_HOME_IDLE_MS) {
        session = await settleOpenInterval(
          owner,
          session,
          agentHomeIntervalEndMs(session, running, nowMs()),
          'pause',
        );
      }
    }

    const rate = getSandboxComputeMicrousdPerSecond(await shapeOf(info));
    let reservation = session?.computeReservation;
    let microusdPerSecond = session?.computeMicrousdPerSecond ?? rate;
    let reservedNow = false;
    if (!session || typeof session.activeSinceMs !== 'number') {
      if (rate <= 0) {
        logger.error(
          { ...owner },
          '[agent-home] machine time has no price; refusing (fail-closed)',
        );
        return unavailable('billing');
      }
      const reserved = await reserveWake(owner, template, rate);
      if (!reserved.ok) return unavailable(reserved.reason);
      reservation = reserved.reservation;
      microusdPerSecond = rate;
      reservedNow = true;
    }
    const abandon = async (why: string): Promise<void> => {
      if (reservedNow && reservation) {
        await releaseSandboxComputeReservation({ userId: owner.userId, reservation, reason: why });
      }
    };

    let sandbox: AgentHomeSandbox;
    let created = false;
    try {
      if (session) {
        sandbox = await Sandbox.connect(session.sandboxId, { timeoutMs: AGENT_HOME_IDLE_MS });
      } else {
        // A new home takes one of the plan's sandbox slots like any sandbox,
        // and is never evicted for another, so the slot is checked here.
        if (
          (await countUserSandboxes(Sandbox, owner.userId)) >= getPlanMaxSandboxes(owner.planTier)
        ) {
          await abandon('agent_home_no_capacity');
          return unavailable('no-capacity');
        }
        sandbox = await Sandbox.create(template, {
          resolution: [AGENT_HOME_SCREEN.width, AGENT_HOME_SCREEN.height],
          timeoutMs: AGENT_HOME_IDLE_MS,
          lifecycle: { onTimeout: 'pause' },
          metadata: { userId: owner.userId, [AGENT_HOME_METADATA_KEY]: owner.agentId },
          network: { denyOut: [...AGENT_HOME_DENIED_EGRESS] },
        });
        created = true;
      }
    } catch (err) {
      logger.warn({ err, ...owner }, '[agent-home] home could not be started');
      await abandon('agent_home_start_failed');
      return unavailable('provider-error');
    }

    if (!(await bringDesktopUp(sandbox, owner.siteRules))) {
      await Sandbox.pause(sandbox.sandboxId).catch(() => undefined);
      await abandon('agent_home_desktop_failed');
      if (created) await Sandbox.kill(sandbox.sandboxId).catch(() => undefined);
      return unavailable('provider-error');
    }

    const startedAtMs = nowMs();
    if (reservedNow && reservation) {
      try {
        await markSandboxComputeStarted({ userId: owner.userId, reservation });
      } catch (err) {
        logger.error({ err, ...owner }, '[agent-home] start not recorded; refusing (fail-closed)');
        await Sandbox.pause(sandbox.sandboxId).catch(() => undefined);
        await abandon('agent_home_start_unrecorded');
        return unavailable('billing');
      }
    }

    const next: AgentHomeSession = {
      ...(session ?? { contexts: {} }),
      sandboxId: sandbox.sandboxId,
      contexts: session?.contexts ?? {},
      templateId: template,
      activeSinceMs: reservedNow ? startedAtMs : (session?.activeSinceMs ?? startedAtMs),
      lastActivityMs: startedAtMs,
      computeMicrousdPerSecond: microusdPerSecond,
      ...(reservation ? { computeReservation: reservation } : {}),
      ...(owner.conversationId ? { conversationId: owner.conversationId } : {}),
    };
    await saveE2BSession(scope, next);
    return { ok: true, sandbox, created };
  });

  if (!guarded.locked) return unavailable('busy');
  return guarded.result ?? unavailable('provider-error');
}

/** Keeps a woken home awake for another idle window after a step or a view. */
export async function touchAgentHome(
  owner: Pick<AgentHomeOwner, 'userId' | 'agentId'>,
  sandbox: AgentHomeSandbox,
  nowMs: number = Date.now(),
): Promise<void> {
  const scope = managedCloudAgentHomeScope(owner.userId, owner.agentId);
  const session = (await getE2BSession(scope)) as AgentHomeSession | null;
  if (!session || session.sandboxId !== sandbox.sandboxId) return;
  const leftMs = (session.activeSinceMs ?? nowMs) + fundedMs(session) - nowMs;
  try {
    await sandbox.setTimeout(Math.max(1_000, Math.min(AGENT_HOME_IDLE_MS, leftMs)));
  } catch (err) {
    logger.warn({ err, ...owner }, '[agent-home] idle timeout not extended');
  }
  const touched: AgentHomeSession = { ...session, lastActivityMs: nowMs };
  await saveE2BSession(scope, touched);
}

/** Pauses the home now and settles its interval. */
export async function sleepAgentHome(
  owner: Pick<AgentHomeOwner, 'userId' | 'agentId'>,
  nowMs: () => number = Date.now,
): Promise<boolean> {
  const Sandbox = await importDesktopSandbox();
  if (!Sandbox) return false;
  const scope = managedCloudAgentHomeScope(owner.userId, owner.agentId);
  const session = (await getE2BSession(scope)) as AgentHomeSession | null;
  if (!session) return false;
  try {
    await Sandbox.pause(session.sandboxId);
  } catch (err) {
    logger.warn({ err, ...owner }, '[agent-home] pause failed');
    return false;
  }
  await saveE2BSession(scope, await settleOpenInterval(owner, session, nowMs(), 'pause'));
  return true;
}

/**
 * Throws the home away and starts a clean one. What is lost (open tabs,
 * sign-ins, files in the home) is named to the person before this is called.
 */
export async function recreateAgentHome(
  owner: AgentHomeOwner,
  nowMs: () => number = Date.now,
): Promise<AgentHomeWake> {
  const Sandbox = await importDesktopSandbox();
  if (!Sandbox) return unavailable('not-configured');
  const scope = managedCloudAgentHomeScope(owner.userId, owner.agentId);
  const session = (await getE2BSession(scope)) as AgentHomeSession | null;
  if (session) {
    let running = false;
    try {
      running = (await Sandbox.getInfo(session.sandboxId)).state === 'running';
    } catch {
      running = false;
    }
    try {
      await Sandbox.kill(session.sandboxId);
    } catch (err) {
      logger.warn({ err, ...owner }, '[agent-home] old home could not be killed');
      return unavailable('provider-error');
    }
    if (typeof session.activeSinceMs === 'number') {
      await settleOpenInterval(
        owner,
        session,
        agentHomeIntervalEndMs(session, running, nowMs()),
        'kill',
      );
    }
    await deleteE2BSession(scope);
  }
  return wakeAgentHome(owner, nowMs);
}

/**
 * Destroys the home for good: kills the sandbox, settles its open time and
 * forgets the mapping and the control lock. The sign-ins and files in the home
 * are gone, so the caller has named that loss to the person. The mapping is
 * forgotten even when the kill fails: the reclaim sweep then kills the sandbox
 * as an orphan on its next run, so a failure never keeps the home alive.
 */
export async function destroyAgentHome(
  owner: Pick<AgentHomeOwner, 'userId' | 'agentId'>,
  nowMs: () => number = Date.now,
): Promise<boolean> {
  const Sandbox = await importDesktopSandbox();
  if (!Sandbox) return false;
  const scope = managedCloudAgentHomeScope(owner.userId, owner.agentId);
  const session = (await getE2BSession(scope)) as AgentHomeSession | null;
  if (!session) return true;
  let running = false;
  try {
    running = (await Sandbox.getInfo(session.sandboxId)).state === 'running';
  } catch {
    running = false;
  }
  let killed = true;
  try {
    await Sandbox.kill(session.sandboxId);
  } catch (err) {
    killed = false;
    logger.warn(
      { err, ...owner },
      '[agent-home] home could not be killed; the reclaim sweep kills it as an orphan',
    );
  }
  if (typeof session.activeSinceMs === 'number') {
    await settleOpenInterval(
      owner,
      session,
      agentHomeIntervalEndMs(session, running, nowMs()),
      'kill',
    );
  }
  await deleteE2BSession(scope);
  await clearAgentHomeControl(owner.userId, owner.agentId);
  return killed;
}

async function destroyListedHomes(
  Sandbox: DesktopSandboxStatics,
  metadata: Record<string, string>,
  nowMs: () => number,
): Promise<boolean> {
  let listed: SandboxInfoLike[] = [];
  try {
    const paginator = Sandbox.list({ query: { metadata, state: ['running', 'paused'] } });
    while (paginator.hasNext) listed = listed.concat(await paginator.nextItems());
  } catch (err) {
    logger.warn({ err, metadata }, '[agent-home] homes could not be listed for destruction');
    return false;
  }
  let allDestroyed = true;
  for (const info of listed) {
    const userId = info.metadata?.['userId'];
    const agentId = info.metadata?.[AGENT_HOME_METADATA_KEY];
    if (!userId || !agentId) continue;
    const owner = { userId, agentId };
    // The mapped sandbox goes through destroyAgentHome, which settles its time;
    // an unmapped or replaced one is killed directly.
    const mapped = (await getE2BSession(managedCloudAgentHomeScope(userId, agentId)))?.sandboxId;
    if (mapped === info.sandboxId) {
      if (!(await destroyAgentHome(owner, nowMs))) allDestroyed = false;
      continue;
    }
    try {
      await Sandbox.kill(info.sandboxId);
    } catch (err) {
      allDestroyed = false;
      logger.warn({ err, ...owner }, '[agent-home] unmapped home could not be killed');
    }
  }
  return allDestroyed;
}

/**
 * Every person's home of one agent: an agent that is deleted or retired takes
 * its computers with it, the shared agent's members' included.
 */
export async function destroyAgentHomesForAgent(
  agentId: string,
  nowMs: () => number = Date.now,
): Promise<boolean> {
  const Sandbox = await importDesktopSandbox();
  const destroyed = Sandbox
    ? await destroyListedHomes(Sandbox, { [AGENT_HOME_METADATA_KEY]: agentId }, nowMs)
    : false;
  // Whatever could not be listed or killed loses its mapping here, so the
  // reclaim sweep kills it as an orphan.
  const forgotten = await deleteAgentHomeMappingsForAgent(agentId);
  return destroyed && forgotten.failed === 0;
}

/** Every home a person has, for account erasure. Other sandboxes are left to the reclaim sweep. */
export async function destroyAgentHomesForUser(
  userId: string,
  nowMs: () => number = Date.now,
): Promise<boolean> {
  const Sandbox = await importDesktopSandbox();
  if (!Sandbox) return false;
  return destroyListedHomes(Sandbox, { userId }, nowMs);
}

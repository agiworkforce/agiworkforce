import 'server-only';

import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';

/**
 * Who holds the cloud computer's mouse and keyboard. The agent holds them
 * until the person takes over; while the person holds them the agent takes no
 * step. Every change moves the epoch, so a screenshot taken across a change is
 * known to show a screen the agent no longer controls.
 */
export type AgentHomeControlHolder = 'agent' | 'person';

export interface AgentHomeControl {
  holder: AgentHomeControlHolder;
  epoch: number;
  sinceMs: number;
}

export type AgentHomeControlRead =
  { ok: true; control: AgentHomeControl } | { ok: false; reason: 'unavailable' };

const AGENT_HOLDS_CONTROL: AgentHomeControl = { holder: 'agent', epoch: 0, sinceMs: 0 };

function controlKey(userId: string, agentId: string): string {
  return ['agent-home:control:v1', encodeURIComponent(userId), encodeURIComponent(agentId)].join(
    ':',
  );
}

function lockKey(userId: string, agentId: string): string {
  return [
    'agent-home:control-lock:v1',
    encodeURIComponent(userId),
    encodeURIComponent(agentId),
  ].join(':');
}

function owedKey(userId: string, agentId: string): string {
  return [
    'agent-home:continuation-owed:v1',
    encodeURIComponent(userId),
    encodeURIComponent(agentId),
  ].join(':');
}

function leaseKey(userId: string, agentId: string): string {
  return [
    'agent-home:continuation-lease:v1',
    encodeURIComponent(userId),
    encodeURIComponent(agentId),
  ].join(':');
}

// A change reads, decides and writes; the lock keeps two of them from doing so
// at once. It expires on its own, so a crash cannot hold control hostage.
const CONTROL_LOCK_TTL_SECONDS = 10;
// An unfinished take-over stays owed for a week, then is forgotten.
const OWED_TTL_SECONDS = 7 * 24 * 60 * 60;
// One attempt to start the continuation at a time; a stuck one frees itself.
const LEASE_TTL_SECONDS = 120;

function isControl(value: unknown): value is AgentHomeControl {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    (record['holder'] === 'agent' || record['holder'] === 'person') &&
    typeof record['epoch'] === 'number' &&
    Number.isInteger(record['epoch']) &&
    typeof record['sinceMs'] === 'number'
  );
}

/**
 * The current holder. An unreachable store or an unreadable record reads as
 * unavailable, never as "the agent holds control": the caller then refuses the
 * agent's step, because it cannot rule out that the person is mid-take-over.
 */
export async function readAgentHomeControl(
  userId: string,
  agentId: string,
): Promise<AgentHomeControlRead> {
  const store = getKeyValueStore();
  if (!store) return { ok: false, reason: 'unavailable' };
  try {
    const stored = await store.get<unknown>(controlKey(userId, agentId));
    if (stored === null || stored === undefined) return { ok: true, control: AGENT_HOLDS_CONTROL };
    if (!isControl(stored)) {
      logger.error({ userId, agentId }, '[agent-home] control record unreadable; refusing steps');
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: true, control: stored };
  } catch (err) {
    logger.warn({ err, userId, agentId }, '[agent-home] control state unavailable');
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Hands control to `holder` and moves the epoch. Returns the new state, or
 * null when the store cannot record it (the caller then reports the change as
 * not made rather than letting the screen and the lock disagree).
 *
 * Handing control to whoever already holds it changes nothing and leaves the
 * epoch alone: the executor reads a new epoch as "the person took over" and
 * discards the step in flight, so a repeated return must not look like one.
 */
export async function setAgentHomeControl(
  userId: string,
  agentId: string,
  holder: AgentHomeControlHolder,
  nowMs: number = Date.now(),
): Promise<AgentHomeControl | null> {
  const store = getKeyValueStore();
  if (!store) return null;
  const lock = lockKey(userId, agentId);
  try {
    if (
      !(await store.set(lock, '1', { onlyIfAbsent: true, ttlSeconds: CONTROL_LOCK_TTL_SECONDS }))
    ) {
      return null;
    }
  } catch (err) {
    logger.warn({ err, userId, agentId }, '[agent-home] control lock unavailable');
    return null;
  }
  try {
    const current = await readAgentHomeControl(userId, agentId);
    if (!current.ok) return null;
    if (current.control.holder === holder) return current.control;
    const next: AgentHomeControl = { holder, epoch: current.control.epoch + 1, sinceMs: nowMs };
    await store.set(controlKey(userId, agentId), next);
    return next;
  } catch (err) {
    logger.error({ err, userId, agentId, holder }, '[agent-home] control change not recorded');
    return null;
  } finally {
    await store.delete(lock).catch(() => undefined);
  }
}

/**
 * Records that the person took over, so the agent is owed a continuation when
 * control comes back. Written before the lock moves, and cleared only when a
 * turn has really been started: a return that fails halfway leaves it owed.
 */
export async function markContinuationOwed(userId: string, agentId: string): Promise<boolean> {
  const store = getKeyValueStore();
  if (!store) return false;
  try {
    await store.set(owedKey(userId, agentId), '1', { ttlSeconds: OWED_TTL_SECONDS });
    return true;
  } catch (err) {
    logger.warn({ err, userId, agentId }, '[agent-home] continuation not recorded as owed');
    return false;
  }
}

export type ContinuationClaim = 'owed' | 'not-owed' | 'in-progress' | 'unavailable';

/**
 * Claims the right to start the owed continuation. Exactly one caller gets
 * `owed` however many returns and closes race, because the lease is taken with
 * set-if-absent; everyone else is told it is in progress, or not owed at all.
 */
export async function claimOwedContinuation(
  userId: string,
  agentId: string,
): Promise<ContinuationClaim> {
  const store = getKeyValueStore();
  if (!store) return 'unavailable';
  try {
    if ((await store.get<unknown>(owedKey(userId, agentId))) === null) return 'not-owed';
    const leased = await store.set(leaseKey(userId, agentId), '1', {
      onlyIfAbsent: true,
      ttlSeconds: LEASE_TTL_SECONDS,
    });
    if (!leased) return 'in-progress';
    // Owed is read again under the lease: a claim that finished between the
    // read and the lease has cleared it.
    if ((await store.get<unknown>(owedKey(userId, agentId))) === null) {
      await store.delete(leaseKey(userId, agentId));
      return 'not-owed';
    }
    return 'owed';
  } catch (err) {
    logger.warn({ err, userId, agentId }, '[agent-home] continuation claim unavailable');
    return 'unavailable';
  }
}

/** Ends an attempt: the lease is released, and the debt only when a turn was started. */
export async function settleOwedContinuation(
  userId: string,
  agentId: string,
  started: boolean,
): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    if (started) await store.delete(owedKey(userId, agentId));
    await store.delete(leaseKey(userId, agentId));
  } catch (err) {
    logger.warn({ err, userId, agentId, started }, '[agent-home] continuation not settled');
  }
}

export async function clearAgentHomeControl(userId: string, agentId: string): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    await store.delete(
      controlKey(userId, agentId),
      owedKey(userId, agentId),
      leaseKey(userId, agentId),
    );
  } catch (err) {
    logger.warn({ err, userId, agentId }, '[agent-home] control record not cleared');
  }
}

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
 */
export async function setAgentHomeControl(
  userId: string,
  agentId: string,
  holder: AgentHomeControlHolder,
  nowMs: number = Date.now(),
): Promise<AgentHomeControl | null> {
  const current = await readAgentHomeControl(userId, agentId);
  if (!current.ok) return null;
  const store = getKeyValueStore();
  if (!store) return null;
  const next: AgentHomeControl = { holder, epoch: current.control.epoch + 1, sinceMs: nowMs };
  try {
    await store.set(controlKey(userId, agentId), next);
    return next;
  } catch (err) {
    logger.error({ err, userId, agentId, holder }, '[agent-home] control change not recorded');
    return null;
  }
}

export async function clearAgentHomeControl(userId: string, agentId: string): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    await store.delete(controlKey(userId, agentId));
  } catch (err) {
    logger.warn({ err, userId, agentId }, '[agent-home] control record not cleared');
  }
}

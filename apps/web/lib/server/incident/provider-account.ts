import 'server-only';

import { after } from 'next/server';
import { getProviderDisplayLabel } from '@agiworkforce/types';

import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import { registryTransportForDispatchProvider } from '@/lib/services/aggregator-routing';

import { clearIncident, notifyIncident } from './dispatch';

export type ProviderAccountFault = 'unfunded' | 'rejected';

const RETRY_SECONDS = 10 * 60;
const TOLD_SECONDS = 24 * 60 * 60;
/** An account that refuses some turns and serves others is not back until the refusals stop. */
const RECOVERED_AFTER_MS = 60 * 60 * 1_000;

const WHAT: Readonly<Record<ProviderAccountFault, { title: string; lines: readonly string[] }>> = {
  unfunded: {
    title: 'has no credit left',
    lines: [
      'Turns on its models fail or move to another provider until it is paid.',
      '',
      'NEXT STEP',
      "Add credit in the provider's console and turn on automatic reload. Nothing needs a deploy.",
    ],
  },
  rejected: {
    title: 'refuses our key',
    lines: [
      'Turns on its models fail or move to another provider until the key works.',
      '',
      'NEXT STEP',
      "Check the key in the provider's console. If it was replaced, set the new one in the production settings and start a new deployment.",
    ],
  },
};

const FAULTS = Object.keys(WHAT) as ProviderAccountFault[];

interface FaultMarker {
  faultAtMs: number;
  /** Absent while the alert is being sent, or when it reached nobody. */
  toldAtMs?: number;
}

const quietUntilMs = new Map<string, number>();

/** True once in ten minutes on this instance, so a busy provider costs the store nothing. */
function isDue(key: string, nowMs: number): boolean {
  if (nowMs < (quietUntilMs.get(key) ?? 0)) return false;
  quietUntilMs.set(key, nowMs + RETRY_SECONDS * 1_000);
  return true;
}

function markerKey(provider: string, fault: ProviderAccountFault): string {
  return `agi:provider-account:${provider}:${fault}`;
}

function incidentKey(provider: string, fault: ProviderAccountFault): string {
  return `provider-account:${provider}:${fault}`;
}

function offTheTurn(work: Promise<void>, what: Record<string, string>): void {
  const settled = work.catch((error: unknown) => {
    logger.error({ error, ...what }, 'The state of a provider account could not be reported');
  });
  try {
    after(() => settled);
  } catch {
    void settled;
  }
}

async function claim(marker: string, nowMs: number): Promise<boolean> {
  try {
    const store = getKeyValueStore();
    if (!store) return true;
    const claimed: FaultMarker = { faultAtMs: nowMs };
    if (await store.set(marker, claimed, { onlyIfAbsent: true, ttlSeconds: RETRY_SECONDS })) {
      return true;
    }
    const standing = await store.get<FaultMarker>(marker);
    if (standing?.toldAtMs === undefined) return false;
    const leftSeconds = TOLD_SECONDS - Math.ceil((nowMs - standing.toldAtMs) / 1_000);
    if (leftSeconds > 0) {
      await store.set(marker, { ...standing, faultAtMs: nowMs }, { ttlSeconds: leftSeconds });
    }
    return false;
  } catch (error) {
    logger.warn({ error, marker }, 'Provider account alert marker unavailable; it may repeat');
    return true;
  }
}

async function tellAPerson(
  provider: string,
  fault: ProviderAccountFault,
  nowMs: number,
): Promise<void> {
  const marker = markerKey(provider, fault);
  if (!(await claim(marker, nowMs))) return;
  const environment = deploymentEnvironment();
  const { title, lines } = WHAT[fault];
  const summary = `Our ${getProviderDisplayLabel(provider)} account ${title}`;
  const { delivery } = await notifyIncident({
    key: incidentKey(provider, fault),
    severity: 'warning',
    subject: `[AGI WARNING] ${environment} ${summary}`,
    text: [`Environment: ${environment}`, '', `${summary}.`, ...lines].join('\n'),
  });
  if (delivery === 'delivered') {
    const told: FaultMarker = { faultAtMs: nowMs, toldAtMs: nowMs };
    await getKeyValueStore()?.set(marker, told, { ttlSeconds: TOLD_SECONDS });
  }
}

async function forgetRecoveredFaults(provider: string, nowMs: number): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  for (const fault of FAULTS) {
    const marker = markerKey(provider, fault);
    const standing = await store.get<FaultMarker>(marker);
    if (standing?.toldAtMs === undefined) continue;
    if (nowMs - standing.faultAtMs < RECOVERED_AFTER_MS) continue;
    await store.delete(marker);
    await clearIncident(incidentKey(provider, fault));
  }
}

/**
 * For the company's own accounts only: a person's own key that fails is theirs
 * to fix. Every turn that meets the fault may call it. Nothing here is awaited
 * by the turn. A person is told once a day until the account works, and again
 * when it stops working after that.
 */
export function reportProviderAccountFault(
  dispatchProvider: string,
  fault: ProviderAccountFault,
  nowMs: number = Date.now(),
): void {
  const provider = registryTransportForDispatchProvider(dispatchProvider);
  if (!isDue(`${provider}:${fault}`, nowMs)) return;
  offTheTurn(tellAPerson(provider, fault, nowMs), { provider, fault });
}

/**
 * A turn the company's own account served: it has credit and its key works. A
 * turn paid by another credential on the same provider says nothing about it.
 */
export function reportProviderAccountWorks(
  dispatchProvider: string,
  nowMs: number = Date.now(),
): void {
  const provider = registryTransportForDispatchProvider(dispatchProvider);
  if (!isDue(`${provider}:works`, nowMs)) return;
  offTheTurn(forgetRecoveredFaults(provider, nowMs), { provider });
}

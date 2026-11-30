import 'server-only';

import { randomUUID } from 'node:crypto';

import { logger } from '@/lib/logger';
import type { recordInfrastructureCostEvent } from '@/lib/services/cogs-ledger-service';

const BYTES_PER_GIBIBYTE = 1024 ** 3;

export const DOWNLOAD_ALLOWANCE_EXEMPT_KEY = 'downloadAllowanceExempt';

/**
 * The ledger is loaded only when there is something to accrue.
 *
 * Callers are leaves: an email client, a push sender, a file route. A static
 * import would put a database client in each of their module graphs, which is
 * both weight they do not need and a side effect at import time.
 */
let ledger: Promise<typeof import('@/lib/services/cogs-ledger-service')> | null = null;

async function accrue(input: Parameters<typeof recordInfrastructureCostEvent>[0]): Promise<void> {
  ledger ??= import('@/lib/services/cogs-ledger-service');
  await (await ledger).recordInfrastructureCostEvent(input);
}

/**
 * Bytes leaving the platform, metered where they are actually served.
 *
 * Egress is billed by the hosting and object-storage vendors and was the one
 * large cost the ledger could not see at all, so a file served a thousand times
 * looked free. The accrual is deliberately fire-and-forget: a serve must never
 * wait on, or fail because of, its own accounting.
 */
export function recordEgressBytes(input: {
  userId?: string | null;
  organizationId?: string | null;
  bytes: number;
  surface?: string | null;
  provider: string;
  sourceRef?: string;
  downloadAllowanceExempt?: boolean;
  /** The chat the served file belongs to, when it has one. */
  sessionId?: string | null;
}): void {
  if (!Number.isFinite(input.bytes) || input.bytes <= 0) return;
  void accrue({
    userId: input.userId ?? null,
    organizationId: input.organizationId ?? null,
    capability: 'egress',
    provider: input.provider,
    units: input.bytes / BYTES_PER_GIBIBYTE,
    surface: input.surface ?? null,
    sessionId: input.sessionId ?? null,
    sourceRef: input.sourceRef ?? `egress:${randomUUID()}`,
    metadata: {
      bytes: Math.round(input.bytes),
      ...(input.downloadAllowanceExempt ? { [DOWNLOAD_ALLOWANCE_EXEMPT_KEY]: true } : {}),
    },
  }).catch((error: unknown) => {
    logger.warn({ error }, '[infrastructure-cost] served bytes were not accrued');
  });
}

/**
 * Push notifications the platform paid to deliver, counted where the sender
 * knows how many actually left. The sender already holds a database handle, so
 * the accrual adds no new reach to its module graph.
 */
export function recordNotificationDeliveries(input: {
  userId?: string | null;
  organizationId?: string | null;
  provider: string;
  deliveries: number;
  surface?: string | null;
}): void {
  if (!Number.isInteger(input.deliveries) || input.deliveries <= 0) return;
  void accrue({
    userId: input.userId ?? null,
    organizationId: input.organizationId ?? null,
    capability: 'notification',
    provider: input.provider,
    units: input.deliveries,
    surface: input.surface ?? null,
    sourceRef: `notification:${randomUUID()}`,
    metadata: { deliveries: input.deliveries },
  }).catch((error: unknown) => {
    logger.warn({ error }, '[infrastructure-cost] deliveries were not accrued');
  });
}

/**
 * One call to a connected third-party account. Counted at the single executor
 * every connector call funnels through, so a connector's cost is a summed
 * column rather than an inference from the generic tool rows it used to hide
 * inside.
 */
export function recordConnectorCall(input: {
  userId?: string | null;
  organizationId?: string | null;
  connectorId: string;
  toolName: string;
  surface?: string | null;
}): void {
  void accrue({
    userId: input.userId ?? null,
    organizationId: input.organizationId ?? null,
    capability: 'connector',
    provider: input.connectorId,
    units: 1,
    surface: input.surface ?? null,
    sourceRef: `connector:${randomUUID()}`,
    metadata: { connectorId: input.connectorId, toolName: input.toolName },
  }).catch((error: unknown) => {
    logger.warn({ error }, '[infrastructure-cost] a connector call was not accrued');
  });
}

/**
 * Object storage held by a file the platform generated for an account, accrued
 * for one month of that file's own size at the moment it is stored. See
 * migration 0221 for the convention this follows.
 */
export function recordGeneratedArtifactBytes(input: {
  userId?: string | null;
  organizationId?: string | null;
  bytes: number;
  kind: string;
  provider: string;
  surface?: string | null;
  /** The chat the file was generated or uploaded in, when it has one. */
  sessionId?: string | null;
}): void {
  if (!Number.isFinite(input.bytes) || input.bytes <= 0) return;
  void accrue({
    userId: input.userId ?? null,
    organizationId: input.organizationId ?? null,
    capability: 'artifact',
    provider: input.provider,
    units: input.bytes / BYTES_PER_GIBIBYTE,
    surface: input.surface ?? null,
    sessionId: input.sessionId ?? null,
    sourceRef: `artifact:${randomUUID()}`,
    metadata: { bytes: Math.round(input.bytes), kind: input.kind },
  }).catch((error: unknown) => {
    logger.warn({ error }, '[infrastructure-cost] generated bytes were not accrued');
  });
}

export function recordEmailSend(input: {
  userId?: string | null;
  provider: string;
  providerMessageId: string | null;
}): void {
  void accrue({
    userId: input.userId ?? null,
    capability: 'email',
    provider: input.provider,
    units: 1,
    sourceRef: `email:${input.providerMessageId ?? randomUUID()}`,
    metadata: {},
  }).catch((error: unknown) => {
    logger.warn({ error }, '[infrastructure-cost] a sent email was not accrued');
  });
}

export function recordVectorQuery(input: {
  userId: string;
  organizationId?: string | null;
  provider: string;
}): void {
  void accrue({
    userId: input.userId,
    organizationId: input.organizationId ?? null,
    capability: 'vector',
    provider: input.provider,
    units: 1,
    sourceRef: `vector:${randomUUID()}`,
    metadata: {},
  }).catch((error: unknown) => {
    logger.warn({ error }, '[infrastructure-cost] a vector query was not accrued');
  });
}

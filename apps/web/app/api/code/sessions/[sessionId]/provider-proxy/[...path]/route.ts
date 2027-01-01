import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse, after } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ALLOWED_MANAGED_PROVIDER_HOSTS, validateBaseUrl } from '@agiworkforce/provider-runtime';
import { isFlagshipModel, normalizeModelId } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';
import {
  providerProxyAuthHeader,
  isProviderProxyPathAllowed,
  providerProxyDefaultBaseUrl,
  providerProxyMeteredEndpoint,
  type ProviderProxyMeteredEndpoint,
} from '@/lib/e2b/provider-proxy';
import {
  parseProviderProxyMeteredRequest,
  ProviderProxyRequestShapeError,
} from '@/lib/e2b/provider-proxy-metering';
import {
  CODE_HARNESS_DAILY_CEILING_CODE,
  CODE_HARNESS_IDEMPOTENCY_PREFIX,
  CODE_HARNESS_QUOTA_FEATURE,
  evaluateCodeHarnessDailyCeiling,
} from '@/lib/e2b/provider-proxy-budget';
import { verifyProviderProxyToken } from '@/lib/e2b/provider-proxy-token';
import { MANAGED_CLOUD_E2B_TENANT_ID, getE2BSession } from '@/lib/e2b/session-store';
import {
  invalidateCachedProviderProxyAccess,
  readCachedProviderProxyAccess,
  writeCachedProviderProxyAccess,
} from '@/lib/e2b/provider-proxy-access-cache';
import {
  PROVIDER_PROXY_POLICY_UNAVAILABLE_CODE,
  evaluateProviderProxyModelAccess,
} from '@/lib/e2b/provider-proxy-model-access';
import {
  getProviderProxyUsageParser,
  providerProxyUsageIsEmpty,
  stoppedProviderProxyUsage,
  type ProviderProxyStreamUsageAccumulator,
  type ProviderProxyUsage,
} from '@/lib/e2b/provider-proxy-usage';
import { priceServerToolUsage } from '@/lib/services/managed-usage-accounting-service';
import {
  evaluateManagedComputeAccess,
  type ManagedComputeAccessDecision,
} from '@/lib/services/managed-compute-access';
import { managedComputeAccessRefusalStatus } from '@/lib/services/managed-compute-refusal-status';
import { resolveCloudCodeSessionOwnerOrganizationId } from '@/lib/services/cloud-code-session-service';
import { resolveEffectiveSubscription } from '@/lib/services/entitlement-resolution';
import type { SubscriptionInfo } from '@/lib/services/subscription-service';
import {
  LLMCostCalculator,
  UnpricedModelError,
  type TokenUsage,
} from '@/lib/services/llm-cost-calculator';
import {
  estimateMicrousdOf,
  fingerprintManagedUsageRequest,
  finalizeManagedUsageRequest,
  managedUsageFailure,
  markManagedUsageProviderStarted,
  ManagedUsageRequestError,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';

export const runtime = 'nodejs';

/**
 * The forward carries the platform's own provider key, so a sandbox asking for
 * an endpoint or host the proxy does not serve is an egress refusal on the
 * account's trail, not only a log line.
 */
function recordProxyEgressRefusal(userId: string, reason: string): Promise<void> {
  return recordAuditEvent({
    eventType: 'provider_egress_refused',
    userId,
    outcome: 'denied',
    severity: 'warning',
    detail: { reason, scope: 'code_session_provider_proxy' },
  });
}

// One model generation, the same ceiling the chat completions route and the
// sibling agent route declare, and what the platform applied here implicitly.
export const maxDuration = 300;

// A stream still open this close to `maxDuration` is settled before the
// platform ends the function, or it would never be settled at all.
const STREAM_SETTLE_MARGIN_MS = 15_000;

// An upstream that accepts the connection and then says nothing holds a
// reservation nothing settles. Well under any platform ceiling, and cleared as
// soon as headers arrive so a long generation still streams. A metered call that
// asked for the whole answer at once gets its headers only when that answer is
// ready, so it waits as long as a stream may run instead.
const PROVIDER_CONNECT_TIMEOUT_MS = 30_000;

type RouteContext = { params: Promise<{ sessionId: string; path: string[] }> };

const PROXY_LEASE_SECONDS = 900;
const MAX_IDEMPOTENCY_SESSION_CHARS = 64;

const HOP_BY_HOP_REQUEST_HEADERS: ReadonlySet<string> = new Set([
  'host',
  'connection',
  'content-length',
  'x-api-key',
  'authorization',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-vercel-id',
  'x-vercel-deployment-url',
]);

function proxyError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: { message, type: 'invalid_request_error', code } }, { status });
}

function bearerToken(header: string | null): string | null {
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

function anthropicErrorType(status: number): string {
  if (status === 429) return 'rate_limit_error';
  if (status === 402 || status === 403) return 'permission_error';
  if (status === 400) return 'invalid_request_error';
  if (status === 503) return 'overloaded_error';
  return 'api_error';
}

/**
 * A refusal the harness has to understand. The sandboxed client is a vendor
 * SDK, not our own, so a quota block reaches the developer as a readable
 * provider error only if it is shaped the way that SDK parses errors.
 */
function providerNativeError(
  providerId: string,
  status: number,
  code: string,
  message: string,
): NextResponse {
  if (providerId === 'anthropic') {
    return NextResponse.json(
      { type: 'error', error: { type: anthropicErrorType(status), message, code } },
      { status },
    );
  }
  return NextResponse.json(
    {
      error: {
        message,
        type: status === 402 || status === 429 ? 'insufficient_quota' : 'invalid_request_error',
        code,
      },
    },
    { status },
  );
}

/**
 * The gate every other platform-funded compute entry point under
 * `api/code` already runs before a billable call. This is the highest-volume
 * one: every inference the sandboxed harness makes for the life of a session
 * lands here, so a session that goes `billing_read_only` mid-session must
 * stop being served here, not just refused at session creation.
 *
 * Cached per session (see `provider-proxy-access-cache.ts`) so the hot path
 * does not add a database read to every proxied call; only an ALLOWED
 * decision is cached, and for a bounded window, so the exposure a stale
 * cache entry creates is small and self-healing rather than open-ended.
 */
async function evaluateProviderProxyAccess(
  db: DatabaseAdapter,
  userId: string,
  sessionId: string,
  subscription: () => Promise<SubscriptionInfo | null>,
): Promise<ManagedComputeAccessDecision> {
  const cached = await readCachedProviderProxyAccess(sessionId);
  if (cached) return cached;

  const [resolvedSubscription, organizationId] = await Promise.all([
    subscription(),
    resolveCloudCodeSessionOwnerOrganizationId(db, userId, sessionId),
  ]);
  const decision = await evaluateManagedComputeAccess(
    db,
    userId,
    resolvedSubscription,
    'cli',
    { organizationId },
    'code',
  );

  if (decision.allowed) {
    await writeCachedProviderProxyAccess(sessionId, decision);
  } else {
    await invalidateCachedProviderProxyAccess(sessionId);
  }
  return decision;
}

function isEventStreamResponse(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('text/event-stream');
}

function usageToLedgerTokens(usage: ProviderProxyUsage): TokenUsage {
  return {
    promptTokens: usage.inputTokens,
    completionTokens: usage.outputTokens,
    totalTokens: usage.inputTokens + usage.outputTokens,
    cacheReadInputTokens: usage.cacheReadTokens,
    cacheCreationInputTokens: usage.cacheWriteTokens,
    cacheCreation1hInputTokens: usage.cacheWrite1hTokens,
    ...(usage.cacheWrite12hTokens
      ? { cacheCreation12hInputTokens: usage.cacheWrite12hTokens }
      : {}),
    ...(usage.speed ? { speed: usage.speed } : {}),
  };
}

interface ProviderProxyMetering {
  reservation: ManagedUsageRequestReservation;
  providerId: string;
  sessionId: string;
  reservedModel: string;
  estimatedPromptTokens: number;
}

/**
 * How a proxied call ends, as far as the ledger is concerned.
 *
 * - `unserved`: the provider never accepted the call (no connection, or an
 *   error status with no usage), so the reservation is released.
 * - `observed`: usage to bill. `atLeastHold` marks a stream cut off while the
 *   provider may still have been generating, whose bill cannot be below the hold.
 * - `unmetered`: the provider accepted the call (a 2xx) but its usage could not
 *   be read, so the call settles at the hold rather than at nothing.
 * - `cut_off`: the route's own deadline ended a call whose answer never came.
 *   The customer got nothing and pays nothing; the provider may still bill it,
 *   so the hold is booked as the company's own cost.
 */
type ProviderProxySettlement =
  | { kind: 'unserved' }
  | { kind: 'observed'; usage: ProviderProxyUsage; estimated: boolean; atLeastHold: boolean }
  | { kind: 'unmetered' }
  | { kind: 'cut_off' };

type ProviderProxyUsageSource = 'provider_reported' | 'stream_estimate' | 'reservation_hold';

interface ProviderProxyCharge {
  actualCostMicrousd: number;
  providerCostMicrousd: number;
  usageSource: ProviderProxyUsageSource;
}

function servedModelOf(metering: ProviderProxyMetering, usage: ProviderProxyUsage | null): string {
  return usage?.model ? (normalizeModelId(usage.model) ?? usage.model) : metering.reservedModel;
}

/**
 * The customer's bill at the model's official list price plus the hosted
 * searches the call ran, and what the served route cost the company, the same
 * split chat settles on. Null when the usage cannot be priced.
 */
function priceObservedUsage(
  metering: ProviderProxyMetering,
  usage: ProviderProxyUsage,
): { actualCostMicrousd: number; providerCostMicrousd: number } | null {
  const servedModel = servedModelOf(metering, usage);
  try {
    const tokens = usageToLedgerTokens(usage);
    const providerTokenMicrousd = LLMCostCalculator.calculateCostMicrousd(
      metering.providerId,
      servedModel,
      tokens,
      undefined,
      `${metering.providerId}/${servedModel}`,
    );
    const listTokenMicrousd = LLMCostCalculator.calculateListCostMicrousd(
      metering.providerId,
      servedModel,
      tokens,
    );
    const serverTools = priceServerToolUsage({
      provider: metering.providerId,
      ...(usage.webSearchRequests ? { webSearchRequests: usage.webSearchRequests } : {}),
      ...(usage.webFetchRequests ? { webFetchRequests: usage.webFetchRequests } : {}),
    });
    return {
      actualCostMicrousd: (listTokenMicrousd ?? providerTokenMicrousd) + serverTools.chargeMicrousd,
      providerCostMicrousd: providerTokenMicrousd + serverTools.providerMicrousd,
    };
  } catch (err) {
    logger.error(
      { err, sessionId: metering.sessionId, providerId: metering.providerId, model: servedModel },
      '[e2b] provider-proxy could not price a served call; settling it at the reservation hold',
    );
    return null;
  }
}

function chargeFor(
  metering: ProviderProxyMetering,
  settlement: Exclude<ProviderProxySettlement, { kind: 'unserved' | 'cut_off' }>,
): ProviderProxyCharge {
  const holdMicrousd = estimateMicrousdOf(metering.reservation);
  const atHold: ProviderProxyCharge = {
    actualCostMicrousd: holdMicrousd,
    providerCostMicrousd: holdMicrousd,
    usageSource: 'reservation_hold',
  };
  if (settlement.kind === 'unmetered') return atHold;
  const priced = priceObservedUsage(metering, settlement.usage);
  if (!priced) return atHold;
  if (settlement.atLeastHold && priced.actualCostMicrousd < holdMicrousd) return atHold;
  return {
    ...priced,
    usageSource: settlement.estimated ? 'stream_estimate' : 'provider_reported',
  };
}

/**
 * Close one proxied call against the customer's ledger, the same funnel chat
 * settles through. Never thrown out of: this runs inside `after()`, well after
 * the proxied response has already reached the sandbox, so a failure here can
 * only be logged.
 */
async function settleProviderProxyUsage(
  metering: ProviderProxyMetering,
  settlement: ProviderProxySettlement,
): Promise<void> {
  let finalization: Parameters<typeof finalizeManagedUsageRequest>[0];
  if (settlement.kind === 'unserved') {
    finalization = { ...metering.reservation, outcome: 'failed', actualCostMicrousd: 0 };
  } else if (settlement.kind === 'cut_off') {
    finalization = {
      ...metering.reservation,
      outcome: 'failed',
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: estimateMicrousdOf(metering.reservation),
      absorbedReason: 'provider_call_cut_off',
      usage: { codeSessionId: metering.sessionId },
    };
  } else {
    const usage = settlement.kind === 'observed' ? settlement.usage : null;
    const servedModel = servedModelOf(metering, usage);
    const charge = chargeFor(metering, settlement);
    finalization = {
      ...metering.reservation,
      outcome: 'completed',
      actualCostMicrousd: charge.actualCostMicrousd,
      providerCostMicrousd: charge.providerCostMicrousd,
      usage: {
        ...(usage
          ? {
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              cacheReadTokens: usage.cacheReadTokens,
              cacheWriteTokens: usage.cacheWriteTokens,
              cacheWrite1hTokens: usage.cacheWrite1hTokens,
              ...(usage.cacheWrite12hTokens
                ? { cacheWrite12hTokens: usage.cacheWrite12hTokens }
                : {}),
              ...(usage.speed ? { speed: usage.speed } : {}),
              ...(usage.webSearchRequests ? { webSearchRequests: usage.webSearchRequests } : {}),
              ...(usage.webFetchRequests ? { webFetchRequests: usage.webFetchRequests } : {}),
            }
          : {}),
        usageSource: charge.usageSource,
        codeSessionId: metering.sessionId,
        providerCallObservations: [
          {
            provider: metering.providerId,
            model: servedModel,
            routeId: `${metering.providerId}/${servedModel}`,
          },
        ],
      },
    };
  }

  try {
    await finalizeManagedUsageRequest(finalization);
  } catch (err) {
    logger.error(
      { err, sessionId: metering.sessionId, providerId: metering.providerId },
      '[e2b] provider-proxy could not settle a proxied call against the managed usage ledger',
    );
  }
}

function releaseUnservedReservation(metering: ProviderProxyMetering | null): void {
  if (!metering) return;
  after(settleProviderProxyUsage(metering, { kind: 'unserved' }));
}

function jsonBodySettlement(
  upstreamOk: boolean,
  usage: ProviderProxyUsage | null,
): ProviderProxySettlement {
  if (usage && !providerProxyUsageIsEmpty(usage)) {
    return { kind: 'observed', usage, estimated: false, atLeastHold: false };
  }
  return upstreamOk ? { kind: 'unmetered' } : { kind: 'unserved' };
}

type StreamEnd = 'complete' | 'upstream_error' | 'deadline';

function streamSettlement(
  metering: ProviderProxyMetering,
  upstreamOk: boolean,
  accumulator: ProviderProxyStreamUsageAccumulator,
  end: StreamEnd,
): ProviderProxySettlement {
  const usage = accumulator.finish();
  if (accumulator.terminalUsageSeen() && usage && !providerProxyUsageIsEmpty(usage)) {
    return { kind: 'observed', usage, estimated: false, atLeastHold: false };
  }
  const delivered = accumulator.deliveredText();
  if (!upstreamOk && !usage && !delivered.trim()) return { kind: 'unserved' };
  return {
    kind: 'observed',
    usage: stoppedProviderProxyUsage(metering, usage, delivered),
    estimated: true,
    atLeastHold: end === 'deadline',
  };
}

/**
 * Relays an upstream event stream to the caller while reading every frame for
 * usage. The provider reports the final count only in the stream's closing
 * frame, so when the caller goes away first the upstream is read on to that
 * frame rather than billed on the interim counts. Either way reading stops at
 * `deadlineAt`, early enough for settlement to finish inside the function's
 * lifetime; a stream cut there is billed at no less than its hold.
 */
function meterEventStream(input: {
  body: ReadableStream<Uint8Array>;
  accumulator: ProviderProxyStreamUsageAccumulator;
  deadlineAt: number;
  onEnd: (end: StreamEnd) => void;
}): ReadableStream<Uint8Array> {
  const { accumulator } = input;
  const reader = input.body.getReader();
  const decoder = new TextDecoder();
  let ended = false;
  let callerAttached = true;
  let inflight: Promise<unknown> = Promise.resolve();

  function end(reason: StreamEnd): void {
    if (ended) return;
    ended = true;
    clearTimeout(deadline);
    if (reason !== 'complete') void reader.cancel().catch(() => undefined);
    input.onEnd(reason);
  }

  const deadline = setTimeout(() => end('deadline'), Math.max(0, input.deadlineAt - Date.now()));

  async function readNext(): Promise<ReadableStreamReadResult<Uint8Array> | null> {
    let result: ReadableStreamReadResult<Uint8Array>;
    try {
      result = await reader.read();
    } catch (err) {
      end('upstream_error');
      throw err;
    }
    if (ended) return null;
    if (result.done) {
      accumulator.push(decoder.decode());
      end('complete');
      return result;
    }
    accumulator.push(decoder.decode(result.value, { stream: true }));
    return result;
  }

  async function drain(): Promise<void> {
    while (!ended) {
      if (accumulator.terminalUsageSeen()) {
        end('complete');
        void reader.cancel().catch(() => undefined);
        return;
      }
      const result = await readNext().catch(() => null);
      if (!result || result.done) return;
    }
  }

  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const step = readNext().then(
        (result) => {
          if (!callerAttached) return;
          if (!result) {
            controller.error(new Error('The provider stream outlived this request.'));
          } else if (result.done) {
            controller.close();
          } else {
            controller.enqueue(result.value);
          }
        },
        (err: unknown) => {
          if (callerAttached) controller.error(err);
        },
      );
      inflight = step;
      return step;
    },
    cancel() {
      callerAttached = false;
      void inflight.then(drain, drain);
    },
  });
}

/**
 * Relays the upstream body to the caller unchanged while it is read once more,
 * off to the side, to recover usage. Settlement fires from `after()` once the
 * body has been read to its end, without delaying a single byte of the
 * response the harness is waiting on.
 */
function attachUsageSettlement(
  upstreamResponse: Response,
  metering: ProviderProxyMetering | null,
  deadlineAt: number,
): ReadableStream<Uint8Array> | null {
  const body = upstreamResponse.body;
  if (!metering) return body;
  // As with `resolvedParser` below, the closures this function installs would
  // otherwise see the pre-guard nullable type.
  const meteredCall = metering;
  const upstreamOk = upstreamResponse.ok;
  if (!body) {
    after(
      settleProviderProxyUsage(
        meteredCall,
        upstreamOk ? { kind: 'unmetered' } : { kind: 'unserved' },
      ),
    );
    return null;
  }

  const resolvedParser = getProviderProxyUsageParser(meteredCall.providerId);
  if (!resolvedParser) {
    logger.error(
      { sessionId: meteredCall.sessionId, providerId: meteredCall.providerId },
      '[e2b] provider-proxy has no usage parser for a credential-proxy-covered provider; settling at the reservation hold',
    );
    after(
      settleProviderProxyUsage(
        meteredCall,
        upstreamOk ? { kind: 'unmetered' } : { kind: 'unserved' },
      ),
    );
    return body;
  }
  // Narrowing a `const` this way, rather than referencing `resolvedParser`
  // directly inside the closures below, is deliberate: TypeScript resets
  // narrowing at a nested function boundary, so the closure would otherwise
  // see the pre-guard `ProviderProxyUsageParser | null` type.
  const parser = resolvedParser;

  if (!isEventStreamResponse(upstreamResponse)) {
    const [toCaller, toLedger] = body.tee();
    after(
      (async () => {
        let usage: ProviderProxyUsage | null = null;
        try {
          const text = await new Response(toLedger).text();
          if (text.trim().length > 0) usage = parser.parseJsonBody(JSON.parse(text));
        } catch (err) {
          logger.warn(
            { err, sessionId: meteredCall.sessionId, providerId: meteredCall.providerId },
            '[e2b] provider-proxy could not parse usage from the upstream response',
          );
        }
        await settleProviderProxyUsage(meteredCall, jsonBodySettlement(upstreamOk, usage));
      })(),
    );
    return toCaller;
  }

  const accumulator = parser.createStreamAccumulator();
  let resolveEnd!: (end: StreamEnd) => void;
  const streamEnded = new Promise<StreamEnd>((resolve) => {
    resolveEnd = resolve;
  });

  after(
    (async () => {
      const end = await streamEnded;
      let settlement: ProviderProxySettlement;
      try {
        settlement = streamSettlement(meteredCall, upstreamOk, accumulator, end);
      } catch (err) {
        logger.warn(
          { err, sessionId: meteredCall.sessionId, providerId: meteredCall.providerId },
          '[e2b] provider-proxy could not parse usage from the upstream response',
        );
        settlement = upstreamOk ? { kind: 'unmetered' } : { kind: 'unserved' };
      }
      await settleProviderProxyUsage(meteredCall, settlement);
    })(),
  );

  return meterEventStream({ body, accumulator, deadlineAt, onEnd: resolveEnd });
}

function buildIdempotencyKey(sessionId: string): string {
  const scrubbed = sessionId
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, MAX_IDEMPOTENCY_SESSION_CHARS);
  return `${CODE_HARNESS_IDEMPOTENCY_PREFIX}${scrubbed}:${randomUUID()}`;
}

interface ReserveInput {
  db: DatabaseAdapter;
  userId: string;
  sessionId: string;
  providerId: string;
  organizationId: string | null;
  planTier: string;
  endpoint: ProviderProxyMeteredEndpoint;
  rawBody: string;
}

type ReserveOutcome =
  | { ok: true; metering: ProviderProxyMetering; forwardBody: string; streams: boolean }
  | { ok: false; response: NextResponse };

/**
 * Reserve before egress. Nothing reaches the provider on this path until the
 * customer's balance, every rolling window, the organization spend cap and the
 * plan's own daily coding ceiling have all admitted the estimate.
 */
async function reserveProxiedCall(input: ReserveInput): Promise<ReserveOutcome> {
  let parsed;
  try {
    parsed = parseProviderProxyMeteredRequest(input.endpoint, input.rawBody);
  } catch (err) {
    if (err instanceof ProviderProxyRequestShapeError) {
      return {
        ok: false,
        response: providerNativeError(input.providerId, 400, err.code, err.message),
      };
    }
    throw err;
  }

  const access = await evaluateProviderProxyModelAccess({
    db: input.db,
    userId: input.userId,
    organizationId: input.organizationId,
    planTier: input.planTier,
    providerId: input.providerId,
    model: parsed.model,
    requestedModel: parsed.requestedModel,
  });
  if (!access.allowed) {
    return {
      ok: false,
      // An unreadable rule is a moment's outage the SDK may retry; a refusal is not.
      response: providerNativeError(
        input.providerId,
        access.code === PROVIDER_PROXY_POLICY_UNAVAILABLE_CODE ? 503 : 403,
        access.code,
        access.message,
      ),
    };
  }

  let estimatedCostMicrousd: number;
  try {
    estimatedCostMicrousd =
      LLMCostCalculator.estimateListCostMicrousd(
        parsed.model,
        parsed.estimatedPromptTokens,
        parsed.estimatedCompletionTokens,
      ) ??
      LLMCostCalculator.estimateCostMicrousd(
        input.providerId,
        parsed.model,
        parsed.estimatedPromptTokens,
        parsed.estimatedCompletionTokens,
      );
  } catch (err) {
    if (err instanceof UnpricedModelError) {
      logger.error(
        { err, providerId: input.providerId, model: parsed.requestedModel },
        '[e2b] provider-proxy refused a model with no declared price',
      );
      return {
        ok: false,
        response: providerNativeError(
          input.providerId,
          400,
          'provider_proxy_model_unpriced',
          `No price is declared for ${parsed.requestedModel}, so this call cannot be billed and was not forwarded.`,
        ),
      };
    }
    throw err;
  }

  estimatedCostMicrousd += priceServerToolUsage({
    provider: input.providerId,
    webSearchRequests: parsed.reservedWebSearches,
  }).chargeMicrousd;

  const ceiling = await evaluateCodeHarnessDailyCeiling({
    db: input.db,
    userId: input.userId,
    planTier: input.planTier,
    estimatedCostCents: ledgerCentsFromMicrousd(estimatedCostMicrousd),
  });
  if (!ceiling.allowed) {
    logger.warn(
      {
        sessionId: input.sessionId,
        planTier: input.planTier,
        ceilingCents: ceiling.ceilingCents,
        spentCents: ceiling.spentCents,
      },
      '[e2b] provider-proxy refused a call over the plan coding-harness daily ceiling',
    );
    return {
      ok: false,
      response: providerNativeError(
        input.providerId,
        402,
        CODE_HARNESS_DAILY_CEILING_CODE,
        'This plan’s daily AGI Code spending ceiling is reached. Wait for earlier usage to leave the 24-hour window or upgrade for a higher ceiling.',
      ),
    };
  }

  const reservation = await (async () => {
    try {
      return await reserveManagedUsageRequest({
        db: input.db,
        userId: input.userId,
        organizationId: input.organizationId,
        idempotencyKey: buildIdempotencyKey(input.sessionId),
        requestHash: fingerprintManagedUsageRequest(parsed.body),
        provider: input.providerId,
        model: parsed.model,
        estimatedCostMicrousd,
        leaseSeconds: PROXY_LEASE_SECONDS,
        planTier: input.planTier,
        isFlagship: isFlagshipModel(parsed.model),
        quotaFeature: CODE_HARNESS_QUOTA_FEATURE,
        attribution: { workload: 'code', sessionId: input.sessionId },
      });
    } catch (err) {
      const managed = managedUsageFailure(err, {
        phase: 'usage_reservation',
        userId: input.userId,
      });
      return managed;
    }
  })();

  if (reservation instanceof ManagedUsageRequestError) {
    return {
      ok: false,
      response: providerNativeError(
        input.providerId,
        reservation.status,
        reservation.code,
        reservation.message,
      ),
    };
  }

  const metering: ProviderProxyMetering = {
    reservation,
    providerId: input.providerId,
    sessionId: input.sessionId,
    reservedModel: parsed.model,
    estimatedPromptTokens: parsed.estimatedPromptTokens,
  };

  try {
    await markManagedUsageProviderStarted(reservation);
  } catch (err) {
    logger.error(
      { err, sessionId: input.sessionId },
      '[e2b] provider-proxy could not mark the reservation provider-started',
    );
    releaseUnservedReservation(metering);
    return {
      ok: false,
      response: providerNativeError(
        input.providerId,
        503,
        'billing_unavailable',
        'Managed usage billing is temporarily unavailable.',
      ),
    };
  }

  return {
    ok: true,
    metering,
    forwardBody: parsed.forwardBody,
    streams: parsed.body['stream'] === true,
  };
}

async function handleProxy(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse | Response> {
  const startedAt = Date.now();
  const { sessionId, path } = await context.params;

  const incomingToken =
    request.headers.get('x-api-key') ?? bearerToken(request.headers.get('authorization'));
  if (!incomingToken) {
    return proxyError(401, 'provider_proxy_token_missing', 'No session credential was presented.');
  }

  const verified = verifyProviderProxyToken(incomingToken);
  if (!verified || verified.sessionId !== sessionId) {
    return proxyError(
      401,
      'provider_proxy_token_invalid',
      'This session credential is invalid or has expired.',
    );
  }

  const limited = await withRateLimit(request, 'code-provider-proxy', `user:${verified.userId}`);
  if (limited) return limited;

  const session = await getE2BSession({
    tenantId: MANAGED_CLOUD_E2B_TENANT_ID,
    userId: verified.userId,
    resource: { kind: 'code_session', id: sessionId },
  });
  if (!session) {
    return proxyError(401, 'provider_proxy_session_ended', 'This Code session has ended.');
  }

  const db = getNeonDb();
  let subscriptionPromise: Promise<SubscriptionInfo | null> | null = null;
  const subscription = (): Promise<SubscriptionInfo | null> =>
    (subscriptionPromise ??= resolveEffectiveSubscription(db, verified.userId));

  const accessDecision = await evaluateProviderProxyAccess(
    db,
    verified.userId,
    sessionId,
    subscription,
  );
  if (!accessDecision.allowed) {
    return proxyError(
      managedComputeAccessRefusalStatus(accessDecision),
      accessDecision.code,
      accessDecision.reason,
    );
  }

  const providerId = verified.providerId;
  const authHeaderName = providerProxyAuthHeader(providerId);
  if (!authHeaderName) {
    return proxyError(
      502,
      'provider_proxy_unavailable',
      'This provider is not covered by the credential proxy.',
    );
  }

  let apiKey: string | undefined;
  let configuredBaseUrl: string | undefined;
  try {
    const adapter = buildServerProviderAdapter(providerId);
    apiKey = adapter.config.apiKey;
    configuredBaseUrl = adapter.config.baseUrl;
  } catch (err) {
    logger.error(
      { err, providerId, sessionId },
      '[e2b] provider-proxy has no managed key configured for this provider',
    );
  }
  if (!apiKey) {
    return proxyError(
      502,
      'provider_proxy_unavailable',
      'This coding agent has no managed credential configured.',
    );
  }

  const upstreamBase = configuredBaseUrl ?? providerProxyDefaultBaseUrl(providerId);
  if (!upstreamBase) {
    return proxyError(
      502,
      'provider_proxy_unavailable',
      'This provider has no configured endpoint.',
    );
  }
  const upstreamPath = path.map(encodeURIComponent).join('/');

  // The forward below carries the platform's own provider key, so the path it
  // calls is decided here rather than by the sandbox.
  if (!isProviderProxyPathAllowed(providerId, upstreamPath)) {
    logger.warn(
      { providerId, sessionId, path: upstreamPath },
      '[e2b] provider-proxy refused an upstream path outside the allowlist',
    );
    await recordProxyEgressRefusal(verified.userId, 'path_not_allowed');
    return proxyError(
      403,
      'provider_proxy_path_not_allowed',
      'This provider endpoint is not available through the session proxy.',
    );
  }
  const upstreamCandidate = `${upstreamBase.replace(/\/+$/, '')}/${upstreamPath}${request.nextUrl.search}`;
  const validated = validateBaseUrl(upstreamCandidate, {
    allowedHosts: ALLOWED_MANAGED_PROVIDER_HOSTS,
  });
  if (!validated.ok) {
    logger.error(
      { providerId, reason: validated.reason, sessionId },
      '[e2b] provider-proxy refused a non-allowlisted upstream host',
    );
    await recordProxyEgressRefusal(verified.userId, 'host_not_allowed');
    return proxyError(
      502,
      'provider_proxy_unavailable',
      'This provider endpoint is not allowlisted.',
    );
  }

  const forwardHeaders = new Headers();
  for (const [key, value] of request.headers) {
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) forwardHeaders.set(key, value);
  }
  forwardHeaders.set(
    authHeaderName,
    authHeaderName.toLowerCase() === 'authorization' ? `Bearer ${apiKey}` : apiKey,
  );

  const method = request.method.toUpperCase();
  const forwardsBody = method !== 'GET' && method !== 'HEAD';
  const meteredEndpoint = providerProxyMeteredEndpoint(providerId, upstreamPath);

  let metering: ProviderProxyMetering | null = null;
  let meteredBody: string | null = null;
  let awaitsWholeAnswer = false;
  if (meteredEndpoint) {
    if (!forwardsBody) {
      return providerNativeError(
        providerId,
        400,
        'provider_proxy_body_required',
        'This endpoint spends provider credit and cannot be called without a request body.',
      );
    }
    const planTier = (await subscription())?.plan_tier ?? '';
    const reserved = await reserveProxiedCall({
      db,
      userId: verified.userId,
      sessionId,
      providerId,
      organizationId: accessDecision.organizationId,
      planTier,
      endpoint: meteredEndpoint,
      rawBody: await request.text(),
    });
    if (!reserved.ok) return reserved.response;
    metering = reserved.metering;
    meteredBody = reserved.forwardBody;
    awaitsWholeAnswer = !reserved.streams;
  }

  let upstreamResponse: Response;
  const settleBy = startedAt + maxDuration * 1000 - STREAM_SETTLE_MARGIN_MS;
  // Bounds the wait for headers only. The timer is cleared the moment they
  // arrive, because a generation streams for minutes and a deadline that
  // outlived the connect would cut off every long answer.
  const headerTimeoutMs = awaitsWholeAnswer
    ? Math.max(0, settleBy - Date.now())
    : PROVIDER_CONNECT_TIMEOUT_MS;
  const connect = new AbortController();
  const connectDeadline = setTimeout(() => {
    connect.abort(new Error(`upstream sent no response within ${headerTimeoutMs}ms`));
  }, headerTimeoutMs);
  try {
    upstreamResponse = await fetch(validated.url, {
      method,
      headers: forwardHeaders,
      signal: connect.signal,
      ...(meteredBody !== null
        ? { body: meteredBody }
        : forwardsBody
          ? { body: request.body, duplex: 'half' }
          : {}),
    } as RequestInit);
  } catch (err) {
    logger.error({ err, providerId, sessionId }, '[e2b] provider-proxy upstream request failed');
    if (metering && awaitsWholeAnswer && connect.signal.aborted) {
      after(settleProviderProxyUsage(metering, { kind: 'cut_off' }));
    } else {
      releaseUnservedReservation(metering);
    }
    return proxyError(
      502,
      'provider_proxy_unavailable',
      'The upstream provider could not be reached.',
    );
  } finally {
    clearTimeout(connectDeadline);
  }

  logger.info(
    { sessionId, providerId, path: upstreamPath, status: upstreamResponse.status },
    '[e2b] provider-proxy forwarded a request',
  );

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete('content-encoding');
  responseHeaders.delete('content-length');
  return new Response(attachUsageSettlement(upstreamResponse, metering, settleBy), {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;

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
  stoppedProviderProxyUsage,
  type ProviderProxyUsage,
} from '@/lib/e2b/provider-proxy-usage';
import {
  evaluateManagedComputeAccess,
  type ManagedComputeAccessDecision,
} from '@/lib/services/managed-compute-access';
import { managedComputeAccessRefusalStatus } from '@/lib/services/managed-compute-refusal-status';
import { resolveCloudCodeSessionOwnerOrganizationId } from '@/lib/services/cloud-code-session-service';
import { resolveEffectiveSubscription } from '@/lib/services/entitlement-resolution';
import type { SubscriptionInfo } from '@/lib/services/subscription-service';
import { LLMCostCalculator, UnpricedModelError } from '@/lib/services/llm-cost-calculator';
import {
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

// An upstream that accepts the connection and then says nothing holds a
// reservation nothing settles. Well under any platform ceiling, and cleared as
// soon as headers arrive so a long generation still streams.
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
  const decision = await evaluateManagedComputeAccess(db, userId, resolvedSubscription, 'cli', {
    organizationId,
  });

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

function usageToLedgerTokens(usage: ProviderProxyUsage): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  cacheCreation1hInputTokens: number;
} {
  return {
    promptTokens: usage.inputTokens,
    completionTokens: usage.outputTokens,
    totalTokens: usage.inputTokens + usage.outputTokens,
    cacheReadInputTokens: usage.cacheReadTokens,
    cacheCreationInputTokens: usage.cacheWriteTokens,
    cacheCreation1hInputTokens: usage.cacheWrite1hTokens,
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
 * Close one proxied call against the customer's ledger, the same funnel chat
 * settles through: the customer is billed the model's official list price and
 * the company records what the served route actually cost. Never thrown out
 * of: this runs inside `after()`, well after the proxied response has already
 * reached the sandbox, so a failure here can only be logged.
 *
 * No observed tokens is a full refund: an upstream error or a connection
 * dropped before the first token releases the reservation rather than charging
 * it. A stream stopped after output reached the caller arrives here already
 * carrying `stoppedProviderProxyUsage`.
 */
async function settleProviderProxyUsage(
  metering: ProviderProxyMetering,
  usage: ProviderProxyUsage | null,
): Promise<void> {
  const billable = usage !== null && (usage.inputTokens > 0 || usage.outputTokens > 0);
  const servedModel = usage?.model
    ? (normalizeModelId(usage.model) ?? usage.model)
    : metering.reservedModel;
  const routeId = `${metering.providerId}/${servedModel}`;

  try {
    if (!billable) {
      await finalizeManagedUsageRequest({
        ...metering.reservation,
        outcome: 'failed',
        actualCostMicrousd: 0,
      });
      return;
    }

    const tokens = usageToLedgerTokens(usage);
    const providerCostMicrousd = LLMCostCalculator.calculateCostMicrousd(
      metering.providerId,
      servedModel,
      tokens,
      undefined,
      routeId,
    );
    const listCostMicrousd = LLMCostCalculator.calculateListCostMicrousd(servedModel, tokens);

    await finalizeManagedUsageRequest({
      ...metering.reservation,
      outcome: 'completed',
      actualCostMicrousd: listCostMicrousd ?? providerCostMicrousd,
      providerCostMicrousd,
      usage: {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
        cacheWrite1hTokens: usage.cacheWrite1hTokens,
        codeSessionId: metering.sessionId,
        providerCallObservations: [{ provider: metering.providerId, model: servedModel, routeId }],
      },
    });
  } catch (err) {
    logger.error(
      { err, sessionId: metering.sessionId, providerId: metering.providerId },
      '[e2b] provider-proxy could not settle a proxied call against the managed usage ledger',
    );
  }
}

function releaseUnservedReservation(metering: ProviderProxyMetering | null): void {
  if (!metering) return;
  after(settleProviderProxyUsage(metering, null));
}

/**
 * Tees the upstream body to the caller unchanged while it is read once more,
 * off to the side, to recover usage. Settlement fires from `after()` once the
 * stream ends (clean completion) or aborts (the sandbox or the client
 * disconnects), recording whatever usage was observed either way, without
 * delaying a single byte of the response the harness is waiting on.
 */
function attachUsageSettlement(
  upstreamResponse: Response,
  metering: ProviderProxyMetering | null,
): ReadableStream<Uint8Array> | null {
  const body = upstreamResponse.body;
  if (!metering) return body;
  // As with `resolvedParser` below, the closures this function installs would
  // otherwise see the pre-guard nullable type.
  const meteredCall = metering;
  if (!body) {
    releaseUnservedReservation(meteredCall);
    return null;
  }

  const resolvedParser = getProviderProxyUsageParser(meteredCall.providerId);
  if (!resolvedParser) {
    logger.error(
      { sessionId: meteredCall.sessionId, providerId: meteredCall.providerId },
      '[e2b] provider-proxy has no usage parser for a credential-proxy-covered provider; spend on this call will not be recorded',
    );
    releaseUnservedReservation(meteredCall);
    return body;
  }
  // Narrowing a `const` this way, rather than referencing `resolvedParser`
  // directly inside `settleOnce` below, is deliberate: TypeScript resets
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
        await settleProviderProxyUsage(meteredCall, usage);
      })(),
    );
    return toCaller;
  }

  const streamAccumulator = parser.createStreamAccumulator();
  const decoder = new TextDecoder();
  let settled = false;
  let resolveUsage!: (usage: ProviderProxyUsage | null) => void;
  const usageSignal = new Promise<ProviderProxyUsage | null>((resolve) => {
    resolveUsage = resolve;
  });

  function settleOnce(): void {
    if (settled) return;
    settled = true;
    let usage: ProviderProxyUsage | null = null;
    try {
      usage = stoppedProviderProxyUsage(
        meteredCall,
        streamAccumulator.finish(),
        streamAccumulator.deliveredText(),
      );
    } catch (err) {
      logger.warn(
        { err, sessionId: meteredCall.sessionId, providerId: meteredCall.providerId },
        '[e2b] provider-proxy could not parse usage from the upstream response',
      );
    }
    resolveUsage(usage);
  }

  // The DOM lib's `Transformer` type predates the Streams spec update that
  // added `cancel` (invoked when the readable side, i.e. the client, is the
  // one that disconnects, distinct from `flush`'s clean end-of-stream). Node
  // implements it; typing the transformer object through this wider local
  // interface, then handing the already-typed value to the constructor,
  // reflects that without an excess-property error on the literal.
  interface TransformerWithCancel<I, O> extends Transformer<I, O> {
    cancel?(reason?: unknown): void | PromiseLike<void>;
  }
  const transformer: TransformerWithCancel<Uint8Array, Uint8Array> = {
    transform(chunk, controller) {
      controller.enqueue(chunk);
      streamAccumulator.push(decoder.decode(chunk, { stream: true }));
    },
    flush() {
      settleOnce();
    },
    cancel() {
      settleOnce();
    },
  };
  const transform = new TransformStream<Uint8Array, Uint8Array>(transformer);

  after(
    (async () => {
      await settleProviderProxyUsage(meteredCall, await usageSignal);
    })(),
  );

  return body.pipeThrough(transform);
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
  | { ok: true; metering: ProviderProxyMetering; forwardBody: string }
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

  return { ok: true, metering, forwardBody: parsed.forwardBody };
}

async function handleProxy(
  request: NextRequest,
  context: RouteContext,
): Promise<NextResponse | Response> {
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
  }

  let upstreamResponse: Response;
  // Bounds the connect phase only. The timer is cleared the moment headers
  // arrive, because a generation streams for minutes and a deadline that
  // outlived the connect would cut off every long answer.
  const connect = new AbortController();
  const connectDeadline = setTimeout(() => {
    connect.abort(new Error(`upstream sent no response within ${PROVIDER_CONNECT_TIMEOUT_MS}ms`));
  }, PROVIDER_CONNECT_TIMEOUT_MS);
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
    releaseUnservedReservation(metering);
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
  return new Response(attachUsageSettlement(upstreamResponse, metering), {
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

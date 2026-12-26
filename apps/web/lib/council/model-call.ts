import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { classifyError, type ErrorCategory } from '@agiworkforce/provider-runtime';
import {
  classifyManagedQuotaErrorCode,
  getSlotForModel,
  isFlagshipModel,
  modelDisplayNameById,
  resolvePromptCachePrivacyClass,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';
import type { CouncilSource } from '@agiworkforce/cloud-contracts';

import {
  ADAPTER_PROVIDERS,
  resolveWireMode,
} from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import { drainToLlmResponse } from '@/app/api/llm/v1/chat/completions/lib/adapter-response';
import { extractAssistantTextDelta } from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence';
import { createPublicTextDeltaProjector } from '@/app/api/llm/v1/chat/completions/lib/agent-event-stream';
import { extractManagedAgentEventEnvelopes } from '@/app/api/llm/v1/chat/completions/lib/managed-agent-stream';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { runToolLoop } from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import { classifyToolLoopInputs } from '@/app/api/llm/v1/chat/completions/lib/tool-loop-routing';
import {
  isBlockedFinishReason,
  isMaxOutputFinishReason,
} from '@/app/api/llm/v1/chat/completions/lib/turn-completeness';
import { detectIndicScript } from '@agiworkforce/routing';
import { logger } from '@/lib/logger';
import { dispatchProviderForSelectedRoute } from '@/lib/services/aggregator-routing';
import { orderInstructionBlocks } from '@/lib/prompts/instruction-precedence';
import { admitManagedCloudRoute } from '@/lib/server/managed-cloud-routing/admission';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  finalizeObservedManagedUsage,
  observedManagedUsageChargeMicrousd,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { managedUsageIdempotencyKey } from '@/lib/services/managed-usage-idempotency';
import {
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  ManagedUsageRequestError,
  markManagedUsageProviderStarted,
  recordManagedUsageSpend,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';
import {
  buildScheduledToolPlan,
  unattendedKillSwitchSubject,
  type ScheduledToolPlan,
} from '@/lib/services/scheduled-agent-executor';
import { runsUnattendedWithoutAsking } from '@/lib/services/unattended-tool-gate';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';

import type { CouncilCallRoom, CouncilCallShape } from './pricing';
import type { CouncilPrompt } from './prompts';

/** One paid model call of a council: admitted, held, made, stored and settled. */

const COUNCIL_USAGE_NAMESPACE = 'council';
export const COUNCIL_QUOTA_FEATURE = 'council';
const LEASE_SLACK_SECONDS = 300;
const MS_PER_SECOND = 1_000;
const MAX_SOURCES = 60;

/** What is written before money is held, and enough to end that hold from another process. */
export interface CouncilHold {
  idempotencyKey: string;
  requestHash: string;
  leaseToken: string;
  provider: string;
  model: string;
  routeId: string | null;
  estimatedCostMicrousd: number;
}

/** What came back and what it costs, stored in one statement before the ledger settles. */
export interface CouncilReceipt {
  text: string;
  usage: ObservedProviderUsage;
  chargeMicrousd: number;
  paidByCredits: boolean;
  provider: string;
  routeId: string | null;
  toolsUsed: string[];
  sources: CouncilSource[];
  /** The model stopped at its length limit. */
  cut: boolean;
}

export type CouncilCallOutcome =
  | { kind: 'answered'; receipt: CouncilReceipt; settled: boolean }
  /** The person’s plan or credits do not cover this now. Nothing was sent. */
  | { kind: 'usage_limit'; message: string }
  | { kind: 'failed'; retryable: boolean; retryAfterMs: number | null; message: string }
  /** Somebody stopped it, or another process took it over. */
  | { kind: 'stopped' };

export interface CouncilCall {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  conversationId: string | null;
  runId: string;
  taskId: string;
  attempt: number;
  leaseToken: string;
  model: string;
  prompt: CouncilPrompt;
  shape: CouncilCallShape;
  room: CouncilCallRoom;
  timeoutMs: number;
  signal: AbortSignal;
  /** Part of ending work that is already paid for, which a full usage window does not stop. */
  finishing: boolean;
  onText(text: string): void;
  onHeld(hold: CouncilHold): Promise<void>;
  onStarted(): Promise<void>;
  /** Stores the answer and its charge. False when this process no longer owns the task. */
  onAnswered(receipt: CouncilReceipt): Promise<boolean>;
}

export function councilUsageKey(input: { runId: string; taskId: string; attempt: number }): string {
  return managedUsageIdempotencyKey({
    namespace: COUNCIL_USAGE_NAMESPACE,
    identity: { runId: input.runId, taskId: input.taskId, attempt: input.attempt },
  });
}

function failure(
  message: string,
  options: { retryable?: boolean; retryAfterMs?: number | null } = {},
): CouncilCallOutcome {
  return {
    kind: 'failed',
    retryable: options.retryable ?? false,
    retryAfterMs: options.retryAfterMs ?? null,
    message,
  };
}

function reservationOf(
  db: DatabaseAdapter,
  userId: string,
  hold: CouncilHold,
): ManagedUsageRequestReservation {
  return {
    db,
    userId,
    idempotencyKey: hold.idempotencyKey,
    requestHash: hold.requestHash,
    leaseToken: hold.leaseToken,
    estimatedCostMicrousd: hold.estimatedCostMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(hold.estimatedCostMicrousd),
    provider: hold.provider,
    model: hold.model,
    routeId: hold.routeId,
    quotaFeature: COUNCIL_QUOTA_FEATURE,
  };
}

/** What the searches of a call cost, which the search budget books in rows of its own. */
async function searchChargeMicrousd(
  db: DatabaseAdapter,
  userId: string,
  callKey: string,
): Promise<number> {
  const [row] = await db.query<{ total: number | string | null }>(
    `select coalesce(sum(coalesce(actual_cost_microusd, estimated_cost_microusd)), 0) as total
       from public.managed_usage_requests
      where user_id = $1 and starts_with(idempotency_key, $2)
        and status not in ('released', 'declined')`,
    [userId, `search:${callKey}`],
  );
  return Number(row?.total ?? 0);
}

function processedRequest(
  call: CouncilCall,
  route: { modelKey: string },
  input: {
    dispatchProvider: string;
    reservation: ManagedUsageRequestReservation;
    callKey: string;
    zeroDataRetentionOnly: boolean;
    noTrainingOnly: boolean;
    tools: ScheduledToolPlan | null;
  },
): ProcessedRequest {
  const messages: ProcessedRequest['llmRequest']['messages'] = [
    ...orderInstructionBlocks([{ layer: 'system', text: call.prompt.system }]).map(({ text }) => ({
      role: 'system' as const,
      content: text,
    })),
    ...call.prompt.messages,
  ];
  const question = call.prompt.messages.at(-1)?.content ?? '';
  const scope = {
    organizationId: call.organizationId,
    userId: call.userId,
    privacyClass: resolvePromptCachePrivacyClass({
      zeroDataRetentionOnly: input.zeroDataRetentionOnly,
    }),
  };
  return {
    // Search holds of the call nest under this id, so it is the key of the call’s own hold.
    requestId: input.callKey,
    chatSurface: 'web',
    killSwitchSubject: unattendedKillSwitchSubject({
      userId: call.userId,
      organizationId: call.organizationId,
      plan: call.planTier,
    }),
    sensitiveContextPresent: false,
    // Other agents’ words, sources and the chat so far are all in the prompt.
    untrustedContextPresent: true,
    organizationId: call.organizationId,
    managedUsage: input.reservation,
    chatRequest: {
      model: route.modelKey,
      messages: [{ role: 'user', content: question }],
      stream: true,
      ...(input.tools
        ? {
            web_search: input.tools.webSearch,
            web_fetch: input.tools.webFetch,
            code_execution: input.tools.codeExecution,
          }
        : {}),
    },
    // Left out on purpose: agents of one chat would otherwise share one sandbox.
    conversationId: undefined,
    requestedModel: route.modelKey,
    provider: input.dispatchProvider,
    estimatedCostMicrousd: call.room.holdMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(call.room.holdMicrousd),
    estimatedPromptTokens: call.shape.promptTokens,
    maxTokens: call.room.maxTokens,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: route.modelKey,
    subscriptionTier: call.planTier,
    zeroDataRetentionOnly: input.zeroDataRetentionOnly,
    noTrainingOnly: input.noTrainingOnly,
    resolvedTaskType: 'reasoning',
    classifierConfidence: 1,
    resolvedSlot: getSlotForModel(route.modelKey),
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: isFlagshipModel(route.modelKey),
    indicResult: detectIndicScript(question),
    ...(input.tools?.webDomainPolicy ? { webSearchDomainPolicy: input.tools.webDomainPolicy } : {}),
    llmRequest: {
      model: route.modelKey,
      messages,
      max_tokens: call.room.maxTokens,
      stream: true,
      ...(call.shape.effort ? { effort: call.shape.effort } : {}),
      ...(call.prompt.json ? { responseFormat: { type: 'json_object' as const } } : {}),
      usePromptCache: call.shape.cacheable && scope.privacyClass !== 'zero_retention',
      promptCacheScope: call.shape.cacheable ? scope : { ...scope, reuse: 'single_use' as const },
      ...(input.tools ? { tools: input.tools.tools } : {}),
    },
  };
}

/** The tools of a call that run without asking anyone, or null when none do. */
async function toolsFor(
  call: CouncilCall,
  route: { modelKey: string },
  dispatchProvider: string,
): Promise<ScheduledToolPlan | null> {
  const plan = await buildScheduledToolPlan({
    db: call.db,
    userId: call.userId,
    organizationId: call.organizationId,
    planTier: call.planTier,
    provider: dispatchProvider,
    model: route.modelKey,
    webAllowed: call.prompt.tools.web,
    codeAllowed: call.prompt.tools.code,
    connectors: [],
    untrustedContent: true,
    killSwitchSubject: unattendedKillSwitchSubject({
      userId: call.userId,
      organizationId: call.organizationId,
      plan: call.planTier,
    }),
  });
  const nameOf = (tool: unknown): string | null => {
    const name = (tool as { function?: { name?: unknown } } | null)?.function?.name;
    return typeof name === 'string' ? name : null;
  };
  const tools = plan.tools.filter((tool) => {
    const name = nameOf(tool);
    // A tool that would ask a person has nobody here to ask, and no agent may answer for them.
    return (
      name === null ||
      runsUnattendedWithoutAsking(name, plan.toolApprovalPolicy, plan.connectorPermissions)
    );
  });
  return tools.length > 0 ? { ...plan, tools, mcpTools: [] } : null;
}

interface Drained {
  text: string;
  usage: ObservedProviderUsage;
  finishReason: string | null;
  toolsUsed: string[];
  sources: CouncilSource[];
}

async function* reportText(
  chunks: AsyncIterable<StreamChunk>,
  onText: (text: string) => void,
): AsyncIterable<StreamChunk> {
  let text = '';
  for await (const chunk of chunks) {
    if (chunk.type === 'text-delta') {
      text += chunk.delta;
      onText(text);
    }
    yield chunk;
  }
}

async function complete(
  call: CouncilCall,
  processed: ProcessedRequest,
  pricing: { provider: string; model: string; routeId: string | null },
  signal: AbortSignal,
): Promise<Drained> {
  const provider = processed.provider;
  const entry = ADAPTER_PROVIDERS[provider];
  if (!entry) throw new Error('This model has no provider that can be reached');
  const request: ChatRequest = entry.buildChatRequest(processed);
  const response = await drainToLlmResponse(
    reportText(entry.buildAdapter(processed).stream(request, signal), call.onText),
    pricing.model,
    entry.mapError,
    resolveWireMode(provider),
  );
  const usage = createObservedProviderUsage();
  accumulateObservedProviderUsage(
    usage,
    {
      inputTokens: response.promptTokens,
      outputTokens: response.completionTokens,
      cacheReadTokens: response.cachedInputTokens ?? 0,
      cacheWriteTokens: response.cacheCreationInputTokens ?? 0,
      cacheWrite1hTokens: response.cacheCreation1hInputTokens ?? 0,
      cacheWrite12hTokens: response.cacheCreation12hInputTokens ?? 0,
      reasoningTokens: response.reasoningOutputTokens ?? 0,
      ...(response.speed ? { speed: response.speed } : {}),
    },
    pricing,
  );
  return {
    text: response.content.trim(),
    usage,
    finishReason: response.finishReason ?? null,
    toolsUsed: [],
    sources: [],
  };
}

function sourcesIn(chunk: Uint8Array): CouncilSource[] {
  const found: CouncilSource[] = [];
  for (const line of new TextDecoder().decode(chunk).split('\n')) {
    if (!line.startsWith('data: ') || !line.includes('x_search_results')) continue;
    try {
      const event = JSON.parse(line.slice(6)) as {
        choices?: Array<{ delta?: { x_search_results?: { content?: unknown } } }>;
      };
      const content = event.choices?.[0]?.delta?.x_search_results?.content;
      for (const entry of Array.isArray(content) ? content : []) {
        const { url, title } = entry as { url?: unknown; title?: unknown };
        if (typeof url !== 'string' || !/^https?:\/\//iu.test(url)) continue;
        found.push({
          url: url.slice(0, 2_000),
          title: (typeof title === 'string' && title.trim() ? title.trim() : url).slice(0, 300),
        });
      }
    } catch {
      // A line cut by the network is repeated whole by the loop’s next event.
    }
  }
  return found;
}

async function completeWithTools(
  call: CouncilCall,
  processed: ProcessedRequest,
  tools: ScheduledToolPlan,
  signal: AbortSignal,
): Promise<Drained> {
  const usage = createObservedProviderUsage();
  const projector = createPublicTextDeltaProjector();
  const toolsUsed = new Set<string>();
  const sources = new Map<string, CouncilSource>();
  let text = '';
  let reported: string | null = null;
  const inputs = classifyToolLoopInputs([], tools.tools, tools.toolApprovalPolicy);
  for await (const chunk of runToolLoop(processed, {
    mcpTools: [],
    approvalMode: inputs.approvalMode,
    toolApprovalPolicy: tools.toolApprovalPolicy,
    connectorPermissions: tools.connectorPermissions,
    unattended: true,
    userId: call.userId,
    maxSteps: call.room.steps,
    maxDurationMs: call.timeoutMs,
    usage,
    signal,
  })) {
    text += projector.push(extractAssistantTextDelta(chunk));
    call.onText(text);
    for (const source of sourcesIn(chunk)) {
      if (sources.size < MAX_SOURCES) sources.set(source.url, source);
    }
    for (const envelope of extractManagedAgentEventEnvelopes(chunk)) {
      if (envelope.event.type === 'tool-execution-start') toolsUsed.add(envelope.event.name);
      if (envelope.event.type === 'server-tool-use') toolsUsed.add(envelope.event.name);
      if (envelope.event.type === 'error') reported ??= envelope.event.message;
    }
  }
  text += projector.flush();
  signal.throwIfAborted();
  // Text written before an error is not a finished result.
  if (reported !== null) throw new Error(reported);
  return {
    text: text.trim(),
    usage,
    finishReason: null,
    toolsUsed: [...toolsUsed],
    sources: [...sources.values()],
  };
}

/** Ends a hold whose call gave nothing usable. The person pays nothing; what it cost is recorded. */
export async function releaseCouncilHold(input: {
  db: DatabaseAdapter;
  userId: string;
  hold: CouncilHold;
  started: boolean;
  reason: string;
}): Promise<void> {
  await finalizeManagedUsageRequest({
    ...reservationOf(input.db, input.userId, input.hold),
    outcome: 'failed',
    actualCostMicrousd: 0,
    usage: { type: COUNCIL_QUOTA_FEATURE, reason: input.reason },
    ...(input.started
      ? {
          absorbedProviderCostMicrousd: input.hold.estimatedCostMicrousd,
          absorbedReason: 'provider_failed_usage_unknown',
        }
      : {}),
  });
}

/** Settles an answer that is already stored. Repeating it changes nothing. */
export async function settleCouncilReceipt(input: {
  db: DatabaseAdapter;
  userId: string;
  hold: CouncilHold;
  usage: ObservedProviderUsage;
  conversationId: string | null;
  kind: string;
}): Promise<void> {
  await finalizeObservedManagedUsage({
    reservation: {
      ...reservationOf(input.db, input.userId, input.hold),
      attribution: { workload: 'council', sessionId: input.conversationId },
    },
    provider: input.hold.provider,
    model: input.hold.model,
    usage: input.usage,
    reason: `council_${input.kind}`,
  });
}

export async function callCouncilModel(call: CouncilCall): Promise<CouncilCallOutcome> {
  const name = modelDisplayNameById(call.model) ?? 'This model';
  const admission = await admitManagedCloudRoute({
    kind: 'background',
    account: {
      db: call.db,
      userId: call.userId,
      organizationId: call.organizationId,
      conversationId: call.conversationId,
    },
    planTier: call.planTier,
    // The person chose this model, or saw it before the start: another one never answers in its name.
    need: { selection: call.model, exactSelection: true, taskType: 'reasoning' },
  });
  if (admission.status === 'refused') {
    return failure(`${name} is not available right now.`, {
      retryable: admission.reason === 'policy_unreadable',
    });
  }
  const { policy } = admission;
  // The same model on another provider, for a try after one that failed.
  const routes = [admission.route, ...admission.route.fallbacks].filter(
    (entry) =>
      entry.modelKey === admission.route.modelKey &&
      Boolean(ADAPTER_PROVIDERS[dispatchProviderForSelectedRoute(entry)]),
  );
  const route = routes[(call.attempt - 1) % Math.max(1, routes.length)];
  if (!route) return failure(`${name} is not available right now.`);
  const dispatchProvider = dispatchProviderForSelectedRoute(route);
  try {
    // Before money is held: a provider without a key is refused here.
    buildServerProviderAdapter(dispatchProvider);
  } catch {
    return failure(`${name} is not available right now.`, { retryable: routes.length > 1 });
  }
  const tools = call.shape.tools ? await toolsFor(call, route, dispatchProvider) : null;

  const callKey = councilUsageKey(call);
  const hold: CouncilHold = {
    idempotencyKey: callKey,
    requestHash: fingerprintManagedUsageRequest({
      kind: COUNCIL_QUOTA_FEATURE,
      runId: call.runId,
      taskId: call.taskId,
      attempt: call.attempt,
      provider: route.provider,
      model: route.modelKey,
    }),
    leaseToken: call.leaseToken,
    provider: route.provider,
    model: route.modelKey,
    routeId: route.routeId,
    estimatedCostMicrousd: call.room.holdMicrousd,
  };
  await call.onHeld(hold);

  let reservation: ManagedUsageRequestReservation;
  try {
    reservation = await reserveManagedUsageRequest({
      db: call.db,
      userId: call.userId,
      organizationId: call.organizationId,
      idempotencyKey: callKey,
      requestHash: hold.requestHash,
      leaseToken: hold.leaseToken,
      leaseSeconds: Math.ceil(call.timeoutMs / MS_PER_SECOND) + LEASE_SLACK_SECONDS,
      provider: route.provider,
      model: route.modelKey,
      estimatedCostMicrousd: hold.estimatedCostMicrousd,
      planTier: call.planTier,
      isFlagship: isFlagshipModel(route.modelKey),
      quotaFeature: COUNCIL_QUOTA_FEATURE,
      attribution: { workload: 'council', sessionId: call.conversationId },
      ...(call.conversationId ? { conversationId: call.conversationId } : {}),
      ...(call.finishing
        ? {
            continuesAdmittedRun: true,
            parentIdempotencyKey: managedUsageIdempotencyKey({
              namespace: COUNCIL_USAGE_NAMESPACE,
              identity: { runId: call.runId },
            }),
          }
        : {}),
    });
  } catch (error) {
    if (!(error instanceof ManagedUsageRequestError)) throw error;
    if (error.status === 402 || error.status === 429 || classifyManagedQuotaErrorCode(error.code)) {
      const { error: worded } = await usageRefusalForAccount(error, {
        db: call.db,
        userId: call.userId,
        surface: 'web',
      });
      return { kind: 'usage_limit', message: worded.message };
    }
    logger.warn(
      { error, code: error.code, runId: call.runId },
      '[council] a call could not be held',
    );
    return failure('Usage could not be recorded, so nothing was sent.', { retryable: true });
  }

  const signal = AbortSignal.any([call.signal, AbortSignal.timeout(call.timeoutMs)]);
  const pricing = {
    provider: route.provider,
    model: route.modelKey,
    routeId: route.routeId ?? null,
  };
  let started = false;
  const release = (reason: string) =>
    releaseCouncilHold({ db: call.db, userId: call.userId, hold, started, reason }).catch(
      (error: unknown) => {
        // The lease ends the hold on its own when this cannot.
        logger.error({ error, runId: call.runId }, '[council] a hold could not be released');
      },
    );

  let drained: Drained;
  try {
    signal.throwIfAborted();
    await markManagedUsageProviderStarted(reservation);
    started = true;
    await call.onStarted();
    const processed = processedRequest(call, route, {
      dispatchProvider,
      reservation,
      callKey,
      zeroDataRetentionOnly: policy.zeroDataRetentionOnly,
      noTrainingOnly: policy.noTrainingOnly,
      tools,
    });
    drained = tools
      ? await completeWithTools(call, processed, tools, signal)
      : await complete(call, processed, pricing, signal);
  } catch (error) {
    await release(call.signal.aborted ? 'stopped' : 'provider_failed');
    if (call.signal.aborted) return { kind: 'stopped' };
    if (signal.aborted) {
      return failure(`${name} took too long to answer.`, { retryable: true });
    }
    if (error instanceof ManagedUsageRequestError) {
      return { kind: 'usage_limit', message: error.message };
    }
    const classified = classifyError(error);
    logger.warn(
      { runId: call.runId, category: classified.category, code: classified.code },
      '[council] a model call failed',
    );
    return failure(failureText(name, classified.category), {
      retryable: classified.retryable || (classified.fallbackable && routes.length > 1),
      retryAfterMs: classified.retryAfterSeconds
        ? classified.retryAfterSeconds * MS_PER_SECOND
        : null,
    });
  }

  if (isBlockedFinishReason(drained.finishReason)) {
    await release('declined');
    return failure(`${name} declined to answer this.`);
  }
  const cut = isMaxOutputFinishReason(drained.finishReason);
  if (!drained.text) {
    await release('empty');
    return failure(
      cut ? `${name} ran out of room before it answered.` : `${name} returned an empty answer.`,
      { retryable: true },
    );
  }

  const charge = observedManagedUsageChargeMicrousd(drained.usage, pricing);
  const receipt: CouncilReceipt = {
    text: drained.text,
    usage: drained.usage,
    chargeMicrousd:
      charge + (tools ? await searchChargeMicrousd(call.db, call.userId, callKey) : 0),
    paidByCredits: reservation.fundedByUsageCredits === true,
    provider: route.provider,
    routeId: route.routeId ?? null,
    toolsUsed: drained.toolsUsed,
    sources: drained.sources,
    cut,
  };
  // If this process dies from here on, the ledger still charges what was delivered and no more.
  await recordManagedUsageSpend(reservation, charge).catch((error: unknown) => {
    logger.warn(
      { error, runId: call.runId },
      '[council] the spend of a call was not recorded early',
    );
  });
  if (!(await call.onAnswered(receipt))) {
    await release('superseded');
    return { kind: 'stopped' };
  }
  try {
    await finalizeObservedManagedUsage({
      reservation,
      provider: pricing.provider,
      model: pricing.model,
      usage: drained.usage,
      reason: 'council_call',
    });
    return { kind: 'answered', receipt, settled: true };
  } catch (error) {
    logger.error({ error, runId: call.runId }, '[council] an answer is stored but not settled yet');
    return { kind: 'answered', receipt, settled: false };
  }
}

function failureText(name: string, category: ErrorCategory): string {
  switch (category) {
    case 'rate_limit':
    case 'server_overload':
    case 'capacity_off_switch':
    case 'quota_exhausted':
      return `${name} is busy right now.`;
    case 'api_timeout':
      return `${name} took too long to answer.`;
    case 'context_overflow':
      return `${name} could not hold everything it was given.`;
    case 'safety':
    case 'content_blocked':
      return `${name} declined to answer this.`;
    default:
      return `${name} could not answer.`;
  }
}

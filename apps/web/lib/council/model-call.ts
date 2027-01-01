import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ServerSentEventDecoder } from '@agiworkforce/client-runtime';
import { classifyError, type ErrorCategory } from '@agiworkforce/provider-runtime';
import {
  classifyManagedQuotaErrorCode,
  getSlotForModel,
  isFlagshipModel,
  modelDisplayNameById,
  resolvePromptCachePrivacyClass,
  USAGE_LIMIT_STOP_DELTA_KEY,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';

import {
  ADAPTER_PROVIDERS,
  resolveWireMode,
} from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import { drainToLlmResponse } from '@/app/api/llm/v1/chat/completions/lib/adapter-response';
import {
  createUsageAccumulator,
  type UsageAccumulator,
} from '@/app/api/llm/v1/chat/completions/lib/adapter-usage';
import { AssistantTurnSourceCollector } from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-sources';
import { extractAssistantTextDelta } from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence';
import { createPublicTextDeltaProjector } from '@/app/api/llm/v1/chat/completions/lib/agent-event-stream';
import { extractManagedAgentEventEnvelopes } from '@/app/api/llm/v1/chat/completions/lib/managed-agent-stream';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { stoppedTurnUsage } from '@/app/api/llm/v1/chat/completions/lib/stream-transform';
import { runToolLoop } from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import { classifyToolLoopInputs } from '@/app/api/llm/v1/chat/completions/lib/tool-loop-routing';
import {
  isBlockedFinishReason,
  isMaxOutputFinishReason,
} from '@/app/api/llm/v1/chat/completions/lib/turn-completeness';
import {
  usageOfFailedCall,
  usageOfUngivenAnswer,
} from '@/app/api/llm/v1/chat/completions/lib/undelivered-call';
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
  observedProviderCostMicrousd,
  type ObservedProviderUsage,
  type ProviderUsagePricingContext,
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
import {
  runsUnattendedWithoutAsking,
  type UnattendedRunTrust,
} from '@/lib/services/unattended-tool-gate';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { errorIsProviderFailure } from '@/lib/services/uncharged-day';
import { isCacheTokensDisjointFromInput } from '@/lib/services/llm-cost-calculator';
import { sandboxComputeKeyPrefix } from '@/lib/e2b/compute-metering';
import { EXECUTE_CODE_TOOL } from '@/lib/e2b/execution-tools';

import { URL_FETCH_TOOL } from '@/lib/url-fetch/url-fetch-tool';
import { WEB_SEARCH_TOOL } from '@/lib/web-search/web-search-tool';

import type { CouncilCallRoom, CouncilCallShape } from './pricing';
import { withoutTools, type CouncilPrompt } from './prompts';
import type { CouncilFoundSource, CouncilWithheldTool } from './state';

/** One paid model call of a council: admitted, held, made, stored and settled. */

const COUNCIL_USAGE_NAMESPACE = 'council';
export const COUNCIL_QUOTA_FEATURE = 'council';
const LEASE_SLACK_SECONDS = 300;
const MS_PER_SECOND = 1_000;
const MAX_SOURCES = 60;
const MAX_FRAME_CHARACTERS = 8 * 1_048_576;
const USAGE_SPENT = 'Your usage does not cover the next step right now.';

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
  /** The part of the text that was written after the last tool was used. */
  afterTools: string;
  /** Tools the prompt asked for that this call did not get. */
  withheld: CouncilWithheldTool[];
  usage: ObservedProviderUsage;
  /** Everything the model read, cached parts included, however its provider counts them. */
  inputTokens: number;
  chargeMicrousd: number;
  /** The part of the charge that bought credits paid. */
  creditMicrousd: number;
  provider: string;
  routeId: string | null;
  toolsUsed: string[];
  sources: CouncilFoundSource[];
  /** The model stopped at its length limit. */
  cut: boolean;
}

/** What tools of a call cost beside its own hold: searches and sandbox time are charged as they run. */
export interface CouncilToolCharge {
  chargeMicrousd: number;
  creditMicrousd: number;
}

const NO_TOOL_CHARGE: CouncilToolCharge = { chargeMicrousd: 0, creditMicrousd: 0 };

type CallEnd =
  | { kind: 'answered'; receipt: CouncilReceipt; settled: boolean }
  /** The person’s plan or credits do not cover this now, and what was begun is not charged. */
  | { kind: 'usage_limit'; message: string }
  | {
      kind: 'failed';
      retryable: boolean;
      retryAfterMs: number | null;
      message: string;
      /** The model answered, but not in a way that can be used. Worth asking again once. */
      unreadable?: boolean;
    }
  /** Somebody stopped it, or another process took it over. `kept` says its text stays, as stopped. */
  | { kind: 'stopped'; kept: boolean };

export type CouncilCallOutcome = CallEnd & { tools: CouncilToolCharge };

export type CouncilCallEnder = 'person' | 'platform';

export interface CouncilCall {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  conversationId: string | null;
  runId: string;
  taskId: string;
  /** Numbers the hold, which needs a key of its own each time. */
  attempt: number;
  /** How often this failed before, which moves it to another provider of the same model. */
  tries: number;
  leaseToken: string;
  model: string;
  prompt: CouncilPrompt;
  shape: CouncilCallShape;
  room: CouncilCallRoom;
  /** The most the council gave this call. */
  allowanceMicrousd: number;
  timeoutMs: number;
  signal: AbortSignal;
  /** Who ended the call once `signal` is aborted: the person, or the platform taking the work away. */
  endedBy(): CouncilCallEnder | null;
  /**
   * Keeps what the person had read of this answer when they stopped it, and ends its task as
   * stopped. False when they had read nothing, or when it cannot be kept.
   */
  keepStopped(): Promise<boolean>;
  /** Whether the prompt holds what the person said or keeps elsewhere, beside the request itself. */
  privateContext: boolean;
  /** Addresses the person wrote, which a tool may open together with the rest of their site. */
  shownUrls: readonly string[];
  /** Addresses an earlier search of the council gave, which a tool may open exactly as they are. */
  foundUrls: readonly string[];
  /** Whether a reply can be used, asked before the person is charged for it. */
  accepts(text: string, afterTools: string): boolean;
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
  options: { retryable?: boolean; retryAfterMs?: number | null; unreadable?: boolean } = {},
): CallEnd {
  return {
    kind: 'failed',
    retryable: options.retryable ?? false,
    retryAfterMs: options.retryAfterMs ?? null,
    message,
    ...(options.unreadable ? { unreadable: true } : {}),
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

/**
 * What the searches and the sandbox time of a call cost. Each is a request of its
 * own in the ledger, charged when it ran, whatever becomes of the call.
 */
export async function readCouncilToolCharge(
  db: DatabaseAdapter,
  userId: string,
  callKey: string,
  /** A lost call that the ledger settled before the council heard of it is owed as well. */
  options: { andCall?: boolean } = {},
): Promise<CouncilToolCharge> {
  const [row] = await db.query<{ total: number | string; credits: number | string }>(
    `select coalesce(sum(coalesce(actual_cost_microusd, estimated_cost_microusd)), 0) as total,
            coalesce(sum(coalesce(actual_cost_microusd, estimated_cost_microusd))
                       filter (where is_overage), 0) as credits
       from public.managed_usage_requests
      where user_id = $1 and status not in ('released', 'declined')
        and (starts_with(idempotency_key, $2) or starts_with(idempotency_key, $3)
             or ($4 and idempotency_key = $5 and actual_cost_microusd is not null))`,
    [
      userId,
      `search:${callKey}`,
      sandboxComputeKeyPrefix(callKey),
      options.andCall === true,
      callKey,
    ],
  );
  return { chargeMicrousd: Number(row?.total ?? 0), creditMicrousd: Number(row?.credits ?? 0) };
}

/** Whether the call itself ended up on bought credits, which a later step of it can change. */
async function endedOnCredits(
  reservation: ManagedUsageRequestReservation,
  callKey: string,
): Promise<boolean> {
  if (reservation.fundedByUsageCredits === true) return true;
  const [row] = await reservation.db.query<{ is_overage: boolean | null }>(
    `select is_overage from public.managed_usage_requests
      where user_id = $1 and idempotency_key = $2`,
    [reservation.userId, callKey],
  );
  return row?.is_overage === true;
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
    withheld: readonly CouncilWithheldTool[];
  },
): ProcessedRequest {
  const messages: ProcessedRequest['llmRequest']['messages'] = [
    ...orderInstructionBlocks([
      { layer: 'system', text: call.prompt.system },
      ...(input.withheld.length > 0
        ? [{ layer: 'system' as const, text: withoutTools(input.withheld) }]
        : []),
    ]).map(({ text }) => ({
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
    // The chat, the project and what the person added are flattened into one message here, so the
    // loop cannot see them for itself. A page must not get an agent to send them out in an address.
    sensitiveContextPresent: call.privateContext,
    // Other agents’ words, sources and the chat so far are all in the prompt.
    untrustedContextPresent: true,
    turnTrust: {
      untrusted: true,
      shownUrls: [...call.shownUrls],
      searchUrls: [...call.foundUrls],
    },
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

interface CallTools {
  /** The tools that run without asking anyone, or null when none do. */
  plan: ScheduledToolPlan | null;
  withheld: CouncilWithheldTool[];
}

async function toolsFor(
  call: CouncilCall,
  route: { modelKey: string },
  dispatchProvider: string,
): Promise<CallTools> {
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
  const runs = (name: string, trust?: UnattendedRunTrust) =>
    runsUnattendedWithoutAsking(
      name,
      plan.toolApprovalPolicy,
      plan.connectorPermissions,
      undefined,
      trust,
    );
  const trust = { untrustedContentInContext: true, sensitiveSourceAvailable: call.privateContext };
  // A tool that would ask a person has nobody here to ask, and no agent may answer for them. A page
  // is judged by its address when it is opened, so the search that finds pages stands for both.
  const allowed = (name: string) =>
    runs(name) && runs(name === URL_FETCH_TOOL ? WEB_SEARCH_TOOL : name, trust);
  const tools = plan.tools.filter((tool) => {
    const name = nameOf(tool);
    return name === null || allowed(name);
  });
  const refused = new Set(plan.tools.filter((tool) => !tools.includes(tool)).map(nameOf));
  const { web, code } = call.prompt.tools;
  const searches = plan.webSearch && !refused.has(WEB_SEARCH_TOOL);
  return {
    plan: tools.length > 0 ? { ...plan, tools, mcpTools: [] } : null,
    withheld: [
      ...(web && !searches ? ['search' as const] : []),
      ...(web && searches && refused.has(URL_FETCH_TOOL) ? ['pages' as const] : []),
      ...(code && (!plan.codeExecution || refused.has(EXECUTE_CODE_TOOL)) ? ['code' as const] : []),
    ],
  };
}

/** What a call is known or estimated to have used by now, kept whatever becomes of it. */
interface CallSpend {
  usage: ObservedProviderUsage;
  /** The step that ended the call failed on the provider's side alone. */
  providerFault: boolean;
}

/** Who pays for a call that gave no answer: the account, its day for uncharged calls, or nobody. */
type CallPayer = 'account' | 'day' | 'nobody';

function countUsage(
  spend: CallSpend,
  usage: UsageAccumulator,
  pricing: ProviderUsagePricingContext,
  estimated = false,
): void {
  accumulateObservedProviderUsage(
    spend.usage,
    {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens: usage.cacheReadInputTokens ?? 0,
      cacheWriteTokens: usage.cacheCreationInputTokens ?? 0,
      cacheWrite1hTokens: usage.cacheCreation1hInputTokens ?? 0,
      cacheWrite12hTokens: usage.cacheCreation12hInputTokens ?? 0,
      reasoningTokens: usage.reasoningOutputTokens ?? 0,
      ...(usage.speed ? { speed: usage.speed } : {}),
      ...(estimated ? { tokenSource: 'estimated' as const } : {}),
    },
    pricing,
  );
}

interface Drained {
  text: string;
  afterTools: string;
  /** Set when the run stopped because usage ran out between two of its steps. */
  limit?: string;
  finishReason: string | null;
  toolsUsed: string[];
  sources: CouncilFoundSource[];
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

function callSize(call: CouncilCall, model: string) {
  return {
    estimatedPromptTokens: call.shape.promptTokens,
    maxOutputTokens: call.room.maxTokens,
    model,
  };
}

async function complete(
  call: CouncilCall,
  processed: ProcessedRequest,
  pricing: ProviderUsagePricingContext,
  spend: CallSpend,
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
  ).catch((error: unknown) => {
    spend.providerFault = errorIsProviderFailure(error);
    const used = usageOfFailedCall(error, callSize(call, pricing.model), signal);
    if (used) countUsage(spend, used, pricing, true);
    throw error;
  });
  countUsage(spend, usageOfUngivenAnswer(response), pricing);
  const text = response.content.trim();
  return {
    text,
    afterTools: text,
    finishReason: response.finishReason ?? null,
    toolsUsed: [],
    sources: [],
  };
}

/** What a call found, the pages its text cites first, and which of them it read. */
function sourcesFound(
  collector: AssistantTurnSourceCollector,
  opened: ReadonlySet<string>,
  text: string,
): CouncilFoundSource[] {
  // A provider that searches by itself cites what it read, and lists the rest.
  const cited = collector.citationSnapshot() ?? [];
  const read = new Set([...opened, ...cited.map((source) => source.url)]);
  const byUrl = new Map<string, CouncilFoundSource>();
  for (const { url, title } of [...cited, ...(collector.snapshot(text) ?? [])]) {
    if (!/^https?:\/\//iu.test(url) || byUrl.has(url)) continue;
    byUrl.set(url, {
      url: url.slice(0, 2_000),
      title: title.trim().slice(0, 300) || url,
      opened: read.has(url),
    });
  }
  return [...byUrl.values()].slice(0, MAX_SOURCES);
}

interface RunFrame {
  /** Why the last step ended. */
  finishReason?: string;
  /** What the loop says when usage ran out between two steps. */
  limit?: string;
  /** Pages that were read, not only listed by a search. */
  opened?: string[];
}

const FRAME_KEYS = ['finish_reason', USAGE_LIMIT_STOP_DELTA_KEY, URL_FETCH_TOOL];

/** What a frame of the loop says beside its text. */
function readFrame(data: string): RunFrame {
  if (!FRAME_KEYS.some((name) => data.includes(name))) return {};
  try {
    const [choice] =
      (
        JSON.parse(data) as {
          choices?: Array<{ finish_reason?: unknown; delta?: Record<string, unknown> }>;
        }
      ).choices ?? [];
    const stop = choice?.delta?.[USAGE_LIMIT_STOP_DELTA_KEY] as { message?: unknown } | undefined;
    const results = choice?.delta?.['x_search_results'] as
      { tool?: unknown; content?: Array<{ url?: unknown }> } | undefined;
    const pages = results?.tool === URL_FETCH_TOOL ? (results.content ?? []) : [];
    return {
      opened: pages.flatMap(({ url }) => (typeof url === 'string' ? [url] : [])),
      ...(stop ? { limit: typeof stop.message === 'string' ? stop.message : '' } : {}),
      ...(typeof choice?.finish_reason === 'string' ? { finishReason: choice.finish_reason } : {}),
    };
  } catch {
    return {};
  }
}

async function completeWithTools(
  call: CouncilCall,
  processed: ProcessedRequest,
  tools: ScheduledToolPlan,
  spend: CallSpend,
  signal: AbortSignal,
): Promise<Drained> {
  const projector = createPublicTextDeltaProjector();
  const toolsUsed = new Set<string>();
  const found = new AssistantTurnSourceCollector();
  const opened = new Set<string>();
  let text = '';
  let toolsEndAt = 0;
  let reported: string | null = null;
  let limit: string | undefined;
  let finishReason: string | null = null;
  const frames = new ServerSentEventDecoder(MAX_FRAME_CHARACTERS);
  const decoder = new TextDecoder();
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
    costCeilingMicrousd: call.allowanceMicrousd,
    hasToFinish: call.finishing,
    usage: spend.usage,
    onProviderFault: (fault) => {
      spend.providerFault = fault;
    },
    signal,
  })) {
    for (const { data } of frames.push(decoder.decode(chunk, { stream: true }))) {
      const frame = readFrame(data);
      limit ??= frame.limit;
      finishReason = frame.finishReason ?? finishReason;
      for (const url of frame.opened ?? []) opened.add(url);
    }
    text += projector.push(extractAssistantTextDelta(chunk));
    call.onText(text);
    found.ingestWireBytes(chunk);
    for (const envelope of extractManagedAgentEventEnvelopes(chunk)) {
      const { type } = envelope.event;
      if (type === 'tool-execution-start' || type === 'server-tool-use') {
        toolsUsed.add(envelope.event.name);
        toolsEndAt = text.length;
      }
      if (envelope.event.type === 'error') reported ??= envelope.event.message;
    }
  }
  text += projector.flush();
  signal.throwIfAborted();
  // Text written before an error is not a finished result.
  if (reported !== null) throw new Error(reported);
  const afterTools = text.slice(toolsEndAt).trim();
  text = text.trim();
  return {
    text,
    afterTools,
    ...(limit === undefined ? {} : { limit }),
    finishReason,
    toolsUsed: [...toolsUsed],
    sources: sourcesFound(found, opened, text),
  };
}

/**
 * Ends the hold of a call whose process went away. The person pays nothing for it, as for any work
 * the platform lost. Nobody knows how far the provider got, so once it was asked the cost is
 * recorded at the hold, which is the most it can have been.
 */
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
          neverCharged: true,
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
  const end = await makeCall(call);
  if (end.kind === 'answered') return { ...end, tools: NO_TOOL_CHARGE };
  // What its tools did is charged although the call gave nothing, and so is the call itself once the
  // day's allowance for uncharged ones is spent, so the council counts both.
  return {
    ...end,
    tools: await readCouncilToolCharge(call.db, call.userId, councilUsageKey(call), {
      andCall: true,
    }),
  };
}

async function makeCall(call: CouncilCall): Promise<CallEnd> {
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
  const route = routes[call.tries % Math.max(1, routes.length)];
  if (!route) return failure(`${name} is not available right now.`);
  const dispatchProvider = dispatchProviderForSelectedRoute(route);
  try {
    // Before money is held: a provider without a key is refused here.
    buildServerProviderAdapter(dispatchProvider);
  } catch {
    return failure(`${name} is not available right now.`, { retryable: routes.length > 1 });
  }
  const { plan: tools, withheld } = call.shape.tools
    ? await toolsFor(call, route, dispatchProvider)
    : { plan: null, withheld: [] };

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
  const spend: CallSpend = { usage: createObservedProviderUsage(), providerFault: false };
  let drained: Drained;
  const release = (reason: string, payer: CallPayer = 'day') =>
    finalizeObservedManagedUsage({
      reservation,
      provider: pricing.provider,
      model: pricing.model,
      usage: spend.usage,
      reason: `council_${reason}`,
      cancelled: true,
      ...(payer === 'account'
        ? { stopped: true, withinHold: true }
        : { uncharged: true, neverCharged: payer === 'nobody' }),
    }).catch((error: unknown) => {
      // The lease ends the hold on its own when this cannot.
      logger.error({ error, runId: call.runId }, '[council] a hold could not be released');
    });
  /** Releases a whole reply that is no use. One that came without counts is estimated. */
  const discard = (reason: string, text: string) => {
    if (observedProviderCostMicrousd(spend.usage, pricing) === 0 && (text || !tools)) {
      const arrived = stoppedTurnUsage({
        usage: createUsageAccumulator(),
        deliveredNothing: false,
        deliveredText: text,
        ...callSize(call, pricing.model),
      });
      countUsage(spend, arrived, pricing, true);
    }
    return release(reason);
  };

  try {
    signal.throwIfAborted();
    await markManagedUsageProviderStarted(reservation);
    await call.onStarted();
    const processed = processedRequest(call, route, {
      dispatchProvider,
      reservation,
      callKey,
      zeroDataRetentionOnly: policy.zeroDataRetentionOnly,
      noTrainingOnly: policy.noTrainingOnly,
      tools,
      withheld,
    });
    drained = tools
      ? await completeWithTools(call, processed, tools, spend, signal)
      : await complete(call, processed, pricing, spend, signal);
  } catch (error) {
    if (call.signal.aborted) {
      const byPerson = call.endedBy() === 'person';
      // Kept before it is paid for, so that nobody pays for a text that is gone.
      const kept = byPerson && (await keptStopped(call));
      await release('stopped', kept ? 'account' : byPerson ? 'day' : 'nobody');
      return { kind: 'stopped', kept };
    }
    if (signal.aborted) {
      await release('timed_out');
      return failure(`${name} took too long to answer.`, { retryable: true });
    }
    await release('provider_failed', spend.providerFault ? 'nobody' : 'day');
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

  if (drained.limit !== undefined) {
    // It stopped in the middle of its work. What it had written is not a result.
    await release('usage_limit');
    return { kind: 'usage_limit', message: drained.limit || USAGE_SPENT };
  }
  if (isBlockedFinishReason(drained.finishReason)) {
    await release('declined');
    return failure(`${name} declined to answer this.`);
  }
  const cut = isMaxOutputFinishReason(drained.finishReason);
  if (!drained.afterTools) {
    await discard('empty', drained.text);
    return failure(
      cut ? `${name} ran out of room before it answered.` : `${name} returned an empty answer.`,
      { retryable: true },
    );
  }

  if (!call.accepts(drained.text, drained.afterTools)) {
    await discard('unreadable', drained.text);
    return failure(`${name} gave a reply that could not be read.`, {
      retryable: true,
      unreadable: true,
    });
  }

  const charge = observedManagedUsageChargeMicrousd(spend.usage, pricing);
  const beside = tools
    ? await readCouncilToolCharge(call.db, call.userId, callKey)
    : NO_TOOL_CHARGE;
  const { usage } = spend;
  const receipt: CouncilReceipt = {
    text: drained.text,
    afterTools: drained.afterTools,
    withheld,
    usage,
    inputTokens: isCacheTokensDisjointFromInput(dispatchProvider)
      ? usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
      : usage.inputTokens,
    chargeMicrousd: charge + beside.chargeMicrousd,
    creditMicrousd:
      ((await endedOnCredits(reservation, callKey)) ? charge : 0) + beside.creditMicrousd,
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
    await release('superseded', 'nobody');
    return { kind: 'stopped', kept: false };
  }
  try {
    await finalizeObservedManagedUsage({
      reservation,
      provider: pricing.provider,
      model: pricing.model,
      usage,
      reason: 'council_call',
    });
    return { kind: 'answered', receipt, settled: true };
  } catch (error) {
    logger.error({ error, runId: call.runId }, '[council] an answer is stored but not settled yet');
    return { kind: 'answered', receipt, settled: false };
  }
}

/**
 * A person who stopped a call pays for an answer they read and keep, as in a chat; without one it
 * falls under the day for uncharged calls. Work the platform took away is made again, and nobody
 * pays for the first try.
 */
function keptStopped(call: CouncilCall): Promise<boolean> {
  return call.keepStopped().catch((error: unknown) => {
    logger.warn({ error, runId: call.runId }, '[council] the text of a stopped call was not kept');
    return false;
  });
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

import 'server-only';

import { randomUUID } from 'node:crypto';
import type { QuickWriteRequest, QuickWriteResponse } from '@agiworkforce/cloud-contracts';
import { modelRegistry } from '@agiworkforce/model-registry';
import { openAIWireRequestToChatRequest } from '@agiworkforce/provider-protocol';
import { estimateTokens } from '@agiworkforce/routing';
import {
  getRoutingSlotDefinition,
  getTierPolicy,
  type ChatRequest,
  type RoutingSlot,
  type StreamChunk,
} from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { resolveWireMode } from '@/app/api/llm/v1/chat/completions/lib/adapter-providers';
import { drainToLlmResponse } from '@/app/api/llm/v1/chat/completions/lib/adapter-response';
import { addUsageOfFailedCall } from '@/app/api/llm/v1/chat/completions/lib/undelivered-call';
import { logger } from '@/lib/logger';
import { orderInstructionBlocks } from '@/lib/prompts/instruction-precedence';
import { resolvePrompt } from '@/lib/prompts/prompt-registry';
import {
  admitManagedCloudRoute,
  type ManagedCloudRefused,
} from '@/lib/server/managed-cloud-routing/admission';
import { buildCustomInstructionsPreamble } from '@/lib/server/user-identity';
import { minimizeCallThinking } from '@/lib/server/utility-call-thinking';
import { reserveBackgroundUsage } from '@/lib/services/background-usage-lease';
import type { TokenUsage } from '@/lib/services/llm-cost-calculator';
import { fingerprintManagedUsageRequest } from '@/lib/services/managed-usage-request-service';
import {
  buildServerProviderAdapter,
  listAvailableManagedProviderIds,
  toGenericUpstreamError,
} from '@/lib/services/provider-adapter-service';
import { errorIsProviderFailure } from '@/lib/services/uncharged-day';
import {
  parseQuickWriteReply,
  quickWriteMaxOutputTokens,
  quickWriteUserMessage,
  type QuickWriteReply,
} from '@/lib/services/quick-write-turn';

export const QUICK_WRITE_QUOTA_FEATURE = 'quick_write';

const DEFAULT_SLOT: RoutingSlot = 'voice_rewrite';
const MAX_ATTEMPTS = 2;
const DEADLINE_MS = 20_000;
const LEASE_SECONDS = 60;

/**
 * Why no text came back. These words are what is logged and written to the
 * usage record, never the provider's own error text, which can quote the
 * person's words back.
 */
export type QuickWriteFailureReason =
  | 'cancelled'
  | 'timed_out'
  | 'provider_failed'
  | 'provider_refused'
  | 'reply_cut_off'
  | 'reply_unusable'
  | 'model_unavailable';

export class QuickWriteFailedError extends Error {
  constructor(readonly reason: QuickWriteFailureReason) {
    super(`Quick Write failed: ${reason}`);
    this.name = 'QuickWriteFailedError';
  }
}

export interface QuickWriteAccount {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
}

export interface QuickWriteRoute {
  modelKey: string;
  provider: string;
  routeId: string;
  providerModelId: string;
  dispatchProvider: string;
}

async function admitDefaultSlot(
  account: QuickWriteAccount,
): Promise<QuickWriteRoute | ManagedCloudRefused | null> {
  if (!getTierPolicy(account.planTier).allowedSlots.includes(DEFAULT_SLOT)) return null;
  const { modelId, provider } = getRoutingSlotDefinition(DEFAULT_SLOT);
  const admission = await admitManagedCloudRoute({
    kind: 'fixed_model',
    account: {
      db: account.db,
      userId: account.userId,
      organizationId: account.organizationId,
    },
    need: { modelKey: modelId, provider },
  });
  if (admission.status === 'refused') return admission;
  const route = modelRegistry.routes[admission.routeId as keyof typeof modelRegistry.routes];
  if (!route || !listAvailableManagedProviderIds().has(admission.dispatchProvider)) return null;
  return {
    modelKey: modelId,
    provider: route.provider,
    routeId: admission.routeId,
    providerModelId: route.providerModelId,
    dispatchProvider: admission.dispatchProvider,
  };
}

/**
 * The model for one call. A model the person chose is used as chosen or
 * refused, never swapped. Without one, the voice rewrite slot serves every plan
 * whose tier policy lists it, and the economy utility route stands in when the
 * account's rules or a missing key keep that slot's provider out.
 */
export async function resolveQuickWriteRoute(
  account: QuickWriteAccount,
  model: string,
): Promise<QuickWriteRoute | ManagedCloudRefused> {
  const scope = {
    db: account.db,
    userId: account.userId,
    organizationId: account.organizationId,
  };
  if (!model) {
    const slot = await admitDefaultSlot(account);
    if (slot && (!('status' in slot) || slot.reason === 'policy_unreadable')) return slot;
  }
  const admission = await admitManagedCloudRoute(
    model
      ? {
          kind: 'background',
          account: scope,
          planTier: account.planTier,
          need: { selection: model, taskType: 'simple_chat', exactSelection: true },
        }
      : { kind: 'utility', account: scope },
  );
  if (admission.status === 'refused') return admission;
  const { route, dispatchProvider } = admission;
  return {
    modelKey: route.modelKey,
    provider: route.provider,
    routeId: route.routeId,
    providerModelId: route.providerModelId,
    dispatchProvider,
  };
}

/** The account's own instructions, or none when they cannot be read: they are a preference. */
async function accountInstructions(account: QuickWriteAccount): Promise<string> {
  try {
    return (await buildCustomInstructionsPreamble(account.db, account.userId)) ?? '';
  } catch (error) {
    logger.warn(
      { error, userId: account.userId },
      '[quick-write] account instructions unreadable; writing without them',
    );
    return '';
  }
}

async function quickWriteSystem(
  account: QuickWriteAccount,
  request: QuickWriteRequest,
): Promise<{ text: string; stamp: string }> {
  const prompt = resolvePrompt(
    request.task === 'clean' ? 'quick_write.clean' : 'quick_write.write',
  );
  const text = orderInstructionBlocks([
    { layer: 'system', text: prompt.text },
    {
      layer: 'personalized',
      text: request.task === 'write' ? await accountInstructions(account) : '',
    },
  ])
    .map((block) => block.text)
    .filter((block) => block.length > 0)
    .join('\n\n');
  return { text, stamp: prompt.stamp };
}

type StopReason = Extract<StreamChunk, { type: 'stop' }>['reason'];

async function* watchStop(
  chunks: AsyncIterable<StreamChunk>,
  onStop: (reason: StopReason) => void,
): AsyncIterable<StreamChunk> {
  for await (const chunk of chunks) {
    if (chunk.type === 'stop') onStop(chunk.reason);
    yield chunk;
  }
}

function emptyUsage(): Required<
  Pick<
    TokenUsage,
    | 'promptTokens'
    | 'completionTokens'
    | 'totalTokens'
    | 'cacheReadInputTokens'
    | 'cacheCreationInputTokens'
    | 'cacheCreation1hInputTokens'
  >
> {
  return {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
    cacheCreation1hInputTokens: 0,
  };
}

export async function runQuickWrite(input: {
  account: QuickWriteAccount;
  request: QuickWriteRequest;
  route: QuickWriteRoute;
  signal: AbortSignal;
  networkId?: string | null;
}): Promise<QuickWriteResponse> {
  const { account, request, route } = input;
  const startedAt = Date.now();
  const system = await quickWriteSystem(account, request);
  const thinking: Pick<ChatRequest, 'effort' | 'thinking'> = {};
  const maxOutputTokens =
    quickWriteMaxOutputTokens(request) + minimizeCallThinking(thinking, route.modelKey);
  let wireMode: ReturnType<typeof resolveWireMode>;
  let adapter: ReturnType<typeof buildServerProviderAdapter>;
  try {
    wireMode = resolveWireMode(route.dispatchProvider);
    adapter = buildServerProviderAdapter(route.dispatchProvider);
  } catch {
    throw new QuickWriteFailedError('model_unavailable');
  }

  const promptTokensPerAttempt = estimateTokens(
    `${system.text}\n${quickWriteUserMessage(request, { remindReplyForm: true })}`,
    route.modelKey,
  );
  const lease = await reserveBackgroundUsage({
    db: account.db,
    userId: account.userId,
    organizationId: account.organizationId,
    planTier: account.planTier,
    idempotencyKey: `quick-write:${account.userId}:${randomUUID()}`,
    // Sizes only: a stored digest of the words could be matched against a guess.
    requestHash: fingerprintManagedUsageRequest({
      kind: QUICK_WRITE_QUOTA_FEATURE,
      task: request.task,
      textChars: request.text.length,
      selectionChars: request.selection.length,
      previousChars: request.previous.length,
      windowChars: request.windowText.length,
      provider: route.provider,
      model: route.modelKey,
    }),
    provider: route.provider,
    model: route.modelKey,
    routeId: route.routeId,
    estimatedPromptTokens: promptTokensPerAttempt * MAX_ATTEMPTS,
    maxOutputTokens: maxOutputTokens * MAX_ATTEMPTS,
    leaseSeconds: LEASE_SECONDS,
    quotaFeature: QUICK_WRITE_QUOTA_FEATURE,
    askedFor: true,
    ...(input.networkId ? { networkId: input.networkId } : {}),
  });

  const usage = emptyUsage();
  let providerFault = false;
  const record = {
    type: QUICK_WRITE_QUOTA_FEATURE,
    task: request.task,
    promptStamp: system.stamp,
  };
  const deadline = AbortSignal.timeout(DEADLINE_MS);
  const signal = AbortSignal.any([input.signal, deadline]);
  const stopped = (): QuickWriteFailureReason | null =>
    input.signal.aborted ? 'cancelled' : deadline.aborted ? 'timed_out' : null;

  const attempt = async (remindReplyForm: boolean): Promise<QuickWriteReply | null> => {
    let stopReason: StopReason | null = null;
    const chatRequest = openAIWireRequestToChatRequest({
      model: route.providerModelId,
      messages: [
        { role: 'system', content: system.text },
        { role: 'user', content: quickWriteUserMessage(request, { remindReplyForm }) },
      ],
      max_tokens: maxOutputTokens,
      temperature: 0,
      stream: false,
    });
    Object.assign(chatRequest, thinking);
    chatRequest.promptCache = { reuse: 'single_use' };
    let content: string;
    try {
      const response = await drainToLlmResponse(
        watchStop(adapter.stream(chatRequest, signal), (reason) => {
          stopReason = reason;
        }),
        route.modelKey,
        (chunk) => toGenericUpstreamError(route.dispatchProvider, chunk),
        wireMode,
      );
      usage.promptTokens += response.promptTokens;
      usage.completionTokens += response.completionTokens;
      usage.totalTokens += response.totalTokens;
      usage.cacheReadInputTokens += response.cachedInputTokens ?? 0;
      usage.cacheCreationInputTokens += response.cacheCreationInputTokens ?? 0;
      usage.cacheCreation1hInputTokens += response.cacheCreation1hInputTokens ?? 0;
      content = response.content;
    } catch (error) {
      addUsageOfFailedCall(
        usage,
        error,
        {
          estimatedPromptTokens: promptTokensPerAttempt,
          maxOutputTokens,
          model: route.modelKey,
        },
        signal,
      );
      providerFault = !signal.aborted && errorIsProviderFailure(error);
      throw new QuickWriteFailedError(stopped() ?? 'provider_failed');
    }
    const interrupted = stopped();
    if (interrupted) throw new QuickWriteFailedError(interrupted);
    if (stopReason === 'refusal') throw new QuickWriteFailedError('provider_refused');
    if (stopReason === 'max_tokens') throw new QuickWriteFailedError('reply_cut_off');
    return parseQuickWriteReply(content, request);
  };

  let attempts = 0;
  let reply: QuickWriteReply | null = null;
  try {
    await lease.providerStarted();
    while (!reply && attempts < MAX_ATTEMPTS) {
      attempts += 1;
      reply = await attempt(attempts > 1);
    }
    if (!reply) throw new QuickWriteFailedError('reply_unusable');
  } catch (error) {
    const reason = error instanceof QuickWriteFailedError ? error.reason : 'provider_failed';
    const billed = {
      provider: route.provider,
      model: route.modelKey,
      routeId: route.routeId,
      usage,
      reason,
      neverCharged: providerFault,
    };
    await lease
      .failed({ ...record, reason }, usage.totalTokens > 0 ? billed : undefined)
      .catch((releaseError: unknown) => {
        logger.error(
          { releaseError, userId: account.userId },
          '[quick-write] reservation release failed',
        );
      });
    logger.warn(
      {
        event: 'quick_write_failed',
        userId: account.userId,
        task: request.task,
        reason,
        attempts,
        provider: route.dispatchProvider,
        model: route.modelKey,
        elapsedMs: Date.now() - startedAt,
      },
      '[quick-write] no text returned',
    );
    throw error;
  }

  await lease.completed({
    provider: route.provider,
    model: route.modelKey,
    routeId: route.routeId,
    usage,
    record: { ...usage, ...record },
  });
  logger.info(
    {
      event: 'quick_write_completed',
      userId: account.userId,
      task: request.task,
      outcome: reply.kind,
      use: reply.kind === 'text' ? reply.use : null,
      attempts,
      provider: route.dispatchProvider,
      model: route.modelKey,
      promptStamp: system.stamp,
      elapsedMs: Date.now() - startedAt,
    },
    '[quick-write] text returned',
  );
  return reply.kind === 'needs-window'
    ? { outcome: 'needs-window' }
    : { outcome: 'text', use: reply.use, text: reply.text, model: route.modelKey };
}

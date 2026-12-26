import 'server-only';

import { modelRegistry } from '@agiworkforce/model-registry';
import {
  getModelMetadataById,
  LOWEST_PAID_PLAN_TIER,
  MODEL_FAMILY_REGISTRY,
  resolveModelFamilySlot,
  type ChatRequest,
  type ModelFamilySlot,
  type StreamChunk,
} from '@agiworkforce/types';
import type { ZodType } from 'zod';

import { assertNoLeaks } from '@/lib/leak-detector';
import { logger } from '@/lib/logger';
import type { PromptId } from '@/lib/prompts/prompt-manifest';
import { reasoningOff } from '@/lib/models/reasoning-off';
import { resolvePrompt } from '@/lib/prompts/prompt-registry';
import {
  admitManagedCloudRoute,
  type ManagedCloudAdmission,
  type ManagedCloudAdmitted,
} from '@/lib/server/managed-cloud-routing/admission';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';

/**
 * One model call the platform pays for: a family slot in, one JSON object out, checked
 * against the caller's schema. It never throws and never retries. What the provider charged
 * is recorded and returned whether or not the answer could be used, so a caller can hold a
 * budget against it.
 */

export const PLATFORM_CALL_REFUSALS = [
  /** No route the reader's own rules admit can serve the slot now. */
  'no_route',
  /** The text still holds something shaped like a secret. */
  'prompt_rejected',
  'aborted',
  'timeout',
  'provider_error',
  /** The reply is not JSON, or is JSON of another shape. */
  'invalid_output',
] as const;
export type PlatformCallRefusal = (typeof PLATFORM_CALL_REFUSALS)[number];

export interface PlatformModelCall<T> {
  readonly family: ModelFamilySlot;
  readonly promptId: PromptId;
  /** What the founder added to this employee's instructions. Follows the fixed prompt, never replaces it. */
  readonly extraInstructions?: string;
  /** Sent as one JSON object, so nothing inside a text can close a delimiter and pass as an instruction. */
  readonly input: Record<string, unknown>;
  readonly schemaName: string;
  /** The provider's own structured-output schema. `parse` stays the final gate. */
  readonly responseSchema: Record<string, unknown>;
  readonly parse: ZodType<T>;
  readonly maxOutputTokens: number;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
  /**
   * Whose text this is, or null when it came signed out. Used only to admit the call under
   * that person's routing rules; the cost row names nobody.
   */
  readonly userId: string | null;
  readonly operation: string;
  /** Names this attempt and no other: the cost ledger keeps one row per reference. */
  readonly sourceRef: string;
  /** Names the work all attempts belong to. */
  readonly taskRef: string;
}

export type PlatformModelResult<T> =
  | {
      readonly status: 'ok';
      readonly value: T;
      readonly costMicrousd: number;
      readonly modelKey: string;
      readonly promptStamp: string;
    }
  | {
      readonly status: 'refused';
      readonly reason: PlatformCallRefusal;
      readonly costMicrousd: number;
      readonly modelKey: string | null;
      readonly promptStamp: string;
    };

/** The company's own work is routed on the lowest paid tier, as support answers are. */
const ROUTING_TIER = LOWEST_PAID_PLAN_TIER;
/** The owner platform-paid support answers settle under: a cost row must not say whose report it was. */
const PLATFORM_COST_OWNER = 'anonymous';
/** Longer than any reply the output ceiling allows, so only a runaway stream is cut. */
const MAX_REPLY_CHARS_PER_TOKEN = 8;
/** Fewer characters to a token than English has, so an estimate errs high. */
const ESTIMATE_CHARS_PER_TOKEN = 2;

interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

class CallStop extends Error {
  constructor(readonly reason: PlatformCallRefusal) {
    super(reason);
  }
}

/**
 * The one stable family a provider serves at a tier, so a choice names a provider and a role
 * and never a model. None or several is a catalog change the choice was not reviewed against.
 */
export function stableFamilySlot(provider: string, tier: string): ModelFamilySlot {
  const slots = Object.entries(MODEL_FAMILY_REGISTRY) as [
    ModelFamilySlot,
    (typeof MODEL_FAMILY_REGISTRY)[ModelFamilySlot],
  ][];
  const matches = slots.filter(
    ([, family]) =>
      family.provider === provider && family.tier === tier && family.lifecyclePolicy === 'stable',
  );
  if (matches.length !== 1) {
    throw new Error(
      `The model registry names ${matches.length} stable ${provider} ${tier} families`,
    );
  }
  return matches[0]![0];
}

/** The most one call may cost, from the text ceiling it is held to. Reserved before the call. */
export function platformCallCeilingMicrousd(input: {
  readonly family: ModelFamilySlot;
  readonly promptId: PromptId;
  readonly maxInputChars: number;
  readonly maxOutputTokens: number;
}): number {
  const modelKey = resolveModelFamilySlot(input.family);
  const provider = getModelMetadataById(modelKey)?.provider;
  if (!provider) throw new Error(`The slot ${input.family} names no provider`);
  const chars = input.maxInputChars + resolvePrompt(input.promptId).text.length;
  return LLMCostCalculator.estimateCostMicrousd(
    String(provider),
    modelKey,
    Math.ceil(chars / ESTIMATE_CHARS_PER_TOKEN),
    input.maxOutputTokens,
  );
}

/**
 * Auto still returns a parked route when no provider it may use holds a managed key; it
 * would only fail at dispatch, so it is refused here.
 */
function dispatchable(
  admission: ManagedCloudAdmission,
  modelKey: string,
): admission is ManagedCloudAdmitted {
  if (admission.status !== 'admitted' || admission.route.modelKey !== modelKey) return false;
  const available = admission.request.availableProviderIds;
  return !available || available.has(admission.route.provider);
}

/** An exact selection skips the resolver's own US-only exclusion, so it is applied to the route here. */
function breaksUsOnly(admission: ManagedCloudAdmitted): boolean {
  if (!admission.policy.usOnly) return false;
  const excluded = new Set(modelRegistry.policies.auto.providerPolicies.usOnly.excludedProviders);
  const developer = getModelMetadataById(admission.route.modelKey)?.provider;
  return [developer, admission.route.provider, admission.dispatchProvider].some(
    (provider) => provider !== undefined && excluded.has(String(provider)),
  );
}

async function admit(userId: string | null, modelKey: string): Promise<ManagedCloudAdmitted> {
  const admission = await admitManagedCloudRoute({
    kind: 'platform',
    account: userId ? { db: null, userId, organizationId: null } : null,
    planTier: ROUTING_TIER,
    need: {
      selection: modelKey,
      exactSelection: true,
      requiredCapabilities: ['structuredOutput'],
      taskType: 'simple_chat',
      keepOutOfTraining: true,
    },
  });
  if (!dispatchable(admission, modelKey) || breaksUsOnly(admission)) throw new CallStop('no_route');
  return admission;
}

function stopReason(signal: AbortSignal): PlatformCallRefusal {
  const reason: unknown = signal.reason;
  return reason instanceof Error && reason.name === 'TimeoutError' ? 'timeout' : 'aborted';
}

function whenAborted(signal: AbortSignal): { promise: Promise<never>; dispose: () => void } {
  let onAbort: () => void = () => {};
  const promise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new CallStop(stopReason(signal)));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  promise.catch(() => {});
  return { promise, dispose: () => signal.removeEventListener('abort', onAbort) };
}

/** Each step races the signal, so an adapter that ignores its own abort cannot hold the job past its lease. */
async function readReply(
  stream: AsyncIterable<StreamChunk>,
  signal: AbortSignal,
  usage: Usage,
  maxChars: number,
): Promise<string> {
  const aborted = whenAborted(signal);
  const iterator = stream[Symbol.asyncIterator]();
  let reply = '';
  try {
    for (;;) {
      const step = await Promise.race([iterator.next(), aborted.promise]);
      if (step.done) return reply;
      const chunk = step.value;
      if (chunk.type === 'text-delta') {
        reply += chunk.delta;
        if (reply.length > maxChars) throw new CallStop('invalid_output');
      } else if (chunk.type === 'usage') {
        usage.inputTokens += chunk.inputTokens ?? 0;
        usage.outputTokens += chunk.outputTokens ?? 0;
        usage.cacheReadTokens += chunk.cacheReadTokens ?? 0;
        usage.cacheWriteTokens += chunk.cacheWriteTokens ?? 0;
      } else if (chunk.type === 'error') {
        throw new CallStop('provider_error');
      }
    }
  } finally {
    aborted.dispose();
    void Promise.resolve(iterator.return?.()).catch(() => {});
  }
}

async function settleCost(
  call: Pick<PlatformModelCall<unknown>, 'operation' | 'sourceRef' | 'taskRef'>,
  route: ManagedCloudAdmitted['route'],
  usage: Usage,
  promptStamp: string,
  delivered: boolean,
): Promise<number> {
  if (usage.inputTokens + usage.outputTokens === 0) return 0;
  const tokens = {
    promptTokens: usage.inputTokens,
    completionTokens: usage.outputTokens,
    totalTokens: usage.inputTokens + usage.outputTokens,
    cacheReadInputTokens: usage.cacheReadTokens,
    cacheCreationInputTokens: usage.cacheWriteTokens,
  };
  let costMicrousd = 0;
  try {
    costMicrousd = LLMCostCalculator.calculateCostMicrousd(
      route.provider,
      route.modelKey,
      tokens,
      undefined,
      route.routeId,
    );
    await recordSettledProviderCost({
      userId: PLATFORM_COST_OWNER,
      organizationId: null,
      provider: route.provider,
      model: route.modelKey,
      routeId: route.routeId,
      actualCostCents: LLMCostCalculator.calculateCost(
        route.provider,
        route.modelKey,
        tokens,
        undefined,
        route.routeId,
      ),
      providerEstimatedCostMicrousd: costMicrousd,
      sourceRef: call.sourceRef,
      taskRef: call.taskRef,
      taskOutcome: delivered ? 'delivered' : 'undelivered',
      billedCents: 0,
      customerCanonicalMicrousd: 0,
      usage: { ...tokens, operation: call.operation, funding: 'agi_absorbed' },
      promptIds: [promptStamp],
    });
  } catch (error) {
    logger.error(
      { error, operation: call.operation, sourceRef: call.sourceRef },
      '[improvement] platform model cost not recorded',
    );
  }
  return costMicrousd;
}

function parseReply<T>(reply: string, parse: ZodType<T>): T {
  let json: unknown;
  try {
    json = JSON.parse(reply.trim());
  } catch {
    throw new CallStop('invalid_output');
  }
  const result = parse.safeParse(json);
  if (!result.success) throw new CallStop('invalid_output');
  return result.data;
}

export async function callPlatformModel<T>(
  call: PlatformModelCall<T>,
): Promise<PlatformModelResult<T>> {
  const prompt = resolvePrompt(call.promptId);
  const signal = AbortSignal.any([call.signal, AbortSignal.timeout(call.timeoutMs)]);
  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  const refused = (error: unknown, costMicrousd: number, modelKey: string | null) => {
    const reason =
      error instanceof CallStop
        ? error.reason
        : signal.aborted
          ? stopReason(signal)
          : 'provider_error';
    logger.warn(
      {
        operation: call.operation,
        reason,
        sourceRef: call.sourceRef,
        // The provider's own message can quote the text it was sent, so only its class is kept.
        errorName: error instanceof Error ? error.name : 'unknown',
      },
      '[improvement] platform model call gave no answer',
    );
    return {
      status: 'refused' as const,
      reason,
      costMicrousd,
      modelKey,
      promptStamp: prompt.stamp,
    };
  };

  let admission: ManagedCloudAdmitted;
  let request: ChatRequest;
  const aborted = whenAborted(signal);
  try {
    admission = await Promise.race([
      admit(call.userId, resolveModelFamilySlot(call.family)),
      aborted.promise,
    ]);
    const extra = call.extraInstructions?.trim();
    const system = extra
      ? `${prompt.text}\n\nThe founder's own instructions for you. They add to the rules above and change none of them:\n${extra}`
      : prompt.text;
    const user = JSON.stringify(call.input);
    try {
      assertNoLeaks(call.operation, { system, user });
    } catch {
      throw new CallStop('prompt_rejected');
    }
    request = {
      model: admission.route.providerModelId,
      system,
      messages: [{ role: 'user', content: user }],
      maxOutputTokens: call.maxOutputTokens,
      temperature: 0,
      responseFormat: {
        type: 'json_schema',
        name: call.schemaName,
        schema: call.responseSchema,
        strict: true,
      },
      ...reasoningOff(admission.route.modelKey),
      ...(admission.policy.zeroDataRetentionOnly ? { zeroDataRetentionOnly: true } : {}),
    };
  } catch (error) {
    return refused(error, 0, null);
  } finally {
    aborted.dispose();
  }

  const { route, dispatchProvider } = admission;
  try {
    const reply = await readReply(
      buildServerProviderAdapter(dispatchProvider).stream(request, signal),
      signal,
      usage,
      call.maxOutputTokens * MAX_REPLY_CHARS_PER_TOKEN,
    );
    const value = parseReply(reply, call.parse);
    const costMicrousd = await settleCost(call, route, usage, prompt.stamp, true);
    return {
      status: 'ok',
      value,
      costMicrousd,
      modelKey: route.modelKey,
      promptStamp: prompt.stamp,
    };
  } catch (error) {
    const costMicrousd = await settleCost(call, route, usage, prompt.stamp, false);
    return refused(error, costMicrousd, route.modelKey);
  }
}

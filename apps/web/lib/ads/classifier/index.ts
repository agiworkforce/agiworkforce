import 'server-only';

import { randomUUID } from 'node:crypto';
import {
  AD_LANGUAGES,
  AD_NO_TOPIC,
  AD_SENSITIVE_CATEGORIES,
  AD_TOPICS,
  AD_UNSURE,
  AdClassifierOutputSchema,
  type AdClassifierOutput,
} from '@agiworkforce/cloud-contracts';
import { modelRegistry } from '@agiworkforce/model-registry';
import {
  BILLING_PLAN_PRICING,
  getModelEffortOptions,
  getModelMetadataById,
  getRoutingSlotModel,
  resolveReasoningSettings,
  type ChatRequest,
  type RoutingSlot,
  type StreamChunk,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { resolvePrompt } from '@/lib/prompts/prompt-registry';
import {
  admitManagedCloudRoute,
  managedCloudRoutingRequest,
  type ManagedCloudAdmission,
  type ManagedCloudAdmitted,
  type ManagedCloudCall,
  type ManagedCloudPolicySnapshot,
} from '@/lib/server/managed-cloud-routing/admission';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';

/**
 * The ads topic and sensitivity check (docs/specs/ads-pilot/README.md, section 8): one small
 * model call outside any chat turn. It reads only the two texts it is handed, never the chat
 * request, stream or tool loop, and it never throws: every failure is `null`, which the caller
 * reads as "no ad".
 */

export type AdClassifierInput = {
  /**
   * Whose turn this is, used only in memory to admit the call under that person's own routing
   * rules (US-only, zero retention, training opt-out). It is never sent to the provider, placed in
   * the prompt, logged or written: the cost row the call settles carries no person.
   */
  userId: string;
  /**
   * The provider that already served the answer these texts come from. The call is made only when
   * the route the classifier is admitted on is that provider, so no text reaches a provider that
   * has not already processed it.
   */
  servedProvider: string;
  userText: string;
  answerText: string;
  providerLimits: { zeroDataRetentionOnly: boolean; noTrainingOnly: boolean };
};

export type AdClassifier = (
  input: AdClassifierInput,
  signal: AbortSignal,
) => Promise<AdClassifierOutput | null>;

export const ADS_CLASSIFIER_PROMPT_ID = 'ads.classifier';

/**
 * The registry's routing slot for the Anthropic fast family slot, so the model is whatever
 * generation that family slot holds and no model is named here. It is one of the Free tier's
 * allowed slots, and the one the committed evaluation measured (`tools/evals/ads-classifier`).
 */
export const ADS_CLASSIFIER_ROUTING_SLOT: RoutingSlot = 'fast_anthropic';

/**
 * One slot per provider that may read a turn: an answer is checked by the provider that served it,
 * so its text reaches no new recipient. The second is the slot Free's Auto answers on; the switch-on
 * checklist (docs/specs/ads-pilot/build-plan.md) holds it to an evaluation run of its own.
 */
export const ADS_CLASSIFIER_ROUTING_SLOTS: readonly RoutingSlot[] = [
  ADS_CLASSIFIER_ROUTING_SLOT,
  'free_workhorse',
];

function slotProvider(slot: RoutingSlot): string | null {
  const provider = getModelMetadataById(getRoutingSlotModel(slot))?.provider;
  return provider === undefined ? null : String(provider);
}

/**
 * The providers whose answers the topic check can read, from the registry. The decision's
 * eligibility requires the provider that served an answer to be one of them before any text is
 * read; the admission below repeats the comparison on the route it actually dispatches to.
 */
export function adsClassifierProviders(): ReadonlySet<string> {
  return new Set(
    ADS_CLASSIFIER_ROUTING_SLOTS.map(slotProvider).filter((provider) => provider !== null),
  );
}

/**
 * The hard ceiling on each text, whatever budget the caller was configured with: the caller
 * cuts to its own budget first and bounds that budget by this value.
 */
export const ADS_CLASSIFIER_HARD_INPUT_CHARS = 8_000;

const MAX_OUTPUT_TOKENS = 150;
/** A reply longer than this is not the four-key object the prompt asks for. */
const MAX_REPLY_CHARS = 2_048;

/**
 * The check is a platform cost on the cheapest plan's routing: ads are only ever shown to the
 * Free and Basic tiers, and the classifier never spends the person's own model access.
 */
const ROUTING_TIER = BILLING_PLAN_PRICING.free.id;

const COST_OPERATION = 'ads_classifier';

/**
 * The cost row's owner. The row is a platform cost, never a person's: a financial record is kept
 * past the 30 days the ads data lives, so it must not say whose turn caused it. This is the same
 * owner the support assistant's platform-borne answers settle under.
 */
const PLATFORM_COST_OWNER = 'anonymous';

export const AD_CLASSIFIER_OUTCOMES = [
  'classified',
  'no_route',
  'aborted',
  'timeout',
  'provider_error',
  'unparsable',
  'invalid_output',
] as const;
export type AdClassifierOutcome = (typeof AD_CLASSIFIER_OUTCOMES)[number];

/** The provider's structured-output schema; `AdClassifierOutputSchema` stays the final gate. */
export const ADS_CLASSIFIER_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['sensitive', 'categories', 'topic', 'language'],
  properties: {
    sensitive: { type: 'string', enum: ['yes', 'no', AD_UNSURE] },
    categories: { type: 'array', items: { type: 'string', enum: [...AD_SENSITIVE_CATEGORIES] } },
    topic: { type: 'string', enum: [...AD_TOPICS, AD_NO_TOPIC, AD_UNSURE] },
    language: { type: 'string', enum: [...AD_LANGUAGES, AD_UNSURE] },
  },
};

interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

class ClassifierStop extends Error {
  constructor(readonly outcome: AdClassifierOutcome) {
    super(outcome);
  }
}

/** Cuts at a code-point boundary, so a ceiling never leaves half a surrogate pair. */
export function capClassifierField(text: string): string {
  if (text.length <= ADS_CLASSIFIER_HARD_INPUT_CHARS) return text;
  const cut = text.slice(0, ADS_CLASSIFIER_HARD_INPUT_CHARS);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * One JSON object, so nothing inside either text can close a delimiter and pass as an
 * instruction.
 */
export function classifierTurnMessage(input: Pick<AdClassifierInput, 'userText' | 'answerText'>) {
  return JSON.stringify({
    user_message: capClassifierField(input.userText),
    assistant_answer: capClassifierField(input.answerText),
  });
}

export function parseClassifierReply(
  reply: string,
): { output: AdClassifierOutput } | { outcome: 'unparsable' | 'invalid_output' } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.trim());
  } catch {
    return { outcome: 'unparsable' };
  }
  const result = AdClassifierOutputSchema.safeParse(parsed);
  return result.success ? { output: result.data } : { outcome: 'invalid_output' };
}

/**
 * The person's own rules, read through the same policy source their chat turn is admitted
 * under, tightened by the limits the turn itself recorded. Null when a rule cannot be read.
 */
async function personalPolicy(
  call: ManagedCloudCall,
  limits: AdClassifierInput['providerLimits'],
): Promise<ManagedCloudPolicySnapshot | null> {
  const read = await managedCloudRoutingRequest(call);
  if (read.status !== 'ready') return null;
  return {
    ...read.policy,
    noTrainingOnly: read.policy.noTrainingOnly || limits.noTrainingOnly,
    zeroDataRetentionOnly: read.policy.zeroDataRetentionOnly || limits.zeroDataRetentionOnly,
  };
}

/**
 * The resolver honours a saved US-only preference only on the plans that offer it, and an
 * exact selection skips the provider exclusion. The classifier sends the person's own text, so
 * the preference binds it on every plan, as it binds a utility call: neither the model's
 * developer nor the transport that serves it may be an excluded provider.
 */
function breaksUsOnly(admission: ManagedCloudAdmitted): boolean {
  if (!admission.policy.usOnly) return false;
  const excluded = new Set(modelRegistry.policies.auto.providerPolicies.usOnly.excludedProviders);
  const developer = getModelMetadataById(admission.route.modelKey)?.provider;
  return [developer, admission.route.provider, admission.dispatchProvider].some(
    (provider) => provider !== undefined && excluded.has(String(provider)),
  );
}

async function admitClassifier(
  input: AdClassifierInput,
  slot: RoutingSlot,
  modelKey: string,
): Promise<ManagedCloudAdmitted | null> {
  const call: ManagedCloudCall = {
    kind: 'platform',
    account: { db: null, userId: input.userId, organizationId: null },
    planTier: ROUTING_TIER,
    need: {
      selection: modelKey,
      exactSelection: true,
      preferSlots: [slot],
      requiredCapabilities: ['structuredOutput'],
      taskType: 'simple_chat',
    },
  };
  const policy = await personalPolicy(call, input.providerLimits);
  if (!policy) return null;
  const admission = await admitManagedCloudRoute({
    ...call,
    need: { ...call.need, turnPolicy: policy },
  });
  return dispatchable(admission, modelKey) &&
    !breaksUsOnly(admission) &&
    servedByTheSameProvider(admission, input.servedProvider)
    ? admission
    : null;
}

/**
 * The text goes to the route's provider and to the transport that serves it. Both must be the
 * provider that already served the answer: a gateway or a second developer would be a processor the
 * person's own turn never used.
 */
function servedByTheSameProvider(admission: ManagedCloudAdmitted, servedProvider: string): boolean {
  return (
    servedProvider !== '' &&
    String(admission.route.provider) === servedProvider &&
    admission.dispatchProvider === servedProvider
  );
}

/**
 * Auto still returns a parked route when no provider it may use holds a managed key; the
 * admission refuses that only for utility calls. A parked route would only fail at dispatch,
 * so the classifier refuses it here and makes no call.
 */
function dispatchable(
  admission: ManagedCloudAdmission,
  modelKey: string,
): admission is ManagedCloudAdmitted {
  if (admission.status !== 'admitted' || admission.route.modelKey !== modelKey) return false;
  const available = admission.request.availableProviderIds;
  return !available || available.has(admission.route.provider);
}

/**
 * A label is four short keys: thinking would only spend the output budget before the JSON.
 * The registry's own reasoning resolver turns "off" into what the slot model accepts, so a
 * new generation in the slot is handled by its own metadata.
 */
export function reasoningOff(modelKey: string): Pick<ChatRequest, 'thinking' | 'effort'> {
  // A model that offers "none" as an effort takes it alone: beside a disabled thinking block the
  // OpenAI adapter sends no effort at all, and the model then thinks at its own default.
  if (getModelEffortOptions(modelKey).includes('none')) return { effort: 'none' };
  const reasoning = getModelMetadataById(modelKey)?.reasoning;
  if (!reasoning) return {};
  const policy = resolveReasoningSettings({
    reasoning,
    requestedThinking: false,
    requestedEffort: 'none',
  });
  return {
    ...(policy.thinkingEnabled === false ? { thinking: { type: 'disabled' as const } } : {}),
    ...(policy.effort ? { effort: policy.effort } : {}),
  };
}

function abortOutcome(signal: AbortSignal): AdClassifierOutcome {
  const reason: unknown = signal.reason;
  return reason instanceof Error && reason.name === 'TimeoutError' ? 'timeout' : 'aborted';
}

function whenAborted(signal: AbortSignal): { promise: Promise<never>; dispose: () => void } {
  let onAbort: () => void = () => {};
  const promise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new ClassifierStop(abortOutcome(signal)));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  promise.catch(() => {});
  return { promise, dispose: () => signal.removeEventListener('abort', onAbort) };
}

/**
 * Reads the reply. Each step races the caller's signal, so an adapter that ignores its own
 * abort cannot hold the caller past its deadline.
 */
async function readReply(
  stream: AsyncIterable<StreamChunk>,
  signal: AbortSignal,
  usage: Usage,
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
        if (reply.length > MAX_REPLY_CHARS) throw new ClassifierStop('unparsable');
      } else if (chunk.type === 'usage') {
        usage.inputTokens += chunk.inputTokens ?? 0;
        usage.outputTokens += chunk.outputTokens ?? 0;
        usage.cacheReadTokens += chunk.cacheReadTokens ?? 0;
        usage.cacheWriteTokens += chunk.cacheWriteTokens ?? 0;
      } else if (chunk.type === 'error') {
        throw new ClassifierStop('provider_error');
      }
    }
  } finally {
    aborted.dispose();
    void Promise.resolve(iterator.return?.()).catch(() => {});
  }
}

async function settleCost(
  route: { provider: string; modelKey: string; routeId: string },
  usage: Usage,
  promptStamp: string,
  delivered: boolean,
): Promise<void> {
  if (usage.inputTokens + usage.outputTokens === 0) return;
  try {
    const tokens = {
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      totalTokens: usage.inputTokens + usage.outputTokens,
      cacheReadInputTokens: usage.cacheReadTokens,
      cacheCreationInputTokens: usage.cacheWriteTokens,
    };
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
      providerEstimatedCostMicrousd: LLMCostCalculator.calculateCostMicrousd(
        route.provider,
        route.modelKey,
        tokens,
        undefined,
        route.routeId,
      ),
      sourceRef: `${COST_OPERATION}:${randomUUID()}`,
      taskOutcome: delivered ? 'delivered' : 'undelivered',
      billedCents: 0,
      customerCanonicalMicrousd: 0,
      usage: { ...tokens, operation: COST_OPERATION, funding: 'agi_absorbed' },
      promptIds: [promptStamp],
    });
  } catch {
    logger.error({ event: 'ads_classifier_cost_unrecorded' }, '[ads] classifier cost not recorded');
  }
}

function report(
  outcome: AdClassifierOutcome,
  startedAt: number,
  usage: Usage | null,
): AdClassifierOutcome {
  const fields = {
    event: 'ads_classifier',
    outcome,
    latencyMs: Math.round(performance.now() - startedAt),
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
  };
  if (outcome === 'classified') logger.info(fields, '[ads] classifier answered');
  else logger.warn(fields, '[ads] classifier gave no label');
  return outcome;
}

async function classify(
  input: AdClassifierInput,
  signal: AbortSignal,
): Promise<AdClassifierOutput | null> {
  const startedAt = performance.now();
  if (signal.aborted) {
    report(abortOutcome(signal), startedAt, null);
    return null;
  }

  const slot = ADS_CLASSIFIER_ROUTING_SLOTS.find(
    (candidate) => slotProvider(candidate) === input.servedProvider,
  );
  if (!slot) {
    report('no_route', startedAt, null);
    return null;
  }
  const modelKey = getRoutingSlotModel(slot);
  const aborted = whenAborted(signal);
  let admission: ManagedCloudAdmitted | null;
  try {
    admission = await Promise.race([admitClassifier(input, slot, modelKey), aborted.promise]);
  } catch (error) {
    report(error instanceof ClassifierStop ? error.outcome : 'no_route', startedAt, null);
    return null;
  } finally {
    aborted.dispose();
  }
  if (!admission) {
    report('no_route', startedAt, null);
    return null;
  }

  const { route, dispatchProvider } = admission;
  const prompt = resolvePrompt(ADS_CLASSIFIER_PROMPT_ID);
  const request: ChatRequest = {
    model: route.providerModelId,
    system: prompt.text,
    messages: [{ role: 'user', content: classifierTurnMessage(input) }],
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    temperature: 0,
    responseFormat: {
      type: 'json_schema',
      name: 'ad_classification',
      schema: ADS_CLASSIFIER_RESPONSE_SCHEMA,
      strict: true,
    },
    ...reasoningOff(route.modelKey),
    ...(admission.policy.zeroDataRetentionOnly ? { zeroDataRetentionOnly: true } : {}),
  };

  const usage: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  const controller = new AbortController();
  const forward = () => controller.abort(signal.reason);
  signal.addEventListener('abort', forward, { once: true });
  let reply: string;
  try {
    const adapter = buildServerProviderAdapter(dispatchProvider);
    reply = await readReply(adapter.stream(request, controller.signal), signal, usage);
  } catch (error) {
    controller.abort();
    const outcome = error instanceof ClassifierStop ? error.outcome : 'provider_error';
    // An aborted caller has stopped waiting: the cost row is written without holding it.
    if (signal.aborted) void settleCost(route, usage, prompt.stamp, false);
    else await settleCost(route, usage, prompt.stamp, false);
    report(signal.aborted ? abortOutcome(signal) : outcome, startedAt, usage);
    return null;
  } finally {
    signal.removeEventListener('abort', forward);
  }

  const parsed = parseClassifierReply(reply);
  const output = 'output' in parsed ? parsed.output : null;
  if (signal.aborted) {
    void settleCost(route, usage, prompt.stamp, false);
    report(abortOutcome(signal), startedAt, usage);
    return null;
  }
  await settleCost(route, usage, prompt.stamp, output !== null);
  report('output' in parsed ? 'classified' : parsed.outcome, startedAt, usage);
  return output;
}

export const modelAdClassifier: AdClassifier = async (input, signal) => {
  try {
    return await classify(input, signal);
  } catch {
    try {
      logger.error(
        { event: 'ads_classifier', outcome: 'provider_error' },
        '[ads] classifier failed',
      );
    } catch {
      // A logger that throws must not turn "no ad" into an error.
    }
    return null;
  }
};

import {
  getModelMetadataById,
  getModelReasoning,
  getProviderOffering,
  clampEffortToEntitlement,
  splitEffortsByEntitlement,
  type ModelReasoning,
} from './model-catalog';
import { EFFORT_LABEL, isEffort, type Effort } from './design-system/effort';
import type { RoutingTaskType } from './runtime';

const EFFORT_ORDER: readonly Effort[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

/**
 * The level to send for a requested one: the requested level when the model lists it, otherwise the
 * next one down, otherwise the model's lowest. Undefined when the model takes no level, because a
 * vendor refuses a request that carries one it does not list.
 */
export function effortModelAccepts(
  modelId: string | null | undefined,
  requested: Effort | undefined,
): Effort | undefined {
  if (!requested) return undefined;
  const reasoning = getModelReasoning(modelId);
  if (!reasoning.request?.effortPath && !reasoning.request?.responsesEffortPath) return undefined;
  const supported = EFFORT_ORDER.filter((level) => reasoning.supportedEfforts?.includes(level));
  const ceiling = EFFORT_ORDER.indexOf(requested);
  const within = supported.filter((level) => EFFORT_ORDER.indexOf(level) <= ceiling);
  return within[within.length - 1] ?? supported[0];
}

export function isAlwaysOnReasoningModel(reasoning: ModelReasoning): boolean {
  return (
    reasoning.capable &&
    (reasoning.control === 'always_on' || reasoning.canDisableThinking === false)
  );
}

export function showsThinkingSwitch(reasoning: ModelReasoning): boolean {
  if (!reasoning.capable || reasoning.control === 'none' || isAlwaysOnReasoningModel(reasoning)) {
    return false;
  }
  return !(reasoning.control === 'effort_levels' && reasoning.supportedEfforts?.includes('none'));
}

/**
 * The effort stops one model offers, as every surface's effort control shows
 * them. `levels` can be picked; `gated` are stops the model takes above the
 * plan's ceiling, drawn locked after `levels`. Only a model whose request
 * carries an effort value has stops, so a control never offers a value the
 * request would drop.
 */
export interface EffortLadder {
  levels: readonly Effort[];
  gated: readonly Effort[];
  defaultEffort: Effort | undefined;
}

export const EMPTY_EFFORT_LADDER: EffortLadder = Object.freeze({
  levels: Object.freeze([]) as readonly Effort[],
  gated: Object.freeze([]) as readonly Effort[],
  defaultEffort: undefined,
});

/**
 * `planTier: null` means the plan is not known yet (or the surface does not
 * gate), so every stop is offered and the server's clamp still applies.
 */
export function effortLadderFor(
  reasoning: ModelReasoning,
  planTier: string | null | undefined,
): EffortLadder {
  const sendsEffort = Boolean(
    reasoning.request?.effortPath || reasoning.request?.responsesEffortPath,
  );
  if (!reasoning.capable || reasoning.control === 'none' || !sendsEffort) {
    return EMPTY_EFFORT_LADDER;
  }
  const supported = EFFORT_ORDER.filter((effort) =>
    (reasoning.supportedEfforts ?? []).some((value) => value === effort),
  );
  if (supported.length === 0) return EMPTY_EFFORT_LADDER;
  const split =
    planTier === null
      ? { allowed: supported, gated: [] as Effort[] }
      : splitEffortsByEntitlement({ ...reasoning, supportedEfforts: supported }, planTier);
  const levels = split.allowed;
  const defaultEffort =
    [reasoning.chatDefaultEffort, reasoning.defaultEffort].find(
      (effort): effort is Effort => isEffort(effort) && levels.includes(effort),
    ) ??
    levels.find((effort) => effort !== 'none') ??
    levels[0];
  return { levels, gated: split.gated, defaultEffort };
}

export function getEffortLadder(
  modelId: string | null | undefined,
  planTier: string | null | undefined,
): EffortLadder {
  return effortLadderFor(getModelReasoning(modelId), planTier);
}

/**
 * The ladder of a choice that any of several models may answer, such as Auto: a stop is offered
 * when the plan sends it to at least one of them, and locked when it keeps it from all of them.
 */
export function getEffortLadderAcross(
  modelIds: readonly string[],
  planTier: string | null | undefined,
): EffortLadder {
  const ladders = modelIds
    .map((modelId) => getEffortLadder(modelId, planTier))
    .filter((ladder) => ladder.levels.length > 0);
  const levels = EFFORT_ORDER.filter((effort) =>
    ladders.some((ladder) => ladder.levels.includes(effort)),
  );
  const gated = EFFORT_ORDER.filter(
    (effort) => !levels.includes(effort) && ladders.some((ladder) => ladder.gated.includes(effort)),
  );
  const starts = new Set(ladders.map((ladder) => ladder.defaultEffort));
  return { levels, gated, defaultEffort: starts.size === 1 ? [...starts][0] : undefined };
}

/**
 * The levels those models run at for one picked stop, lowest first. With nothing picked no effort
 * is sent, so each runs at the default of its provider.
 */
export function getEffortsSentAcross(
  modelIds: readonly string[],
  requested: Effort | undefined,
  planTier: string | null | undefined,
): readonly Effort[] {
  const sent = new Set(
    modelIds
      .filter((modelId) => getEffortLadder(modelId, planTier).levels.length > 0)
      .map((modelId) =>
        requested
          ? clampEffortToEntitlement(modelId, requested, planTier)
          : getModelReasoning(modelId).defaultEffort,
      ),
  );
  return EFFORT_ORDER.filter((effort) => sent.has(effort));
}

/** The picked stop when the ladder offers it, otherwise the ladder's default. */
export function resolveEffortOnLadder(
  ladder: EffortLadder,
  requested: unknown,
): Effort | undefined {
  return isEffort(requested) && ladder.levels.includes(requested)
    ? requested
    : ladder.defaultEffort;
}

/** "Balanced, 2 of 5": the stop's name and place, locked stops counted. */
export function describeEffortStop(ladder: EffortLadder, effort: Effort | undefined): string {
  if (!effort) return '';
  const stops = [...ladder.levels, ...ladder.gated];
  const index = stops.indexOf(effort);
  return index < 0
    ? EFFORT_LABEL[effort]
    : `${EFFORT_LABEL[effort]}, ${index + 1} of ${stops.length}`;
}

export function thinkingOnByDefault(modelId: string | null | undefined): boolean {
  return getModelReasoning(modelId).chatThinkingDefault === 'on';
}

/**
 * The thinking switch's position for a model: what the person picked, otherwise the model's own
 * start. A picked `none` effort is a picked Off.
 */
export function resolveRequestedThinking(
  modelId: string | null | undefined,
  picked: boolean | null | undefined,
  pickedEffort?: string | null,
): boolean {
  return requestedThinkingFor(getModelReasoning(modelId), picked, pickedEffort);
}

export function requestedThinkingFor(
  reasoning: ModelReasoning,
  picked: boolean | null | undefined,
  pickedEffort?: string | null,
): boolean {
  if (typeof picked === 'boolean') return picked;
  return pickedEffort !== 'none' && reasoning.chatThinkingDefault === 'on';
}

export interface ThinkingRequestFields {
  thinking_mode?: boolean;
  thinking?: { type: 'disabled' };
}

/**
 * The request fields for the switch. On a model that starts on, `thinking_mode: false` alone means
 * nobody touched it, which is what released apps have always sent, so a picked Off also carries the
 * explicit `thinking: disabled`, the only form the server obeys there.
 */
export function thinkingRequestFields(params: {
  modelId: string | null | undefined;
  picked: boolean | null | undefined;
  thinkingEnabled: boolean | undefined;
}): ThinkingRequestFields {
  if (!thinkingOnByDefault(params.modelId)) {
    return params.thinkingEnabled === undefined ? {} : { thinking_mode: params.thinkingEnabled };
  }
  if (params.thinkingEnabled === false) {
    return { thinking_mode: false, thinking: { type: 'disabled' } };
  }
  return { thinking_mode: params.picked === true };
}

export interface ThinkingSendPolicy {
  thinkingEnabled: boolean | undefined;
  effort: Effort | undefined;
  alwaysOn: boolean;
  showsSwitch: boolean;
  effortClamped: boolean;
  offUnsupported: boolean;
}

export function resolveReasoningSettings(params: {
  reasoning: ModelReasoning;
  requestedThinking: boolean | undefined;
  requestedEffort?: string | undefined;
}): ThinkingSendPolicy {
  const { reasoning, requestedThinking, requestedEffort } = params;
  const alwaysOn = isAlwaysOnReasoningModel(reasoning);
  const capable = reasoning.capable && reasoning.control !== 'none';
  const supportsEffort = Boolean(
    reasoning.request?.effortPath || reasoning.request?.responsesEffortPath,
  );
  const options = supportsEffort ? (reasoning.supportedEfforts ?? []) : [];
  const supportedRequest = options.find((effort) => effort === requestedEffort);
  const defaultEffort =
    options.find((effort) => effort === reasoning.chatDefaultEffort) ??
    options.find((effort) => effort === reasoning.defaultEffort) ??
    options[0];
  const lowestEffort = EFFORT_ORDER.find((effort) => options.includes(effort));
  const offRequested = requestedThinking === false || requestedEffort === 'none';
  let thinkingEnabled = capable ? (alwaysOn ? true : requestedThinking) : undefined;
  let effort = capable ? (supportedRequest ?? defaultEffort) : undefined;

  if (capable && offRequested) {
    if (alwaysOn) {
      effort = defaultEffort ?? lowestEffort;
    } else if (options.includes('none')) {
      thinkingEnabled = false;
      effort = 'none';
    } else if (reasoning.control !== 'effort_levels') {
      effort = undefined;
    } else if (
      effort &&
      reasoning.maxEffortWhenThinkingDisabled &&
      EFFORT_ORDER.indexOf(effort) > EFFORT_ORDER.indexOf(reasoning.maxEffortWhenThinkingDisabled)
    ) {
      effort = reasoning.maxEffortWhenThinkingDisabled;
    }
  } else if (thinkingEnabled === undefined && reasoning.control !== 'effort_levels') {
    effort = undefined;
  }

  return {
    thinkingEnabled,
    effort,
    alwaysOn,
    showsSwitch: showsThinkingSwitch(reasoning),
    effortClamped: supportedRequest !== undefined && effort !== supportedRequest,
    offUnsupported: capable && alwaysOn && offRequested,
  };
}

export function resolveThinkingSendPolicy(params: {
  modelId: string | null | undefined;
  requestedThinking: boolean | undefined;
  requestedEffort?: string | undefined;
}): ThinkingSendPolicy {
  const metadata = getModelMetadataById(params.modelId);
  if (!metadata) {
    return {
      thinkingEnabled: params.requestedThinking,
      effort: params.requestedEffort as Effort | undefined,
      alwaysOn: false,
      showsSwitch: false,
      effortClamped: false,
      offUnsupported: false,
    };
  }
  return resolveReasoningSettings({
    reasoning:
      metadata.capabilities.thinking === false
        ? { capable: false, control: 'none' }
        : getModelReasoning(params.modelId),
    requestedThinking: params.requestedThinking,
    requestedEffort: params.requestedEffort,
  });
}

export function sendPolicyReasons(policy: ThinkingSendPolicy): boolean {
  if (policy.alwaysOn) return true;
  if (policy.effort === 'none') return false;
  if (policy.thinkingEnabled !== undefined) return policy.thinkingEnabled;
  return !policy.showsSwitch && policy.effort !== undefined;
}

/**
 * Whether the request for this turn asks the model to reason. A free-quota
 * offering key is not a catalog model: its route ignores the thinking switch
 * and turns reasoning on only for an offering that requires it, so the
 * offering decides, not the switch.
 */
export function turnRequestsReasoning(params: {
  modelId: string | null | undefined;
  requestedThinking: boolean | undefined;
  requestedEffort?: string | undefined;
}): boolean {
  const offering =
    params.modelId && !getModelMetadataById(params.modelId)
      ? getProviderOffering(params.modelId)
      : null;
  if (offering?.quotaProbeProtocol) return offering.quotaThinkingRequired === true;
  return sendPolicyReasons(resolveThinkingSendPolicy(params));
}

export interface TurnEffortRule {
  taskTypes: readonly RoutingTaskType[];
  /** The picked stops the rule applies to. */
  picked: readonly Effort[];
  /** The most the rule sends. */
  sends: Effort;
  /** Applies only when the response planner reads one of these answer depths. */
  answerDepths?: ReadonlySet<string>;
  /** Applies only to a message no longer than this. */
  maxMessageChars?: number;
}

/**
 * The picked stop is a ceiling: a clearly simple or ordinary turn is sent less
 * reasoning, as ChatGPT's top stop is on the same prompts. The first matching
 * rule wins; a turn no rule matches keeps the picked stop, and so does every
 * task kind left out here (coding, reasoning, research, agentic, multimodal,
 * long context and the rest).
 *
 * Measured 2026-11-27 on one ordinary prompt: high reached the first answer
 * byte in 2.5 s and extra high in 9.9 s, where ChatGPT's top stop took 2.1 s.
 * The parity round of 2026-11-28 measured ChatGPT's Extra High at 5.8 to
 * 56.5 s, so the latency case for the cap is not settled; whether it stays is
 * for the cost and quality evals. `AGI_EFFORT_AS_CEILING=0` turns it off.
 * Either way the reply names the effort that ran (`X-AGI-Effort-Applied`), so
 * the cap is never a hidden one.
 */
export const TURN_EFFORT_RULES: readonly TurnEffortRule[] = Object.freeze([
  {
    taskTypes: ['simple_chat'],
    picked: ['high', 'xhigh', 'max'],
    sends: 'low',
    answerDepths: new Set(['one_word', 'one_sentence', 'very_short']),
  },
  {
    taskTypes: ['general', 'simple_chat'],
    picked: ['xhigh'],
    sends: 'high',
    answerDepths: new Set([
      'one_word',
      'one_sentence',
      'very_short',
      'short',
      'normal',
      'detailed',
    ]),
    maxMessageChars: 600,
  },
]);

export interface TurnEffortInput {
  /** The effort the person picked, already clamped to plan and workspace limits. */
  requested: Effort | undefined;
  modelId: string | null | undefined;
  taskType: RoutingTaskType;
  /** The answer depth the response planner reads from the message. */
  answerDepth: string;
  /** The length of the person's message. */
  messageChars: number;
  /** False keeps the picked effort on every turn. */
  enabled: boolean;
  /** Research, AGI Work and turns with attachments always keep the picked effort. */
  deepWork: boolean;
}

function turnEffortRuleFor(input: TurnEffortInput, requested: Effort): TurnEffortRule | undefined {
  return TURN_EFFORT_RULES.find(
    (rule) =>
      rule.taskTypes.includes(input.taskType) &&
      rule.picked.includes(requested) &&
      (rule.answerDepths === undefined || rule.answerDepths.has(input.answerDepth)) &&
      (rule.maxMessageChars === undefined || input.messageChars <= rule.maxMessageChars),
  );
}

/**
 * The effort to send for this turn: the picked one, or the matching rule's
 * ceiling when that is lower, never below the model's lowest supported stop
 * and never a stop the model does not take. Stops at or below the model's
 * default are sent as picked.
 */
export function resolveTurnEffort(input: TurnEffortInput): Effort | undefined {
  const { requested } = input;
  if (!input.enabled || input.deepWork || !requested) return requested;
  const rule = turnEffortRuleFor(input, requested);
  if (!rule) return requested;
  const reasoning = getModelReasoning(input.modelId);
  const defaultEffort = reasoning.defaultEffort;
  if (!defaultEffort || EFFORT_ORDER.indexOf(requested) <= EFFORT_ORDER.indexOf(defaultEffort)) {
    return requested;
  }
  const supported = (reasoning.supportedEfforts ?? [])
    .filter((effort) => effort !== 'none' && EFFORT_ORDER.indexOf(effort) >= 0)
    .sort((left, right) => EFFORT_ORDER.indexOf(left) - EFFORT_ORDER.indexOf(right));
  const ceilingRank = EFFORT_ORDER.indexOf(rule.sends);
  const withinCeiling = supported.filter((effort) => EFFORT_ORDER.indexOf(effort) <= ceilingRank);
  const chosen = withinCeiling[withinCeiling.length - 1] ?? supported[0];
  return chosen && EFFORT_ORDER.indexOf(chosen) < EFFORT_ORDER.indexOf(requested)
    ? chosen
    : requested;
}

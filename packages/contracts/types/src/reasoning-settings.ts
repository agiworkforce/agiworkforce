import { getModelMetadataById, getModelReasoning, type ModelReasoning } from './model-catalog';
import type { Effort } from './design-system/effort';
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
  const defaultEffort = options.find((effort) => effort === reasoning.defaultEffort) ?? options[0];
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

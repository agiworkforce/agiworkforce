import { MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS } from '@agiworkforce/cloud-contracts';
import { getLongReasoningEffortStep } from '@agiworkforce/types';

export const CHAT_COMPLETIONS_FUNCTION_LIMIT_MS = 300_000;

export const FUNCTION_TEARDOWN_RESERVE_MS = 60_000;

export const CHAT_TOOL_LOOP_BUDGET_MS =
  CHAT_COMPLETIONS_FUNCTION_LIMIT_MS - FUNCTION_TEARDOWN_RESERVE_MS;

export const SCHEDULED_RUN_FUNCTION_LIMIT_MS = MANAGED_CLOUD_SCHEDULE_RUN_FUNCTION_LIMIT_MS;

export const SCHEDULED_RUN_BUDGET_MS =
  SCHEDULED_RUN_FUNCTION_LIMIT_MS - FUNCTION_TEARDOWN_RESERVE_MS;

export const SCHEDULED_RUN_LEASE_SECONDS = SCHEDULED_RUN_BUDGET_MS / 1000 + 5;

export const SCHEDULED_RUN_MIN_WAVE_MS = 120_000;

export const TOOL_CALL_DEADLINE_MS = 120_000;

export const PROVIDER_STREAM_DEADLINE_MS = CHAT_TOOL_LOOP_BUDGET_MS;

export const TURN_FIRST_TOKEN_BUDGET_MS = 40_000;

export const PROVIDER_FIRST_TOKEN_DEADLINE_MS = 25_000;

export const FIRST_TOKEN_FAILOVER_RESERVE_MS =
  TURN_FIRST_TOKEN_BUDGET_MS - PROVIDER_FIRST_TOKEN_DEADLINE_MS;

/**
 * The longest a provider attempt may stay silent, after the provider has shown
 * it is alive, before its first reasoning summary or answer text: the top
 * effort of a model that always reasons. A turn's longest first-token budget,
 * this plus the failover reserve, takes at most three quarters of the stream
 * budget, so the answer keeps the rest.
 */
export const REASONING_FIRST_TOKEN_CEILING_MS =
  (CHAT_TOOL_LOOP_BUDGET_MS * 3) / 4 - FIRST_TOKEN_FAILOVER_RESERVE_MS;

const LONGEST_REASONING_FIRST_TOKEN_DEADLINE_MS = REASONING_FIRST_TOKEN_CEILING_MS;

/**
 * How much longer than `PROVIDER_FIRST_TOKEN_DEADLINE_MS` an attempt may stay
 * silent, and by the same amount how much longer the turn's first-token
 * budget runs: zero unless the model always reasons and reasons long here.
 *
 * The wait comes from the model's own effort ladder, not a table of efforts:
 * efforts above the model's default grow in equal steps from the short
 * deadline to the ceiling, and its top effort gets the ceiling. A model whose
 * ladder tops out at `high` therefore waits as long at `high` as another does
 * at `max`.
 */
export function reasoningFirstTokenExtensionMs(
  model: string | null | undefined,
  effort: string | null | undefined,
): number {
  const position = getLongReasoningEffortStep(model, effort);
  if (position === null) return 0;
  return Math.round(
    ((REASONING_FIRST_TOKEN_CEILING_MS - PROVIDER_FIRST_TOKEN_DEADLINE_MS) * position.step) /
      position.steps,
  );
}

export const CLOUD_AGENT_WORKFLOW_INVOCATION_LIMIT_MS = 800_000;

export const CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS = 210_000;

// A provider stream or tool call cannot move to a fresh invocation mid-flight, so
// one already under way may run on past the step limit until the invocation's end.
export const CLOUD_AGENT_IN_FLIGHT_WINDOW_MS =
  CLOUD_AGENT_WORKFLOW_INVOCATION_LIMIT_MS - FUNCTION_TEARDOWN_RESERVE_MS;

export const CLOUD_AGENT_CANCELLATION_POLL_MS = 1_000;

export const DURABLE_STREAM_WRITE_DEADLINE_MS = 10_000;

// A tool call is the longest legitimate gap between durable frames; the margin
// covers the durable write and journal flush that follow it.
export const DURABLE_STREAM_SILENCE_MARGIN_MS = 30_000;

export const DURABLE_STREAM_SILENCE_DEADLINE_MS =
  TOOL_CALL_DEADLINE_MS + DURABLE_STREAM_SILENCE_MARGIN_MS;

export const DURABLE_STEP_LIVENESS_INTERVAL_MS = 30_000;

export const CLOUD_AGENT_RESEARCH_INVOCATION_DEADLINE_MS =
  CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS - DURABLE_STREAM_SILENCE_MARGIN_MS;

export const CLOUD_AGENT_RESEARCH_HANDOFF_AFTER_MS = CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS / 2;

export const CLOUD_AGENT_RESEARCH_SYNTHESIS_WINDOW_MS = 30_000;

export const DURABLE_STREAM_DETACH_DEADLINE_MS = CHAT_TOOL_LOOP_BUDGET_MS;

export const WORKFLOW_WORLD_CALL_DEADLINE_MS = 10_000;

export const CLOUD_CODE_TURN_BUDGET_MS = 13 * 60_000;

export const CLOUD_CODE_COMMAND_DEADLINE_MS = 60_000;

export const CLOUD_CODE_HARNESS_COMMAND_FUNCTION_LIMIT_MS = 10 * 60_000;

export const CLOUD_CODE_HARNESS_COMMAND_DEADLINE_MS =
  CLOUD_CODE_HARNESS_COMMAND_FUNCTION_LIMIT_MS - FUNCTION_TEARDOWN_RESERVE_MS;

export function resolveCloudCodeCommandDeadlineMs(
  command: string,
  harnessCommandIds: ReadonlySet<string>,
): number {
  const firstToken = command.trim().split(/\s+/, 1)[0];
  return firstToken && harnessCommandIds.has(firstToken)
    ? CLOUD_CODE_HARNESS_COMMAND_DEADLINE_MS
    : CLOUD_CODE_COMMAND_DEADLINE_MS;
}

export const IMAGE_GENERATION_FUNCTION_LIMIT_MS = 60_000;

export const IMAGE_GENERATION_PROVIDER_DEADLINE_MS = 55_000;

export const SETTINGS_API_ROUTE_DEADLINE_MS = 15_000;

export const CONVERSATION_API_ROUTE_DEADLINE_MS = 15_000;

export const SHARE_CONVERSATION_CLIENT_DEADLINE_MS = CONVERSATION_API_ROUTE_DEADLINE_MS;

export const BILLING_API_ROUTE_DEADLINE_MS = 25_000;

export const MIN_CHILD_DEADLINE_MS = 1_000;

/**
 * Clamp a child deadline to what is left of its parent's budget.
 *
 * @param preferredMs   The child's own cap when the parent has room to spare.
 * @param parentBudgetMs Total wall-clock the parent layer may use, or
 *                       `undefined` when the parent is unbounded (then the
 *                       child's own cap is the only bound).
 * @param parentElapsedMs How much of the parent's budget is already spent.
 * @returns The effective deadline: the parent's remaining budget when that is
 *          the smaller number, EXCEPT that the result is never below
 *          `MIN_CHILD_DEADLINE_MS`. A child admitted with the parent already
 *          spent therefore overruns it by up to 1 s, the floor wins on
 *          purpose (see `MIN_CHILD_DEADLINE_MS`), and 1 s is inside the
 *          teardown reserve rather than inside the parent's budget.
 */
export function nestedDeadlineMs(
  preferredMs: number,
  parentBudgetMs: number | undefined,
  parentElapsedMs: number,
): number {
  if (parentBudgetMs === undefined) return preferredMs;
  const remaining = parentBudgetMs - Math.max(0, parentElapsedMs);
  return Math.max(MIN_CHILD_DEADLINE_MS, Math.min(preferredMs, remaining));
}

export const DEADLINE_HIERARCHY = [
  {
    parent: 'scheduled run function limit',
    parentMs: SCHEDULED_RUN_FUNCTION_LIMIT_MS,
    child: 'scheduled run budget',
    childMs: SCHEDULED_RUN_BUDGET_MS,
  },
  {
    parent: 'chat completions function limit',
    parentMs: CHAT_COMPLETIONS_FUNCTION_LIMIT_MS,
    child: 'chat tool loop budget',
    childMs: CHAT_TOOL_LOOP_BUDGET_MS,
  },
  {
    parent: 'chat tool loop budget',
    parentMs: CHAT_TOOL_LOOP_BUDGET_MS,
    child: 'workflow world call',
    childMs: WORKFLOW_WORLD_CALL_DEADLINE_MS,
  },
  {
    parent: 'chat tool loop budget',
    parentMs: CHAT_TOOL_LOOP_BUDGET_MS,
    child: 'chat tool call',
    childMs: TOOL_CALL_DEADLINE_MS,
  },
  {
    parent: 'chat tool loop budget',
    parentMs: CHAT_TOOL_LOOP_BUDGET_MS,
    child: 'turn first token budget',
    childMs: TURN_FIRST_TOKEN_BUDGET_MS,
  },
  {
    parent: 'turn first token budget',
    parentMs: TURN_FIRST_TOKEN_BUDGET_MS,
    child: 'provider first token',
    childMs: PROVIDER_FIRST_TOKEN_DEADLINE_MS,
  },
  {
    parent: 'chat tool loop budget',
    parentMs: CHAT_TOOL_LOOP_BUDGET_MS,
    child: 'longest reasoning turn first token budget',
    childMs: LONGEST_REASONING_FIRST_TOKEN_DEADLINE_MS + FIRST_TOKEN_FAILOVER_RESERVE_MS,
  },
  {
    parent: 'longest reasoning turn first token budget',
    parentMs: LONGEST_REASONING_FIRST_TOKEN_DEADLINE_MS + FIRST_TOKEN_FAILOVER_RESERVE_MS,
    child: 'longest reasoning provider first token',
    childMs: LONGEST_REASONING_FIRST_TOKEN_DEADLINE_MS,
  },
  {
    parent: 'cloud agent step invocation limit',
    parentMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
    child: 'research invocation deadline',
    childMs: CLOUD_AGENT_RESEARCH_INVOCATION_DEADLINE_MS,
  },
  {
    parent: 'research invocation deadline',
    parentMs: CLOUD_AGENT_RESEARCH_INVOCATION_DEADLINE_MS,
    child: 'research round handoff',
    childMs: CLOUD_AGENT_RESEARCH_HANDOFF_AFTER_MS,
  },
  {
    parent: 'research round handoff',
    parentMs: CLOUD_AGENT_RESEARCH_HANDOFF_AFTER_MS,
    child: 'research synthesis window',
    childMs: CLOUD_AGENT_RESEARCH_SYNTHESIS_WINDOW_MS,
  },
  {
    parent: 'cloud agent step invocation limit',
    parentMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
    child: 'durable stream silence',
    childMs: DURABLE_STREAM_SILENCE_DEADLINE_MS,
  },
  {
    parent: 'durable stream silence',
    parentMs: DURABLE_STREAM_SILENCE_DEADLINE_MS,
    child: 'chat tool call',
    childMs: TOOL_CALL_DEADLINE_MS,
  },
  {
    parent: 'durable stream silence',
    parentMs: DURABLE_STREAM_SILENCE_DEADLINE_MS,
    child: 'durable step liveness interval and its write',
    childMs: DURABLE_STEP_LIVENESS_INTERVAL_MS + DURABLE_STREAM_WRITE_DEADLINE_MS,
  },
  {
    parent: 'cloud agent workflow invocation limit',
    parentMs: CLOUD_AGENT_WORKFLOW_INVOCATION_LIMIT_MS,
    child: 'cloud agent in-flight work window',
    childMs: CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
  },
  {
    parent: 'cloud agent in-flight work window',
    parentMs: CLOUD_AGENT_IN_FLIGHT_WINDOW_MS,
    child: 'cloud agent step invocation limit',
    childMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
  },
  {
    parent: 'chat completions function limit',
    parentMs: CHAT_COMPLETIONS_FUNCTION_LIMIT_MS,
    child: 'durable stream detach',
    childMs: DURABLE_STREAM_DETACH_DEADLINE_MS,
  },
  {
    parent: 'cloud agent workflow invocation limit',
    parentMs: CLOUD_AGENT_WORKFLOW_INVOCATION_LIMIT_MS,
    child: 'cloud agent step invocation limit',
    childMs: CLOUD_AGENT_STEP_INVOCATION_LIMIT_MS,
  },
  {
    parent: 'cloud code turn budget',
    parentMs: CLOUD_CODE_TURN_BUDGET_MS,
    child: 'cloud code sandbox command',
    childMs: CLOUD_CODE_COMMAND_DEADLINE_MS,
  },
  {
    parent: 'cloud code harness command function limit',
    parentMs: CLOUD_CODE_HARNESS_COMMAND_FUNCTION_LIMIT_MS,
    child: 'cloud code harness command deadline',
    childMs: CLOUD_CODE_HARNESS_COMMAND_DEADLINE_MS,
  },
  {
    parent: 'image generation function limit',
    parentMs: IMAGE_GENERATION_FUNCTION_LIMIT_MS,
    child: 'image generation provider call',
    childMs: IMAGE_GENERATION_PROVIDER_DEADLINE_MS,
  },
] as const;

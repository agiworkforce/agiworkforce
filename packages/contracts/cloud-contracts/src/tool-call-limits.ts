export const TOOL_CALL_ID_MAX_LENGTH = 256;
export const MAX_HOSTED_TOOL_CALLS_PER_STEP = 32;
export const DEFAULT_CHAT_TOOL_MAX_STEPS = 10;
export const CHAT_TOOL_MAX_STEPS_BY_EFFORT: Readonly<Record<string, number>> = {
  high: 20,
  xhigh: 30,
  max: 40,
};
export const DEFAULT_WORK_TOOL_MAX_STEPS = 100;
export const DEFAULT_CALLER_TOOL_MAX_STEPS = 20;
export const MAX_CALLER_TOOL_STEPS = DEFAULT_WORK_TOOL_MAX_STEPS;
export const MAX_CHAT_COMPLETION_REQUEST_BYTES = 2_000_000;

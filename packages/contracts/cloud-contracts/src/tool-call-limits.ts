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
/** Model turns a browser task takes before it pauses and asks the person whether to go on. */
export const BROWSER_TASK_STEPS_BEFORE_PAUSE = DEFAULT_WORK_TOOL_MAX_STEPS;
/** Output room of a browser task's turn: the first, then the next one each time a turn is cut at it. */
export const BROWSER_TASK_TURN_OUTPUT_TOKENS: readonly [number, ...number[]] = [
  2_048, 8_192, 32_768,
];
export const MAX_CHAT_COMPLETION_REQUEST_BYTES = 2_000_000;

/**
 * The tool calls a client replays in a chat request's history, as the chat
 * completions route validates them. Every history builder shapes its replayed
 * calls to these, so a call the route would reject is never sent.
 */
export const CHAT_HISTORY_TOOL_CALL_ID_MAX_LENGTH = 128;
export const CHAT_HISTORY_TOOL_CALL_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const CHAT_HISTORY_TOOL_CALL_NAME_MAX_LENGTH = 64;
export const CHAT_HISTORY_TOOL_CALL_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
export const MAX_CHAT_HISTORY_TOOL_CALLS_PER_MESSAGE = 32;

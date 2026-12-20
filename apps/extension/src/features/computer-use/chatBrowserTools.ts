import { isFreeBillingPlanTier, normalizeBillingPlanTier } from '@agiworkforce/types';
import { CALLER_PAGE_TOOL_NAMES } from '@agiworkforce/routing';
import { parsePageTextWindowRequest, type PageTextWindowRequest } from '../content/pageTextWindow';
import type { ToolDefinition } from './browserToolDefinitions';
import {
  CONTACT_PROFILE_PARAMETERS,
  parseContactAutofillProfile,
  type ContactAutofillProfile,
} from '../content/autofill/contactProfile';
import {
  CHAT_SEARCH_HISTORY_TOOL,
  HISTORY_SEARCH_DEFINITION,
  parseHistorySearchArguments,
} from './historySearch';
import {
  FORM_FIELDS_PARAMETERS,
  parseFormFillPlan,
  type FormFillPlan,
} from '../content/formFillPlan';

export const CHAT_READ_PAGE_TOOL = CALLER_PAGE_TOOL_NAMES.readPage;
export const CHAT_BROWSER_TASK_TOOL = CALLER_PAGE_TOOL_NAMES.browserTask;
export const CHAT_AUTOFILL_TOOL = CALLER_PAGE_TOOL_NAMES.fillForm;
export const MAX_CHAT_BROWSER_TASK_GOAL_CHARS = 4_096;
export const MAX_CHAT_TOOL_RESULT_CHARS = 64_000;
export const CHAT_TOOL_FENCE_RESERVE_CHARS = 1_000;
export const MAX_CHAT_TOOL_CALLS_PER_HANDOFF = 4;
export const CHAT_TOOL_HANDOFF_TIMEOUT_MS = 15 * 60_000;

export type ChatBrowserToolTier = 'read' | 'act';

const READ_PAGE_DEFINITION: ToolDefinition = {
  type: 'function',
  function: {
    name: CHAT_READ_PAGE_TOOL,
    // Kept terse: every act turn carries it (the declaration budget in managed-chat-tool-handoff.test.ts).
    description: 'Read the open page text.',
    parameters: {
      type: 'object',
      properties: {
        start: {
          type: 'integer',
          description: 'Character offset to continue from (use nextStart).',
        },
        find: { type: 'string', description: 'Text to jump to on this page.' },
      },
      additionalProperties: false,
    },
  },
};

const BROWSER_TASK_DEFINITION: ToolDefinition = {
  type: 'function',
  function: {
    name: CHAT_BROWSER_TASK_TOOL,
    description:
      'Act in the tab: scroll, find, click, type, navigate, files, console/network. Routine fields: browser_fill_form first.',
    parameters: {
      type: 'object',
      properties: {
        goal: {
          type: 'string',
          description: 'Goal/constraints.',
        },
      },
      required: ['goal'],
      additionalProperties: false,
    },
  },
};

const FILL_FORM_PARAMETERS = {
  type: 'object' as const,
  properties: {
    profile: CONTACT_PROFILE_PARAMETERS,
    fields: FORM_FIELDS_PARAMETERS,
    replaceExisting: { type: 'boolean', description: 'Allow requested edits.' },
  },
  // Profile or fields: parseChatBrowserToolCall enforces it. A top-level oneOf
  // here made Anthropic refuse every request that carried this tool.
  additionalProperties: false as const,
};

const AUTOFILL_DEFINITION: ToolDefinition = {
  type: 'function',
  function: {
    name: CHAT_AUTOFILL_TOOL,
    description:
      'Send profile or fields. Native batch; selectionRequired uses browser_task. Trust verifiedValue; only leftovers. No protected fields or submit.',
    parameters: FILL_FORM_PARAMETERS,
  },
};

/**
 * The server refuses any caller tool definition on a Free plan, so a Free turn
 * carries none and chats with page context only. An unknown plan carries none
 * either; the composer is closed until the plan is read.
 */
export function planAllowsChatBrowserTools(planTier: string | null | undefined): boolean {
  return (
    planTier !== null &&
    planTier !== undefined &&
    !isFreeBillingPlanTier(normalizeBillingPlanTier(planTier))
  );
}

/**
 * Whether a message asks AGI to act on a page when the plan gets no browser tools: the person is told in
 * one line that browser tasks need a paid plan, the prompt is kept, and they can still chat about the
 * page. A page that is attached does not change that: a question about it is answered, an action is not
 * started. A slash command or an edit of a rewrite is not an action request.
 */
export function refusesPageActionOnFree(input: {
  readonly toolsAllowed: boolean;
  readonly explicitSlashCommand: boolean;
  readonly rewriting: boolean;
  readonly explicitBrowserTask: boolean;
  readonly looksLikeBrowserTask: boolean;
}): boolean {
  return (
    !input.toolsAllowed &&
    !input.explicitSlashCommand &&
    !input.rewriting &&
    (input.explicitBrowserTask || input.looksLikeBrowserTask)
  );
}

/**
 * A stream keeps the verdict it was admitted with. An account refresh that fails
 * midway clears the plan the panel holds, and a paid browser task must not lose
 * its tools at the next tool handoff because of it.
 */
export function createCallerToolsLatch(readPlan: () => boolean): (streamId: string) => boolean {
  let latched: { streamId: string; allowed: boolean } | null = null;
  return (streamId) => {
    if (latched?.streamId !== streamId) latched = { streamId, allowed: readPlan() };
    return latched.allowed;
  };
}

export function chatBrowserToolDefinitions(
  tier: ChatBrowserToolTier | undefined,
  browserHistory = false,
): readonly ToolDefinition[] {
  const pageTools =
    tier === 'act'
      ? [READ_PAGE_DEFINITION, BROWSER_TASK_DEFINITION, AUTOFILL_DEFINITION]
      : tier === 'read'
        ? [READ_PAGE_DEFINITION]
        : [];
  return browserHistory ? [...pageTools, HISTORY_SEARCH_DEFINITION] : pageTools;
}

export function isChatBrowserToolTier(value: unknown): value is ChatBrowserToolTier {
  return value === 'read' || value === 'act';
}

export const TASK_GOAL_REQUEST_HEADING = 'Original request (data and constraints):\n';
export const TASK_GOAL_REMAINING_HEADING = '\n\nRemaining browser task:\n';

export function browserTaskGoalWithUserRequest(goal: string, userRequest?: string): string {
  const request = userRequest?.trim();
  if (!request || request === goal.trim()) return goal;
  return `${TASK_GOAL_REQUEST_HEADING}${request}${TASK_GOAL_REMAINING_HEADING}${goal}`;
}

/**
 * The words an approval may rest on. A task the model started carries its own summary in the goal,
 * and a summary is the model's text, so only the user's request, passed as its own field, counts;
 * with none, nothing is authorized. A task the user started is their own text throughout.
 */
export function userAuthoredGoalText(
  goal: string,
  startedByModel: boolean,
  userRequest?: string,
): string {
  if (!startedByModel) return goal;
  return typeof userRequest === 'string' ? userRequest : '';
}

export type ChatBrowserToolCall =
  | { kind: 'read_page'; toolCallId: string; find?: string; start?: number }
  | { kind: 'browser_task'; toolCallId: string; goal: string }
  | {
      kind: 'autofill';
      toolCallId: string;
      profile: ContactAutofillProfile;
      replaceExisting?: boolean;
    }
  | { kind: 'fill_fields'; toolCallId: string; plan: FormFillPlan }
  | { kind: 'search_history'; toolCallId: string; query: string; days: number };

export function parseChatBrowserToolCall(call: {
  id: string;
  function: { name: string; arguments: string };
}): ChatBrowserToolCall | null {
  let args: unknown;
  try {
    args = JSON.parse(call.function.arguments);
  } catch {
    return null;
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  const record = args as Record<string, unknown>;
  if (call.function.name === CHAT_AUTOFILL_TOOL) {
    const plan = parseFormFillPlan(record);
    if (plan) return { kind: 'fill_fields', toolCallId: call.id, plan };
    const replaceExisting = record['replaceExisting'];
    if (
      Object.keys(record).some((key) => key !== 'profile' && key !== 'replaceExisting') ||
      (replaceExisting !== undefined && typeof replaceExisting !== 'boolean')
    )
      return null;
    const profile = parseContactAutofillProfile(record['profile']);
    return profile
      ? {
          kind: 'autofill',
          toolCallId: call.id,
          profile,
          ...(replaceExisting !== undefined ? { replaceExisting } : {}),
        }
      : null;
  }
  if (call.function.name === CHAT_READ_PAGE_TOOL) {
    const { find, start, ...rest } = record;
    if (Object.keys(rest).length > 0) return null;
    // The content script serves the part with the same rules: an offset or a phrase, never both.
    let window: PageTextWindowRequest | null;
    try {
      window = parsePageTextWindowRequest({ find, start });
    } catch {
      return null;
    }
    return { kind: 'read_page', toolCallId: call.id, ...(window ?? {}) };
  }
  if (call.function.name === CHAT_BROWSER_TASK_TOOL) {
    const goal = record['goal'];
    if (
      Object.keys(record).length !== 1 ||
      typeof goal !== 'string' ||
      !goal.trim() ||
      goal.trim().length > MAX_CHAT_BROWSER_TASK_GOAL_CHARS
    )
      return null;
    return { kind: 'browser_task', toolCallId: call.id, goal: goal.trim() };
  }
  if (call.function.name === CHAT_SEARCH_HISTORY_TOOL) {
    const request = parseHistorySearchArguments(record);
    return request ? { kind: 'search_history', toolCallId: call.id, ...request } : null;
  }
  return null;
}

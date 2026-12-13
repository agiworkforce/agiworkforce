import type { RoutingTaskType } from './types';

/**
 * The browser tools a side-panel turn offers the model, by the names the caller declares them under.
 * One owner for the names: the Chrome extension declares its caller tools with them, and the server
 * reads them to know a turn can act in the page.
 */
export const CALLER_PAGE_TOOL_NAMES = {
  readPage: 'browser_read_page',
  browserTask: 'browser_task',
  fillForm: 'browser_fill_form',
} as const;

/**
 * Whether the user's own words ask for something to be done on a page rather than asked about
 * it: clicking, typing, filling, submitting, applying, navigating, editing or deleting a record, or
 * several steps in a row. A question about what a page says, or how something is done, is not an
 * action, whatever tools the turn was offered.
 */
const ACTION_VERBS =
  /\b(click|tap|press|type|enter|fill(?:\s+(?:in|out))?|submit|select|choose|uncheck|tick|apply|book|buy|order|purchase|reserve|schedule|sign\s?up|register|log\s?in|sign\s?in|go\s+to|navigate|open|scroll|add\s+(?:it\s+)?to|check\s?out|send|post|upload|download|highlight|jump\s+to|(?:find|search|look)\s+(?:for\s+)?.{1,80}?\s+(?:on|in)\s+(?:this|the)\s+(?:page|tab|article)|search\s+(?:this|the)\s+(?:page|tab|article))\b/iu;

// Editing a record: these words are nouns as often as verbs ("an update", "the price change"), so
// they count only as a request, at the start of a sentence or after a request lead.
const RECORD_EDIT_REQUEST =
  /(?:^|[.!?;:,]\s*|\b(?:please|then|and|also|now|just|first|next|can\s+you|could\s+you|would\s+you|will\s+you|i\s+(?:want|need|would\s+like|'d\s+like)\s+(?:you\s+)?to|go\s+ahead\s+and|to)\s+)(?:edit|change|update(?!\s+me\b)|save(?!\s+(?:me|time|money|you)\b)|delete|remove|rename|archive|unsubscribe|cancel\s+(?:my|the|this|it))\b/iu;

const QUESTION_LEAD =
  /^\s*(what|which|who|where|when|why|how\s+(?:many|much|long|old|do|does|did|can|could|should|would|to)|is|are|was|were|does|do|did|has|have|had|should\s+(?:i|we)|can\s+you\s+(?:tell|summari[sz]e|explain)|tell\s+me|summari[sz]e|explain|list|describe|read)\b/iu;

export function requestsPageAction(text: string): boolean {
  const request = text.trim();
  if (!request) return false;
  if (
    QUESTION_LEAD.test(request) &&
    !/\b(?:and|then)\s+(?:then\s+)?(?:click|fill|apply|submit|open|go|type|select|book|buy)\b/iu.test(
      request,
    )
  )
    return false;
  return ACTION_VERBS.test(request) || RECORD_EDIT_REQUEST.test(request);
}

/** Tools that act on the page, as opposed to reading it. */
export function offersPageActions(
  tools: readonly { readonly function?: { readonly name?: unknown } }[],
): boolean {
  return tools.some(
    (tool) =>
      tool.function?.name === CALLER_PAGE_TOOL_NAMES.browserTask ||
      tool.function?.name === CALLER_PAGE_TOOL_NAMES.fillForm,
  );
}

const LIGHT_TASK_TYPES: ReadonlySet<RoutingTaskType> = new Set(['simple_chat', 'general']);

/**
 * The task type a side-panel turn is routed as. A turn that offers page actions and asks for one
 * needs a model that handles tools well, so a light classification is raised to the browser-action
 * task type, the one a request the classifier already reads as an action gets. (The general agentic
 * type asks the chat runtime for tool discovery, which the browser runtime does not declare.) It
 * names a task type, never a model: which model serves it stays with the routing contract. The
 * extension and the server both route side-panel turns through it, so they agree.
 */
export function routingTaskTypeForPageTurn(
  classified: RoutingTaskType,
  input: {
    tools: readonly { readonly function?: { readonly name?: unknown } }[];
    text: string;
    /** How many pages ride on the turn. */
    pageCount?: number;
  },
): RoutingTaskType {
  if (!LIGHT_TASK_TYPES.has(classified)) return classified;
  // Two or more pages on one message is a comparison, which a light model answers badly.
  if ((input.pageCount ?? 0) >= 2) return 'reasoning';
  return offersPageActions(input.tools) && requestsPageAction(input.text)
    ? 'computer-use'
    : classified;
}

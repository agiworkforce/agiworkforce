import type { RoutingTaskType } from '@agiworkforce/routing';
import { CHAT_AUTOFILL_TOOL, CHAT_BROWSER_TASK_TOOL } from '../computer-use/chatBrowserTools';
import type { ToolDefinition } from '../computer-use/browserToolDefinitions';

/**
 * Whether the user's own words ask for something to be done on a page rather than asked about
 * it: clicking, typing, filling, submitting, applying, navigating, or several steps in a row. A
 * question about what a page says is not an action, whatever tools the turn was offered.
 */
const ACTION_VERBS =
  /\b(click|tap|press|type|enter|fill(?:\s+(?:in|out))?|submit|select|choose|uncheck|tick|apply|book|buy|order|purchase|reserve|schedule|sign\s?up|register|log\s?in|sign\s?in|go\s+to|navigate|open|scroll|add\s+(?:it\s+)?to|check\s?out|send|post|upload|download|highlight|jump\s+to|(?:find|search|look)\s+(?:for\s+)?.{1,80}?\s+(?:on|in)\s+(?:this|the)\s+(?:page|tab|article)|search\s+(?:this|the)\s+(?:page|tab|article))\b/iu;

const QUESTION_LEAD =
  /^\s*(what|which|who|where|when|why|how\s+(?:many|much|long|old)|is|are|does|do|can\s+you\s+(?:tell|summari[sz]e|explain)|tell\s+me|summari[sz]e|explain|list|describe|read)\b/iu;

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
  return ACTION_VERBS.test(request);
}

/** Tools that act on the page, as opposed to reading it. */
export function offersPageActions(tools: readonly Pick<ToolDefinition, 'function'>[]): boolean {
  return tools.some(
    (tool) =>
      tool.function.name === CHAT_BROWSER_TASK_TOOL || tool.function.name === CHAT_AUTOFILL_TOOL,
  );
}

const LIGHT_TASK_TYPES: ReadonlySet<RoutingTaskType> = new Set(['simple_chat', 'general']);

/**
 * The intent the extension states to the routing contract. A turn that offers page actions and
 * asks for one needs a model that handles tools well, so a light classification is raised to the
 * browser-action task type, the one a request the classifier already reads as an action gets.
 * (The general agentic type asks the chat runtime for tool discovery, which it does not declare,
 * so a model the user named was refused for "find this on the page".) It names a task type, never
 * a model: which model serves it stays with the routing contract.
 */
export function routingTaskTypeForPageTurn(
  classified: RoutingTaskType,
  input: {
    tools: readonly Pick<ToolDefinition, 'function'>[];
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

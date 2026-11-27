export const STABLE_TURN_TOOLS_ENV = 'AGI_STABLE_TURN_TOOLS';

const SWITCHED_OFF = new Set(['0', 'false', 'off']);

/**
 * Whether a conversation is offered one tool list on every turn. The tool list
 * sits at the front of every provider's cached prefix, so a list that follows
 * the wording of the latest message rewrites the whole cache each time it
 * changes. Switched on, a tool is offered for as long as the surface, plan,
 * trust boundary and the chat's own switches allow it, and the model decides
 * when to call it; switched off, each card and helper tool is offered only to a
 * turn whose wording asks for it.
 */
export function stableTurnToolsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env[STABLE_TURN_TOOLS_ENV]?.trim().toLowerCase();
  return raw === undefined || !SWITCHED_OFF.has(raw);
}

/**
 * A tool the conversation offers: with stable turn tools, whatever the latest
 * message says; without them, only when `turnAsksForIt` holds.
 */
export function offeredForConversation(stable: boolean, turnAsksForIt: () => boolean): boolean {
  return stable || turnAsksForIt();
}

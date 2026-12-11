/**
 * The ads module's one entry for the chat route: the turn-facts recorder. Every
 * other part is reached by the ads routes through its own file, so the chat
 * route's graph never pulls in the classifier, the providers or the routes.
 */
export { recordAdTurnFacts, scheduleAdTurnFacts } from './turn-facts-recorder';
export type { AdTurnFactsInput } from './turn-facts-recorder';

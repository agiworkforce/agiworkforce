/**
 * The support conversation service (platform): store, cursor, idempotency,
 * ownership, handler transitions and status events. Everyone else writes
 * messages through it. The assistant runner (assistant-turn.ts) and the
 * customer orchestration (service.ts) are imported directly by the routes, so
 * this entry point stays free of the case service it is imported by.
 */
export {
  appendAgentMessage,
  appendConversationEvent,
  appendCustomerMessage,
  createConversation,
  type CreateConversationInput,
  closeConversation,
  findRepeatedCustomerSend,
  getConversationById,
  listConversationMessages,
  listDeskMessages,
  lockConversation,
  setConversationHandler,
  type ConversationEventInput,
  type SetHandlerInput,
  type Tx,
} from './store';
export { bumpConversationAccessEpoch, mintConversationAccessToken } from './access-token';
export {
  SupportConversationError,
  rethrowSupportError,
  supportConversationAppError,
} from './errors';
export { toMessageView, toStaffMessageView, type ConversationRow, type MessageRow } from './views';

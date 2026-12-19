import 'server-only';

import type { ConversationActionId, ConversationActionSpec } from './conversation-actions';
import { requestRefundAction } from './refund';
import { cancelAtPeriodEndAction, resumeSubscriptionAction } from './subscription';

const SPECS: { [K in ConversationActionId]: ConversationActionSpec<any> } = {
  request_refund: requestRefundAction,
  cancel_subscription_at_period_end: cancelAtPeriodEndAction,
  resume_subscription: resumeSubscriptionAction,
};

export function conversationActionSpec(id: ConversationActionId): ConversationActionSpec<any> {
  const spec = SPECS[id];
  if (!spec) throw new Error(`Support conversation action ${id} has no implementation`);
  return spec;
}

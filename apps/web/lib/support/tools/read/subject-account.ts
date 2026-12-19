import 'server-only';

import { SupportToolRefusal, type SupportToolContext } from '../types';

/** The verified account of the conversation, or a refusal the registry records as `sign_in_required`. */
export function requireAccount(context: SupportToolContext): string {
  const userId = context.subject.accountUserId;
  if (!userId) {
    throw new SupportToolRefusal(
      'sign_in_required',
      'This needs the customer to be signed in to the account it is about.',
    );
  }
  return userId;
}

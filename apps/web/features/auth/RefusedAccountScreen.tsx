import 'server-only';

import type { ReactElement } from 'react';

import { accountAccessForSignIn } from '@/lib/auth/account-lifecycle';
import { AccountUnavailableScreen } from './AccountUnavailableScreen';

/**
 * Every API call would refuse this account, so a signed-in entry point answers
 * with the notice before its product paints, and before terms or age steps.
 */
export async function refusedAccountScreen(userId: string): Promise<ReactElement | null> {
  const access = await accountAccessForSignIn(userId);
  return access.allowed ? null : <AccountUnavailableScreen refusal={access} />;
}

import 'server-only';

import { redirect } from 'next/navigation';
import { ADULT_ELIGIBILITY_REVIEW_PATH } from '@agiworkforce/cloud-contracts';

import { requireAccountSecurityVerification } from '@/lib/server/account-security/page-gate';
import { readAdultEligibilityState } from '@/lib/server/adult-eligibility';
import { adultEligibilityForGate } from '@/lib/server/adult-eligibility-gate';
import { requireCurrentTermsAcceptance } from '@/lib/server/require-current-terms';

/**
 * Product pages open only to an account the server holds a current 18 and over
 * decision for. A signed-in session is not that decision. Settings and billing
 * do not call this: an account that is asked, or refused, still has to reach
 * its data export, its deletion and its subscription.
 */
export async function requireAdultEligibility(userId: string, returnTo: string): Promise<void> {
  if ((await readAdultEligibilityState(userId)) === 'confirmed') return;

  redirect(`${ADULT_ELIGIBILITY_REVIEW_PATH}?redirectTo=${encodeURIComponent(returnTo)}`);
}

/**
 * Opens Settings and billing. An account without an 18 and over decision cannot accept the terms,
 * so it is not asked to; it gets only the sections that hold its data, its deletion and its
 * subscription. Returns true for that account.
 */
export async function openAccountPages(userId: string, returnTo: string): Promise<boolean> {
  const state = await adultEligibilityForGate(userId, 'account-pages');
  if (state === 'confirmed' || state === 'unavailable') {
    await requireCurrentTermsAcceptance(userId, returnTo);
    return false;
  }
  await requireAccountSecurityVerification(returnTo);
  return true;
}

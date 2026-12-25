import { notFound, redirect } from 'next/navigation';
import {
  isRemovedPlanKey,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  currentPlanKey,
  isPerSeatBillingPlan,
  type SelfServeIndividualPlanTier,
} from '@agiworkforce/types';

import { UpgradeOrderScreen } from './UpgradeOrderScreen';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { getRequestIdentity } from '@/lib/server/identity';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';

// The order screen is the next step of /upgrade, so its tab reads the same.
export const metadata = appPageMetadata('Upgrade');

export default async function UpgradePlanPage({ params }: { params: Promise<{ plan: string }> }) {
  const { plan } = await params;
  // Seat count and interval for per-seat plans are only chosen on /pricing.
  if (isPerSeatBillingPlan(plan)) redirect('/pricing#pricing-team-title');
  // A link to a plan that is no longer sold opens the choice of plans.
  if (isRemovedPlanKey(plan)) redirect('/upgrade');
  if (currentPlanKey(plan) !== plan) redirect(`/upgrade/${currentPlanKey(plan)}`);
  if (!(SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER as readonly string[]).includes(plan)) notFound();

  const { subject: userId } = await getRequestIdentity();
  if (!userId) redirect(sessionExpiredRedirect(`/upgrade/${plan}`));

  return (
    <main id="main-content" className="min-h-screen">
      <UpgradeOrderScreen plan={plan as SelfServeIndividualPlanTier} />
    </main>
  );
}

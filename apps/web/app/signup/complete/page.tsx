import { redirect } from 'next/navigation';

import { AgeConfirmationStep } from '@/features/auth/AgeConfirmationStep';
import { AgeIneligibleNotice } from '@/features/auth/AgeIneligibleNotice';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { buildLoginCompleteUrl } from '@/features/auth/authRoutes';
import { readPrimaryEmailState } from '@/lib/auth/email-confirmation';
import { readAdultEligibilityState } from '@/lib/server/adult-eligibility';
import { IDENTITY_SIGN_IN_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { getRequestIdentity } from '@/lib/server/identity';
import { hasAcceptedAnyTerms } from '@/lib/server/terms';
import { newAccountDestination, postAuthDestination } from '@/features/auth/postAuthDestination';
import { TermsReviewSignOut } from '../../login/complete/TermsReviewSignOut';
import { RecordTermsAcceptance } from './RecordTermsAcceptance';

// Someone who already had an account reaches this page through a provider too.
async function destinationAfterSignUp(userId: string, redirectTo: string): Promise<string> {
  const known = await hasAcceptedAnyTerms(userId).catch(() => true);
  return known ? redirectTo : newAccountDestination(redirectTo);
}

export default async function SignupCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  const params = await searchParams;
  const redirectTo = postAuthDestination(params.redirectTo);
  const { subject: userId } = await getRequestIdentity();
  let destination = redirectTo;
  if (userId) {
    if (!(await readPrimaryEmailState(userId, IDENTITY_SIGN_IN_LOOKUP_TIMEOUT_MS)).confirmed) {
      redirect(buildLoginCompleteUrl({ redirectTo, desktopSurface: false, authRetry: false }));
    }

    const adultEligibility = await readAdultEligibilityState(userId);
    if (adultEligibility === 'ineligible') {
      return (
        <AuthLayout scene>
          <AgeIneligibleNotice footer={<TermsReviewSignOut />} />
        </AuthLayout>
      );
    }
    if (adultEligibility === 'unconfirmed') {
      return (
        <AuthLayout scene>
          <AgeConfirmationStep surface="web-signup" footer={<TermsReviewSignOut />} />
        </AuthLayout>
      );
    }
    destination = await destinationAfterSignUp(userId, redirectTo);
  }

  return (
    <AuthLayout scene>
      <RecordTermsAcceptance redirectTo={destination} />
    </AuthLayout>
  );
}

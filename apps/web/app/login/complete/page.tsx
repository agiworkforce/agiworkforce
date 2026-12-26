import { headers } from 'next/headers';

import { MARKETING_EMAIL_CONSENT_PURPOSE } from '@/lib/consent-purposes';
import { readGlobalPrivacyControlHeader } from '@/lib/consent-signals';
import { logger } from '@/lib/logger';
import { newAccountDestination, postAuthDestination } from '@/features/auth/postAuthDestination';
import { readLatestConsent } from '@/lib/server/consent-records';
import { hasAcceptedAnyTerms, hasAcceptedCurrentTerms, mustAcceptTerms } from '@/lib/server/terms';
import { TermsGate } from '../../signup/TermsGate';
import { StaleSessionRecovery } from './StaleSessionRecovery';
import {
  ContinueWithCurrentTerms,
  RecordTermsAcceptance,
} from '../../signup/complete/RecordTermsAcceptance';
import { getRequestIdentity } from '@/lib/server/identity';
import { accountAccessForSignIn } from '@/lib/auth/account-lifecycle';
import { primaryEmailStateOf, readAccountForEmailCheck } from '@/lib/auth/email-confirmation';
import { endDeviceSignInsOlderThanPassword } from '@/lib/server/device-password-change';
import { IDENTITY_SIGN_IN_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { AccountAccessNotice } from '@/features/auth/AccountAccessNotice';
import { AgeConfirmationStep } from '@/features/auth/AgeConfirmationStep';
import { AgeIneligibleNotice } from '@/features/auth/AgeIneligibleNotice';
import { readAdultEligibilityState } from '@/lib/server/adult-eligibility';
import { AccountPolicyLinks } from '@/features/auth/AccountPolicyLinks';
import { ConfirmEmailStep } from '@/features/auth/ConfirmEmailStep';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { AuthStepFrame } from '@/features/auth/AuthStepFrame';
import { TermsReviewSignOut } from './TermsReviewSignOut';

// An account that granted, refused or withdrew is never asked again, and a
// ledger that cannot be read is not taken to mean nobody asked.
async function neverAskedAboutMarketingEmail(userId: string): Promise<boolean> {
  try {
    return (await readLatestConsent(userId, MARKETING_EMAIL_CONSENT_PURPOSE.id)) === null;
  } catch (error) {
    logger.error({ error, userId }, 'Could not read the marketing email decision at sign-in');
    return false;
  }
}

export default async function LoginCompletePage({
  searchParams,
}: {
  searchParams: Promise<{
    redirectTo?: string;
    surface?: string;
    authRetry?: string;
    review?: string;
  }>;
}) {
  const params = await searchParams;
  const redirectTo = postAuthDestination(params.redirectTo);
  const isDesktopSurface = params.surface === 'desktop';
  const { subject: userId } = await getRequestIdentity();

  if (!userId) {
    // Not a redirect: a stale client session would bounce between /login and here forever.
    const loginUrl = `/login?redirectTo=${encodeURIComponent(redirectTo)}${
      isDesktopSurface ? '&surface=desktop' : ''
    }&authRetry=1`;
    return (
      <AuthLayout embedded={isDesktopSurface}>
        <StaleSessionRecovery loginUrl={loginUrl} alreadyRetried={params.authRetry === '1'} />
      </AuthLayout>
    );
  }

  // Correct credentials do not mean the account may be used: say why here
  // instead of handing over a product whose every call answers 403.
  const access = await accountAccessForSignIn(userId);
  if (!access.allowed) {
    const loginHref = `/login?redirectTo=${encodeURIComponent(redirectTo)}${
      isDesktopSurface ? '&surface=desktop' : ''
    }`;
    return (
      <AuthLayout embedded={isDesktopSurface}>
        <AccountAccessNotice denial={access} signInHref={loginHref} />
      </AuthLayout>
    );
  }

  const account = await readAccountForEmailCheck(userId, IDENTITY_SIGN_IN_LOOKUP_TIMEOUT_MS);
  // Every way of signing in ends here, so this covers a password that was reset on a page
  // the person then left.
  await endDeviceSignInsOlderThanPassword(userId, account);

  if (!primaryEmailStateOf(account).confirmed) {
    return (
      <AuthLayout embedded={isDesktopSurface}>
        <ConfirmEmailStep footer={<TermsReviewSignOut />} />
      </AuthLayout>
    );
  }

  // A signed-in session is not an age decision. The account is asked here, once,
  // before anything else, and an account the server holds a refusal for is told so.
  const adultEligibility = await readAdultEligibilityState(userId);
  if (adultEligibility === 'ineligible') {
    return (
      <AuthLayout embedded={isDesktopSurface}>
        <AgeIneligibleNotice footer={<TermsReviewSignOut />} />
      </AuthLayout>
    );
  }
  if (adultEligibility === 'unconfirmed') {
    return (
      <AuthLayout embedded={isDesktopSurface}>
        <AgeConfirmationStep footer={<TermsReviewSignOut />} />
      </AuthLayout>
    );
  }

  // An account on an older valid version continues without a click-through;
  // review=terms is the notice's link for accepting a published revision early.
  const mustAccept =
    params.review === 'terms'
      ? !(await hasAcceptedCurrentTerms(userId).catch(() => true))
      : await mustAcceptTerms(userId, 'login-complete');
  if (!mustAccept) {
    return (
      <AuthLayout embedded={isDesktopSurface}>
        <ContinueWithCurrentTerms redirectTo={redirectTo} />
      </AuthLayout>
    );
  }
  const firstAcceptance = !(await hasAcceptedAnyTerms(userId));
  const offerMarketingEmail = firstAcceptance && (await neverAskedAboutMarketingEmail(userId));
  const optedOutBySignal = offerMarketingEmail && readGlobalPrivacyControlHeader(await headers());

  return (
    <AuthLayout embedded={isDesktopSurface}>
      <AuthStepFrame
        heading="Finish signing in"
        detail={<p>Review the details below to continue.</p>}
        footer={
          <>
            <TermsReviewSignOut />
            <AccountPolicyLinks />
          </>
        }
      >
        <TermsGate
          restorePreAuthMarker={false}
          confirmationLabel="Continue"
          offerMarketingEmail={offerMarketingEmail}
          optedOutBySignal={optedOutBySignal}
        >
          <RecordTermsAcceptance
            redirectTo={firstAcceptance ? newAccountDestination(redirectTo) : redirectTo}
            surface="web-login"
          />
        </TermsGate>
      </AuthStepFrame>
    </AuthLayout>
  );
}

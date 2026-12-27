import { Spinner } from '@agiworkforce/ui';

import { AuthLayout } from '@/features/auth/AuthLayout';
import { AuthProviderCallbackNotice } from '@/features/auth/AuthProviderCallbackNotice';
import { IdentityBotProtection, IdentitySsoCallback } from '@/features/auth/IdentityAuthAdapter';
import {
  buildLoginCompleteUrl,
  buildLoginUrl,
  buildSignUpCompleteUrl,
  buildSignupUrl,
  readAuthRouteContext,
} from '@/features/auth/authRoutes';
import { classifyProviderCallbackError } from '@/lib/auth/error-taxonomy';
import { buildMetadata } from '@/lib/seo/metadata';
import { postAuthDestination } from '@/features/auth/postAuthDestination';

export const metadata = buildMetadata({
  title: 'Finishing sign-in',
  description: 'The last step of signing in.',
  path: '/auth/sso-callback',
  robots: { index: false },
});

export default async function SsoCallbackPage({
  searchParams,
}: {
  searchParams: Promise<{
    redirectTo?: string;
    surface?: string;
    authRetry?: string;
    error?: string;
  }>;
}) {
  const params = await searchParams;
  const redirectTo = postAuthDestination(params.redirectTo);
  const context = readAuthRouteContext(params, redirectTo);

  // The provider answers a cancelled or failed consent by redirecting here with
  // an error parameter and no code, so this never reaches the identity vendor.
  const notice = classifyProviderCallbackError(params.error);
  if (notice) {
    return (
      <AuthLayout embedded={context.desktopSurface}>
        <AuthProviderCallbackNotice notice={notice} retryHref={buildLoginUrl(context)} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout embedded={context.desktopSurface}>
      <p className="flex items-center gap-3 text-base text-text-secondary">
        <Spinner size="sm" />
        Finishing sign-in
      </p>
      <IdentitySsoCallback
        loginUrl={buildLoginUrl(context)}
        signupUrl={buildSignupUrl(context)}
        loginCompleteUrl={buildLoginCompleteUrl(context)}
        signUpCompleteUrl={buildSignUpCompleteUrl(context)}
      />
      <IdentityBotProtection />
    </AuthLayout>
  );
}

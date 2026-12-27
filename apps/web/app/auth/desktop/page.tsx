import { PRODUCT_NAMES } from '@agiworkforce/types';
import AccountPageProviders from '@/app/AccountPageProviders';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { buildMetadata } from '@/lib/seo/metadata';
import { isDesktopSignInChallenge } from '@/lib/server/desktop-sign-in';
import { DesktopSignInHandoff } from './DesktopSignInHandoff';

export const metadata = buildMetadata({
  title: `Sign in to ${PRODUCT_NAMES.desktop}`,
  description: `Use your account in ${PRODUCT_NAMES.desktop}.`,
  path: '/auth/desktop',
  robots: { index: false },
});

export default async function DesktopSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ challenge?: string }>;
}) {
  const { challenge } = await searchParams;
  return (
    <AccountPageProviders>
      <AuthLayout>
        <DesktopSignInHandoff challenge={isDesktopSignInChallenge(challenge) ? challenge : null} />
      </AuthLayout>
    </AccountPageProviders>
  );
}

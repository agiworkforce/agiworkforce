import { AuthLayout } from '@/features/auth/AuthLayout';
import { buildLoginCompleteUrl, buildLoginUrl } from '@/features/auth/authRoutes';
import { buildMetadata } from '@/lib/seo/metadata';
import { DesktopSignInComplete } from './DesktopSignInComplete';

export const metadata = buildMetadata({
  title: 'Finishing sign-in',
  description: 'The last step of signing in.',
  path: '/auth/desktop/complete',
  robots: { index: false },
});

const DESKTOP_HOME = '/chat';

export default function DesktopSignInCompletePage() {
  const context = { redirectTo: DESKTOP_HOME, desktopSurface: true, authRetry: false };
  return (
    <AuthLayout embedded>
      <DesktopSignInComplete
        completeUrl={buildLoginCompleteUrl(context)}
        loginUrl={buildLoginUrl(context)}
      />
    </AuthLayout>
  );
}

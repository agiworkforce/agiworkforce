import { AuthLayout } from '@/features/auth/AuthLayout';
import { AuthLegalFooter } from '@/features/auth/AuthLegalFooter';
import { AuthStepFrame } from '@/features/auth/AuthStepFrame';
import { AUTH_LONG_DETAIL_CLASS } from '@/features/auth/authStyles';
import { SuspensionAppeal } from '@/features/auth/SuspensionAppeal';
import { buildMetadata } from '@/lib/seo/metadata';
import { supportEmailDeliverable } from '@/lib/support/notifications/recipient';

export const dynamic = 'force-dynamic';

export const metadata = buildMetadata({
  title: 'Appeal a suspension',
  description: 'Appeal the suspension of your AGI account. A person reviews every appeal.',
  path: '/appeal',
});

export default function AppealPage() {
  return (
    <AuthLayout>
      <AuthStepFrame
        heading="Appeal a suspension"
        detail={
          <p className={AUTH_LONG_DETAIL_CLASS}>
            Accounts are suspended for a breach of our Terms of Service or Acceptable Use Policy. If
            you can still sign in, sign in to appeal and follow the replies there.
          </p>
        }
        footer={<AuthLegalFooter />}
      >
        <SuspensionAppeal signedIn={false} emailDeliverable={supportEmailDeliverable()} />
      </AuthStepFrame>
    </AuthLayout>
  );
}

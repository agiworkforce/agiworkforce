import { buildMetadata } from '@/lib/seo/metadata';
import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { sameOriginReturnPath } from './sameOriginReturnPath';
import { SessionRecovery } from './SessionRecovery';

export const metadata = buildMetadata({
  title: 'Session expired',
  description: 'Your sign-in has expired. Sign in again to pick up where you left off.',
  path: '/session-expired',
  robots: { index: false, follow: false },
});

export default async function SessionExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string | string[] }>;
}) {
  const { redirectTo } = await searchParams;

  return (
    <EntryPage>
      <EntryCard>
        <SessionRecovery returnPath={sameOriginReturnPath(redirectTo)} />
      </EntryCard>
    </EntryPage>
  );
}

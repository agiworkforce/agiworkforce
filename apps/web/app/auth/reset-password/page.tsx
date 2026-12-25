'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';
import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { embeddedRecoverySignInPath } from '@/lib/embedded-page';

export default function ResetPasswordPage() {
  const router = useRouter();
  const embedded = useEmbeddedPage();

  useEffect(() => {
    router.replace(embedded ? embeddedRecoverySignInPath() : '/login');
  }, [embedded, router]);

  return (
    <EntryPage framed={!embedded}>
      <EntryCard>
        <p>Redirecting to sign in…</p>
      </EntryCard>
    </EntryPage>
  );
}

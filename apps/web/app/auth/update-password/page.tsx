'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';

export default function UpdatePasswordPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/login');
  }, [router]);

  return (
    <EntryPage>
      <EntryCard>
        <p>Redirecting to sign in…</p>
      </EntryCard>
    </EntryPage>
  );
}

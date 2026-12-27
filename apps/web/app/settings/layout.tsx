import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { AccountDataOnlySettings } from '@/features/settings/components/AccountDataOnlySettings';
import { openAccountPages } from '@/lib/server/require-adult-eligibility';
import { getRequestIdentity } from '@/lib/server/identity';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';
import { SettingsRuntimeProviders } from './SettingsRuntimeProviders';

export const metadata: Metadata = {
  ...appPageMetadata('Settings'),
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const { subject: userId } = await getRequestIdentity();
  const requestHeaders = await headers();
  const requestedPath = requestHeaders.get('x-agi-pathname') ?? '/settings/general';

  if (!userId) {
    return redirect(sessionExpiredRedirect(requestedPath));
  }

  const accountDataOnly = await openAccountPages(userId, requestedPath);

  return (
    <SettingsRuntimeProviders>
      <AccountDataOnlySettings enabled={accountDataOnly}>{children}</AccountDataOnlySettings>
    </SettingsRuntimeProviders>
  );
}

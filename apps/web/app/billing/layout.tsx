import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { requireCurrentTermsAcceptance } from '@/lib/server/require-current-terms';
import { getRequestIdentity } from '@/lib/server/identity';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';
import ProductRuntimeProviders from '../ProductRuntimeProviders';

// Every page here is signed in; a page in this segment that needs its own title sets an absolute one.
export const metadata = appPageMetadata('Billing');

export const dynamic = 'force-dynamic';

export default async function BillingLayout({ children }: { children: ReactNode }) {
  const { subject: userId } = await getRequestIdentity();

  if (!userId) {
    return redirect(sessionExpiredRedirect('/billing'));
  }

  await requireCurrentTermsAcceptance(userId, '/billing');

  return <ProductRuntimeProviders>{children}</ProductRuntimeProviders>;
}

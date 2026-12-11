'use client';

import { lazy, Suspense } from 'react';
import { usePathname, useSelectedLayoutSegments } from 'next/navigation';
import { routeNeedsBrowserIdentity } from '@/lib/identity/browser-provider-routes';

const BrowserIdentityProvider = lazy(() => import('@/lib/identity/Provider'));

export function BrowserIdentityBoundaryClient({
  children,
  nonce,
}: {
  children: React.ReactNode;
  nonce: string;
}) {
  const pathname = usePathname();
  const renderedSegments = useSelectedLayoutSegments();
  if (!routeNeedsBrowserIdentity(pathname, renderedSegments)) return children;
  return (
    <Suspense fallback={null}>
      <BrowserIdentityProvider nonce={nonce}>{children}</BrowserIdentityProvider>
    </Suspense>
  );
}

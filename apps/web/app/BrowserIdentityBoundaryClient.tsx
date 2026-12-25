'use client';

import { lazy, Suspense } from 'react';
import { usePathname, useSelectedLayoutSegments } from 'next/navigation';
import {
  identityMayStreamAhead,
  routeNeedsBrowserIdentity,
} from '@/lib/identity/browser-provider-routes';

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
  const identified = <BrowserIdentityProvider nonce={nonce}>{children}</BrowserIdentityProvider>;
  if (!identityMayStreamAhead(pathname, renderedSegments)) return identified;
  return <Suspense fallback={null}>{identified}</Suspense>;
}

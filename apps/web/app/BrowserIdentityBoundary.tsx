import { headers } from 'next/headers';
import { BrowserIdentityBoundaryClient } from './BrowserIdentityBoundaryClient';

/**
 * The server half of the identity boundary. The identity provider renders its script tag into the
 * server HTML, and a client component cannot read the request, so the page's script nonce is read
 * here and handed down; without it the tag is refused under `'strict-dynamic'`
 * (WEB-CSP-SCRIPT-GADGET-HOSTS-01).
 */
export async function BrowserIdentityBoundary({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? '';
  return <BrowserIdentityBoundaryClient nonce={nonce}>{children}</BrowserIdentityBoundaryClient>;
}

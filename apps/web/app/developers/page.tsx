import type { Metadata } from 'next';

import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { DeveloperConsolePage } from '@/features/developers';
import { developerRateLimits } from '@/lib/developer-api/rate-limit-summary';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const metadata: Metadata = {
  ...appPageMetadata('Developer console'),
  description: 'API keys, rate limits and a place to try requests against the gateway.',
  robots: { index: false, follow: false },
};

export default function DevelopersRoute() {
  return (
    <WebAppShell>
      <DeveloperConsolePage rateLimits={developerRateLimits()} />
    </WebAppShell>
  );
}

import type { ReactNode } from 'react';
import { purchaseHelpPaths } from '@/lib/support/help-articles';
import { EmbeddedPageExclusions } from '@shared/components/layout/EmbeddedPage';

export default function HelpLayout({ children }: { children: ReactNode }) {
  return <EmbeddedPageExclusions paths={purchaseHelpPaths()}>{children}</EmbeddedPageExclusions>;
}

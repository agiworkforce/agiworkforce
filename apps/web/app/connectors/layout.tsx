import type { ReactNode } from 'react';
import { buildMetadata } from '@/lib/seo/metadata';
import ProductRuntimeProviders from '../ProductRuntimeProviders';

export const metadata = buildMetadata({
  title: 'Connectors: apps your AI chat can use',
  description:
    'See which apps you can connect to AI chat today, what a connected app may read or change, and how to approve or refuse each action.',
  path: '/connectors',
});

export default function ConnectorsLayout({ children }: { children: ReactNode }) {
  return <ProductRuntimeProviders>{children}</ProductRuntimeProviders>;
}

import type { ReactNode } from 'react';
import { buildMetadata } from '@/lib/seo/metadata';
import ProductRuntimeProviders from '../ProductRuntimeProviders';

export const metadata = buildMetadata({
  title: 'AI plugins: packs of skills and connectors',
  description:
    'Packs of skills, commands and connector wiring you can install into the assistant, each with its install status.',
  path: '/plugins',
});

export default function AppsLayout({ children }: { children: ReactNode }) {
  return <ProductRuntimeProviders>{children}</ProductRuntimeProviders>;
}

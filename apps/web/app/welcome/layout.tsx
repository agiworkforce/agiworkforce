import { Metadata } from 'next';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import ProductRuntimeProviders from '../ProductRuntimeProviders';

export const metadata: Metadata = {
  ...appPageMetadata('Welcome'),
  robots: { index: false, follow: false },
};

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return <ProductRuntimeProviders>{children}</ProductRuntimeProviders>;
}

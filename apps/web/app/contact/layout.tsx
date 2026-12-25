import type { ReactNode } from 'react';
import { CONTACT_EMAIL, LEGAL_ENTITY } from '@/lib/legal-constants';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'Contact us',
  description: `Email ${LEGAL_ENTITY} at ${CONTACT_EMAIL}. Choose a topic and the page drafts the message in your own mail app.`,
  path: '/contact',
});

export default function ContactLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

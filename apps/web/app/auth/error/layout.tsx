import type { ReactNode } from 'react';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: 'Sign-in did not complete',
  description: 'What went wrong while signing in, and how to try again.',
  path: '/auth/error',
  robots: { index: false },
});

export default function AuthErrorLayout({ children }: { children: ReactNode }) {
  return children;
}

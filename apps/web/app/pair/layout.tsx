import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pair your phone',
  description: 'Pairing a phone is coming soon.',
  robots: { index: false, follow: false },
};

export default function PairLayout({ children }: { children: React.ReactNode }) {
  return children;
}

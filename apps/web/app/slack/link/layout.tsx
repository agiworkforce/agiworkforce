import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Connect Slack',
  robots: { index: false, follow: false },
};

export default function SlackLinkLayout({ children }: { children: React.ReactNode }) {
  return children;
}

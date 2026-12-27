import type { Metadata } from 'next';
import AccountPageProviders from '@/app/AccountPageProviders';

export const metadata: Metadata = {
  title: 'Connect Slack',
  robots: { index: false, follow: false },
};

export default function SlackLinkLayout({ children }: { children: React.ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}

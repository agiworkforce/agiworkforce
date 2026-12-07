import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Device sign-in',
  robots: { index: false, follow: false },
};

export default function DeviceConnectLayout({ children }: { children: React.ReactNode }) {
  return children;
}

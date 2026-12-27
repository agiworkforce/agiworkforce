import type { ReactNode } from 'react';
import AccountPageProviders from '../AccountPageProviders';

export default function GalleryLayout({ children }: { children: ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}

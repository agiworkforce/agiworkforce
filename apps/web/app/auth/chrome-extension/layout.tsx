import type { ReactNode } from 'react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import AccountPageProviders from '@/app/AccountPageProviders';
import { buildMetadata } from '@/lib/seo/metadata';

export const metadata = buildMetadata({
  title: `Sign in to ${PRODUCT_NAMES.extension}`,
  description: `Use your account in ${PRODUCT_NAMES.extension} for Chrome.`,
  path: '/auth/chrome-extension',
  robots: { index: false },
});

export default function ExtensionSignInLayout({ children }: { children: ReactNode }) {
  return <AccountPageProviders>{children}</AccountPageProviders>;
}

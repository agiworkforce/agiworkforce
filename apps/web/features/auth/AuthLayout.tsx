import type { ReactNode } from 'react';

import { AuthShell } from './AuthShell';

export function AuthLayout({
  children,
  embedded = false,
}: {
  children: ReactNode;
  embedded?: boolean;
}) {
  return <AuthShell embedded={embedded}>{children}</AuthShell>;
}

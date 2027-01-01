import type { ReactNode } from 'react';

import { AUTH_LONG_DETAIL_CLASS } from './authStyles';

/** The line under a heading when it runs to several sentences, set from the left. */
export function AuthLongDetail({ children }: { children: ReactNode }) {
  return <p className={AUTH_LONG_DETAIL_CLASS}>{children}</p>;
}

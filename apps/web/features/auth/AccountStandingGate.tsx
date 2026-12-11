'use client';

import type { ReactNode } from 'react';

import { useBillingStore } from '@shared/stores/web-auth-store';

import { observeAccountRefusals } from './accountRefusalObserver';
import { AccountUnavailableScreen } from './AccountUnavailableScreen';

let observing = false;

function observeOnce(): void {
  if (observing || typeof window === 'undefined') return;
  observing = true;
  observeAccountRefusals(window, (refusal) =>
    useBillingStore.getState().reportAccountUnavailable(refusal),
  );
}

// Children mount and fetch before any effect of this component runs.
observeOnce();

/** Replaces the whole product, runtime mounts included, while the account is refused. */
export function AccountStandingGate({ children }: { children: ReactNode }) {
  const refusal = useBillingStore((state) => state.accountUnavailable);
  if (refusal) return <AccountUnavailableScreen refusal={refusal} />;
  return children;
}

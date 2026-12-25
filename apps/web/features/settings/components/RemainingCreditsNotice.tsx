'use client';

import { useEffect, useState } from 'react';
import { creditsFromMicrousd, formatCredits } from '@agiworkforce/types';

const LOST = 'Any credits you bought end with your account and cannot be brought back.';

type Balance = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; credits: number };

async function readBalance(): Promise<number> {
  const response = await fetch('/api/billing/overage', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = (await response.json()) as { available_microusd?: unknown };
  const credits = Math.floor(creditsFromMicrousd(Number(body.available_microusd ?? 0)));
  if (!Number.isFinite(credits)) throw new Error('The balance is not a number');
  return credits;
}

/**
 * Deleting an account ends the credits it bought, so the question names what is
 * left. It says that credits are lost before the balance is read and when it
 * cannot be read: a person may confirm at any time.
 */
export function RemainingCreditsNotice() {
  const [state, setState] = useState<Balance>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    readBalance().then(
      (credits) => {
        if (!cancelled) setState({ status: 'ready', credits });
      },
      () => {
        if (!cancelled) setState({ status: 'failed' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'ready' && state.credits === 0) return null;
  return (
    <p
      data-testid="delete-account-credits-note"
      aria-busy={state.status === 'loading'}
      aria-live="polite"
      className="text-sm text-muted-foreground"
    >
      {state.status === 'loading' && `${LOST} Reading your balance…`}
      {state.status === 'failed' && LOST}
      {state.status === 'ready' &&
        `You have ${formatCredits(state.credits)} left. They end with your account and cannot be brought back.`}
    </p>
  );
}

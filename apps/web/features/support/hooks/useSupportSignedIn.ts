'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchSupportSignedIn } from '../lib/support-client';

const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 16_000, 32_000] as const;

export interface SupportSignIn {
  /**
   * Null while the server has not said: the messenger then neither asks a signed-in
   * customer for an email nor treats a visitor as signed in.
   */
  signedIn: boolean | null;
  /** Asks the server again, when something shows that the answer may be out of date. */
  recheck: () => void;
}

/**
 * Whether the visitor is signed in, read each time the messenger opens: a sign-in in another
 * tab changes it without a word to this one. A check that fails says nothing and is repeated.
 */
export function useSupportSignedIn(active: boolean): SupportSignIn {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: number | null = null;
    let failures = 0;
    const read = () => {
      void fetchSupportSignedIn(controller.signal).then((next) => {
        if (controller.signal.aborted) return;
        if (next !== null) {
          setSignedIn(next);
          return;
        }
        const delay = RETRY_DELAYS_MS[failures];
        failures += 1;
        if (delay !== undefined) timer = window.setTimeout(read, delay);
      });
    };
    setSignedIn((current) => (current === true ? current : null));
    read();
    return () => {
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [active, nonce]);

  const recheck = useCallback(() => {
    setNonce((value) => value + 1);
  }, []);

  return { signedIn, recheck };
}

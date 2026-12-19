'use client';

import { useEffect, useState } from 'react';
import { fetchSupportSignedIn } from '../lib/support-client';

/**
 * Whether the visitor is signed in, read once when the messenger first opens.
 * Null until the server has answered: the messenger then neither asks a
 * signed-in customer for an email nor treats a visitor as signed in.
 */
export function useSupportSignedIn(active: boolean): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    if (!active || signedIn !== null) return;
    const controller = new AbortController();
    void fetchSupportSignedIn(controller.signal).then((next) => {
      if (!controller.signal.aborted) setSignedIn(next);
    });
    return () => {
      controller.abort();
    };
  }, [active, signedIn]);

  return signedIn;
}

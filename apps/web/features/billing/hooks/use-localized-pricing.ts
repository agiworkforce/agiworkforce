'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type LocalizedPricingCatalog,
  type LocalizedPricingStatus,
} from '@features/billing/lib/localized-pricing';
import { readLocalizedPricing } from '../services/localized-pricing';
import { useRecheckWhile } from './use-recheck-while';

export interface LocalizedPricingState {
  localizedPricing: LocalizedPricingCatalog | null;
  pricingStatus: LocalizedPricingStatus;
}

// Display the exact same trusted country-derived Stripe prices that Checkout
// validates server-side. A malformed/unavailable response falls back to the
// public USD catalog without changing the charged amount.
export function useLocalizedPricing(enabled = true): LocalizedPricingState {
  const [localizedPricing, setLocalizedPricing] = useState<LocalizedPricingCatalog | null>(null);
  const [pricingStatus, setPricingStatus] = useState<LocalizedPricingStatus>('loading');

  const request = useRef<AbortController | null>(null);

  const read = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    void readLocalizedPricing(controller.signal)
      .then((catalog) => {
        setLocalizedPricing(catalog);
        setPricingStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setPricingStatus('error');
      });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    read();
    return () => request.current?.abort();
  }, [enabled, read]);

  useRecheckWhile(enabled && pricingStatus === 'error', read);

  return { localizedPricing, pricingStatus };
}

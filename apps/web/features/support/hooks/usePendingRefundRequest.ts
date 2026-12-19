'use client';

import { useEffect, useState } from 'react';
import type { RefundRequestsResponse } from '@/lib/billing/refund-requests';

const REFUND_REQUESTS_PATH = '/api/billing/refund-requests';

/** The sentence account deletion adds when a refund request is still pending (D-2026-12-13-12). */
export const PENDING_REFUND_DELETION_NOTICE =
  'Your pending refund request will be closed and can no longer be reviewed after your account is deleted.';

/**
 * Whether the signed-in account has a refund request still pending, read when
 * `active` turns on. A failed or unreadable answer counts as none: this only
 * adds a sentence to a confirmation and must never hold the action back.
 */
export function usePendingRefundRequest(active: boolean): boolean {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch(REFUND_REQUESTS_PATH, {
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) return false;
        const body = (await response.json()) as Partial<RefundRequestsResponse>;
        return Array.isArray(body.requests)
          ? body.requests.some((request) => request.status === 'pending')
          : false;
      })
      .catch(() => false)
      .then((found) => {
        if (!controller.signal.aborted) setPending(found);
      });
    return () => {
      controller.abort();
    };
  }, [active]);

  return pending;
}

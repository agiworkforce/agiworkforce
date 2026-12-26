'use client';

import { useEffect, useState } from 'react';

import { SERVICE_NOTICES_PATH, ServiceNoticeListSchema } from '@agiworkforce/cloud-contracts';

const READ_TIMEOUT_MS = 5_000;

/** The feed also lists an incident that is over, under another id, while it is monitored. */
const OPEN_PRODUCT_INCIDENT_ID = 'incident:product';

/**
 * Whether the service reports an open incident. False also means it could not be read,
 * so a caller may say there is a problem on true but may not say all is well on false.
 */
export async function readProductIncidentOpen(): Promise<boolean> {
  try {
    const response = await fetch(SERVICE_NOTICES_PATH, {
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const parsed = ServiceNoticeListSchema.safeParse(await response.json());
    return (
      parsed.success && parsed.data.notices.some((notice) => notice.id === OPEN_PRODUCT_INCIDENT_ID)
    );
  } catch {
    return false;
  }
}

export function useProductIncidentOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void readProductIncidentOpen().then((found) => {
      if (!cancelled) setOpen(found);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return open;
}

'use client';

import { useEffect } from 'react';
import { DESKTOP_HEARTBEAT_INTERVAL_MS } from '@agiworkforce/cloud-contracts';
import type { HostBridge } from '@agiworkforce/local-runtime-contract';
import { useSession } from '@/lib/identity/client';
import { beatDesktopHeart, forgetDesktopRegistration } from '../lib/device-heartbeat';

export function useDeviceHeartbeat(host: HostBridge | null): void {
  const { isLoaded, isSignedIn, sessionId } = useSession();

  useEffect(() => {
    if (!host || !isLoaded || !isSignedIn) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const beat = async () => {
      await beatDesktopHeart(host);
      if (!cancelled) timer = setTimeout(() => void beat(), DESKTOP_HEARTBEAT_INTERVAL_MS);
    };

    void beat();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
      forgetDesktopRegistration();
    };
  }, [host, isLoaded, isSignedIn, sessionId]);
}

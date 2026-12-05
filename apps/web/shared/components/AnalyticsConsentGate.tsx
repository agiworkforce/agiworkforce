'use client';

import { useEffect, useState } from 'react';

import { GoogleAnalytics, setGoogleAnalyticsCollection } from './GoogleAnalytics';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  COOKIE_CONSENT_UPDATED_EVENT,
  isAnalyticsAllowed,
  readCookiePreferences,
} from '@shared/lib/cookie-consent';
import { watchPostHogConsent } from '@shared/lib/posthog-analytics';

interface AnalyticsConsentGateProps {
  /** Unset when no GA4 measurement id is configured; the gate still governs PostHog. */
  trackingId?: string | undefined;
  nonce?: string;
}

export function AnalyticsConsentGate({ trackingId, nonce }: AnalyticsConsentGateProps) {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    // PostHog is loaded by the product-event path, not here. The gate is
    // mounted on every page whether or not GA4 is configured, so a withdrawal
    // made on any page stops PostHog and deletes what it stored.
    watchPostHogConsent();
  }, []);

  useEffect(() => {
    if (!trackingId) return undefined;
    // Unmounting the tags does not unload a gtag.js that already ran, so the
    // measurement id's own collection switch is what stops the next event.
    const sync = () => {
      const nextAllowed = isAnalyticsAllowed(readCookiePreferences());
      setGoogleAnalyticsCollection(trackingId, nextAllowed);
      setAllowed(nextAllowed);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === COOKIE_CONSENT_STORAGE_KEY) sync();
    };
    sync();

    window.addEventListener(COOKIE_CONSENT_UPDATED_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_UPDATED_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [trackingId]);

  if (!trackingId || !allowed) return null;

  return <GoogleAnalytics trackingId={trackingId} nonce={nonce} />;
}

import {
  PRODUCT_ANALYTICS_EVENT_NAMES,
  PRODUCT_ANALYTICS_PROPERTY_KEYS,
  type ProductAnalyticsEvent,
} from '@agiworkforce/types';

import type {
  CaptureResult,
  PostHog,
  PostHogConfig,
} from 'posthog-js/dist/module.slim.no-external';

import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { canonicalRoutePath } from '@shared/components/layout/analytics-route';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  COOKIE_CONSENT_UPDATED_EVENT,
  isAnalyticsAllowed,
  readCookiePreferences,
} from '@shared/lib/cookie-consent';
import { POSTHOG_US_INGEST_ORIGIN } from '@shared/lib/posthog-host';

// PostHog receives the product events the first-party pipeline has already
// accepted and nothing else. The library is fetched only after analytics
// consent, from the slim no-external build, so the replay, survey,
// autocapture and heatmap code is not in the bundle at all and nothing can be
// pulled from a PostHog script host.

export interface PostHogSettings {
  readonly key: string;
  readonly host: string;
}

// The last cookie notice that did not name PostHog. The banner re-asks only
// when the cookies date moves, so a consent given under that notice would
// otherwise carry over to a recipient it never named: PostHog stays off until
// the notice that names it is dated after this day.
export const LAST_COOKIE_NOTICE_WITHOUT_POSTHOG = '2026-12-04';

export function isPostHogInCookieNotice(): boolean {
  return POLICY_LAST_UPDATED.cookies > LAST_COOKIE_NOTICE_WITHOUT_POSTHOG;
}

export function readPostHogSettings(): PostHogSettings | null {
  if (!isPostHogInCookieNotice()) return null;
  const key = process.env['NEXT_PUBLIC_POSTHOG_KEY']?.trim();
  const rawHost = process.env['NEXT_PUBLIC_POSTHOG_HOST']?.trim();
  if (!key || !rawHost || !URL.canParse(rawHost)) return null;
  // Any host but US Cloud ingestion would be blocked by the CSP and would
  // contradict the published region, so it leaves PostHog off.
  const host = new URL(rawHost).origin;
  return host === POSTHOG_US_INGEST_ORIGIN ? { key, host } : null;
}

const ALLOWED_EVENTS: ReadonlySet<string> = new Set(PRODUCT_ANALYTICS_EVENT_NAMES);

const EVENT_PROPERTY_KEYS: ReadonlySet<string> = new Set([
  'surface',
  'outcome',
  ...PRODUCT_ANALYTICS_PROPERTY_KEYS,
]);

// What the SDK itself needs to attribute and order an event, plus the coarse
// browser and operating system. Everything else it adds (the page URL and
// title, the referrer, campaign parameters, screen and viewport size, the raw
// user agent) is dropped; the page is put back as its route template.
const SDK_PROPERTY_KEYS: ReadonlySet<string> = new Set([
  'token',
  'distinct_id',
  '$lib',
  '$lib_version',
  '$insert_id',
  '$time',
  '$device_id',
  '$session_id',
  '$process_person_profile',
  '$is_identified',
  '$browser',
  '$browser_version',
  '$os',
  '$os_version',
]);

export function sanitizePostHogEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event || !ALLOWED_EVENTS.has(event.event)) return null;
  const properties: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(event.properties ?? {})) {
    if (SDK_PROPERTY_KEYS.has(key) || EVENT_PROPERTY_KEYS.has(key)) properties[key] = value;
  }
  if (typeof window !== 'undefined') {
    const route = canonicalRoutePath(window.location.pathname);
    properties['$pathname'] = route;
    properties['$current_url'] = `${window.location.origin}${route}`;
  }
  const sanitized: CaptureResult = { ...event, properties };
  delete sanitized.$set;
  delete sanitized.$set_once;
  return sanitized;
}

export function postHogConfig(host: string): Partial<PostHogConfig> {
  return {
    api_host: host,
    persistence: 'localStorage',
    opt_out_capturing_by_default: true,
    opt_out_persistence_by_default: true,
    person_profiles: 'identified_only',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    rageclick: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_conversations: true,
    disable_product_tours: true,
    disable_web_experiments: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    save_referrer: false,
    save_campaign_params: false,
    request_batching: false,
    before_send: sanitizePostHogEvent,
  };
}

type PostHogModule = typeof import('posthog-js/dist/module.slim.no-external');

let loading: Promise<PostHog | null> | null = null;
let client: PostHog | null = null;
// Opting out and resetting each write and remove a localStorage key, which
// every other tab sees as a storage event; doing it again on every such event
// would have two withdrawn tabs answer each other without end.
let sdkWithdrawn = false;

function consentGranted(): boolean {
  return isAnalyticsAllowed(readCookiePreferences());
}

// The SDK's retry queue resends a failed capture for up to half an hour and
// never asks whether capture is still allowed, so a request that failed before
// a withdrawal could go out after it. Without the queue the SDK sends each
// event once; the first-party record already holds it.
function dropRetryQueue(instance: PostHog): void {
  instance._retryQueue?.unload();
  delete instance._retryQueue;
}

async function load(settings: PostHogSettings): Promise<PostHog | null> {
  const { posthog }: PostHogModule = await import('posthog-js/dist/module.slim.no-external');
  if (!consentGranted()) return null;
  posthog.init(settings.key, postHogConfig(settings.host));
  dropRetryQueue(posthog);
  return posthog;
}

async function optedInClient(): Promise<PostHog | null> {
  const settings = readPostHogSettings();
  if (!settings || !consentGranted()) return null;
  if (!client) {
    loading ??= load(settings).catch(() => null);
    const loaded = await loading;
    loading = null;
    if (!loaded) return null;
    client = loaded;
  }
  if (!consentGranted()) return null;
  if (!client.is_capturing()) client.opt_in_capturing({ captureEventName: false });
  sdkWithdrawn = false;
  return client;
}

/**
 * Sends PostHog the batch the first-party ingest has just accepted under the
 * account's consent and workspace policy. Never throws: analytics is not worth
 * an error a reader sees.
 */
export async function forwardProductEventsToPostHog(
  events: readonly ProductAnalyticsEvent[],
): Promise<void> {
  if (events.length === 0) return;
  try {
    const posthog = await optedInClient();
    if (!posthog) return;
    for (const event of events) {
      posthog.capture(
        event.name,
        {
          surface: event.surface,
          ...(event.outcome ? { outcome: event.outcome } : {}),
          ...event.properties,
        },
        { timestamp: new Date(event.occurredAt) },
      );
    }
  } catch {
    // A failed analytics send has no reader to tell.
  }
}

// Every key the SDK writes: its state under ph_, its consent marker under
// __ph_opt_in_out_. Persistence is localStorage only, so it sets no cookie.
const POSTHOG_KEY_PREFIXES = ['ph_', '__ph_'];

function isPostHogKey(key: string): boolean {
  return POSTHOG_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function clearStore(store: Storage): void {
  const keys: string[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key && isPostHogKey(key)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
}

/** Stops PostHog in this page and deletes everything it stored in this browser. */
export function withdrawPostHog(): void {
  if (typeof window === 'undefined') return;
  if (client && !sdkWithdrawn) {
    sdkWithdrawn = true;
    try {
      client.opt_out_capturing();
      client.reset(true);
    } catch {
      // The storage sweep below is what the withdrawal rests on.
    }
  }
  // Removing a key that is not there fires no storage event, so a sweep that
  // finds nothing is silent in other tabs.
  for (const store of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      clearStore(store());
    } catch {
      // Storage can be blocked; then PostHog could not have written to it.
    }
  }
}

/**
 * Applies the current analytics choice to PostHog. A grant does nothing by
 * itself: PostHog loads with the first event the first-party ingest accepts.
 */
export function syncPostHogConsent(): void {
  if (!consentGranted()) withdrawPostHog();
}

// Only a change to the consent record, or a clear of all storage (key null),
// can change the answer; PostHog's own keys must not re-run the sync.
function onStorage(event: StorageEvent): void {
  if (event.key === null || event.key === COOKIE_CONSENT_STORAGE_KEY) syncPostHogConsent();
}

let watching = false;

/**
 * Applies the current choice now, which also deletes keys left from an earlier
 * grant, and again whenever it changes in this tab or another. Registered once
 * per page, from the always-mounted consent gate and from the product-event
 * path, so a withdrawal reaches PostHog's storage on every page.
 */
export function watchPostHogConsent(): void {
  if (typeof window === 'undefined') return;
  syncPostHogConsent();
  if (watching) return;
  watching = true;
  window.addEventListener(COOKIE_CONSENT_UPDATED_EVENT, syncPostHogConsent);
  window.addEventListener('storage', onStorage);
}

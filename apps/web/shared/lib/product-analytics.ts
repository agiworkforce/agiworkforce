import {
  PRODUCT_ANALYTICS_INGEST_PATH,
  createProductAnalyticsEmitter,
  type ProductAnalyticsEmitter,
  type ProductAnalyticsEvent,
  type ProductAnalyticsEventName,
  type ProductAnalyticsOutcome,
  type ProductAnalyticsProperties,
} from '@agiworkforce/types';

import { addCsrfHeaders } from '@/lib/client/csrf';
import {
  isAnalyticsAllowed,
  readCookiePreferences,
  reconcileCookieConsentWithAccount,
} from '@shared/lib/cookie-consent';
import {
  forwardProductEventsToPostHog,
  watchPostHogConsent,
  withdrawPostHog,
} from '@shared/lib/posthog-analytics';

const FLUSH_INTERVAL_MS = 15_000;

type IngestOutcome = 'recorded' | 'withheld' | 'unknown';

/**
 * The server reads the account's consent and the workspace policy, which this
 * browser cannot, so its answer decides whether anything else may receive the
 * batch: only a batch it stored in full is forwarded, and an explicit refusal
 * also withdraws PostHog here, as a withdrawal made elsewhere would.
 */
function ingestOutcome(body: unknown, sent: number): IngestOutcome {
  if (typeof body !== 'object' || body === null) return 'unknown';
  const { accepted, consent } = body as { accepted?: unknown; consent?: unknown };
  if (consent === 'withheld') return 'withheld';
  return consent === 'granted' && accepted === sent ? 'recorded' : 'unknown';
}

async function postEvents(events: readonly ProductAnalyticsEvent[]): Promise<IngestOutcome> {
  const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
  const response = await fetch(PRODUCT_ANALYTICS_INGEST_PATH, {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    keepalive: true,
    body: JSON.stringify({ events }),
  });
  if (!response.ok) return 'unknown';
  return ingestOutcome(await response.json().catch(() => null), events.length);
}

function createEmitter(): ProductAnalyticsEmitter {
  return createProductAnalyticsEmitter({
    surface: 'web',
    isAllowed: () => isAnalyticsAllowed(readCookiePreferences()),
    send: async (events) => {
      // An analytics post is never worth an error a reader sees, and the
      // events it carried are not worth retrying into a second one.
      const outcome = await postEvents(events).catch((): IngestOutcome => 'unknown');
      if (outcome === 'recorded') await forwardProductEventsToPostHog(events);
      if (outcome === 'withheld') {
        withdrawPostHog();
        // Google Analytics follows this browser's own record, so that has to learn of it too.
        await reconcileCookieConsentWithAccount();
      }
    },
  });
}

let emitter: ProductAnalyticsEmitter | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function getEmitter(): ProductAnalyticsEmitter {
  emitter ??= createEmitter();
  if (!timer && typeof window !== 'undefined') {
    timer = setInterval(() => void emitter?.flush(), FLUSH_INTERVAL_MS);
    watchPostHogConsent();
    window.addEventListener('pagehide', () => void emitter?.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void emitter?.flush();
    });
  }
  return emitter;
}

export function trackProductEvent(
  name: ProductAnalyticsEventName,
  input?: { outcome?: ProductAnalyticsOutcome; properties?: ProductAnalyticsProperties },
): void {
  if (typeof window === 'undefined') return;
  getEmitter().track(name, input);
}

export function flushProductEvents(): Promise<void> {
  return emitter ? emitter.flush() : Promise.resolve();
}

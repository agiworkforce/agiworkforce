import { gunzipSync } from 'node:zlib';

import { act, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PRODUCT_ANALYTICS_INGEST_PATH } from '@agiworkforce/types';

type CsrfModule = typeof import('@/lib/client/csrf');
type LegalConstantsModule = typeof import('@/lib/legal-constants');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));

// The cookie notice that names PostHog must be dated after the last one that
// did not; the tests run under such a date unless one says otherwise.
const cookieNotice = vi.hoisted(() => ({ date: '2026-12-05' }));

vi.mock('@/lib/legal-constants', async (importOriginal) => {
  const actual = await importOriginal<LegalConstantsModule>();
  return {
    ...actual,
    FIRST_COOKIE_NOTICE_WITH_POSTHOG: '2026-12-05',
    POLICY_LAST_UPDATED: {
      ...actual.POLICY_LAST_UPDATED,
      get cookies() {
        return cookieNotice.date;
      },
    },
  };
});

const POSTHOG_HOST = 'https://us.i.posthog.com';
const SECRET = 'confidential-prompt-text';

interface OutgoingRequest {
  readonly url: string;
  readonly body: string;
}

let ingestBodies: unknown[];
let posthogRequests: OutgoingRequest[];
let otherRequests: string[];
let windowListeners: [string, EventListenerOrEventListenerObject][];
let posthogStatus: number;
let ingestAnswer: Record<string, unknown> | ((sent: number) => Record<string, unknown>);
let beaconSpy: ReturnType<typeof vi.fn>;
let xhrSpy: ReturnType<typeof vi.spyOn>;
let storageWrites: string[];
let cookieWrites: string[];
const cookieDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!;

// The keys the /cookies device-storage table names for PostHog.
const DISCLOSED_POSTHOG_KEYS = [
  /^ph_.+_posthog$/u,
  /^__ph_opt_in_out_.+$/u,
  /^ph_.+_(window_id|primary_window_exists|session_registered_properties)$/u,
  /^__mplssupport__$/u,
  /^__support__$/u,
];

async function bodyText(url: string, body: BodyInit | null | undefined): Promise<string> {
  if (body === null || body === undefined) return '';
  let bytes: Uint8Array;
  if (typeof body === 'string') {
    if (!url.includes('compression=gzip')) return body;
    bytes = new TextEncoder().encode(body);
  } else if (body instanceof Blob) {
    bytes = new Uint8Array(await body.arrayBuffer());
  } else if (body instanceof ArrayBuffer) {
    bytes = new Uint8Array(body);
  } else if (ArrayBuffer.isView(body)) {
    bytes = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  } else {
    return String(body);
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return gunzipSync(bytes).toString('utf8');
  return new TextDecoder().decode(bytes);
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function isPostHogRequest(url: string): boolean {
  if (!URL.canParse(url)) return false;
  return new URL(url).origin === new URL(POSTHOG_HOST).origin;
}

function stubNetwork(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (isPostHogRequest(url)) {
        posthogRequests.push({ url, body: await bodyText(url, init?.body) });
        return new Response(JSON.stringify({ status: 1 }), { status: posthogStatus });
      }
      if (url !== PRODUCT_ANALYTICS_INGEST_PATH) {
        otherRequests.push(url);
        return new Response(null, { status: 404 });
      }
      const sent = (JSON.parse(String(init?.body)) as { events: unknown[] }).events;
      ingestBodies.push(sent);
      const answer = typeof ingestAnswer === 'function' ? ingestAnswer(sent.length) : ingestAnswer;
      return new Response(JSON.stringify(answer), { status: 202 });
    }),
  );
  beaconSpy = vi.fn(() => true);
  Object.defineProperty(window.navigator, 'sendBeacon', { value: beaconSpy, configurable: true });
  xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => undefined);
  storageWrites = [];
  cookieWrites = [];
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    storageWrites.push(key);
    setItem.call(this, key, value);
  });
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => cookieDescriptor.get!.call(document) as string,
    set: (value: string) => {
      cookieWrites.push(value);
      cookieDescriptor.set!.call(document, value);
    },
  });
}

function postHogStorageKeys(): string[] {
  const keys: string[] = [];
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key && (key.startsWith('ph_') || key.startsWith('__ph_'))) keys.push(key);
    }
  }
  return keys;
}

async function loadModules() {
  const consent = await import('@shared/lib/cookie-consent');
  const analytics = await import('@shared/lib/product-analytics');
  return { consent, analytics };
}

async function settle(): Promise<void> {
  for (let round = 0; round < 20; round += 1) {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
    else await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function capturedEvents(): Record<string, unknown>[] {
  return posthogRequests.flatMap((request) => {
    const parsed = JSON.parse(request.body) as { batch?: unknown } | unknown[];
    if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
    const batch = (parsed as { batch?: unknown }).batch;
    return (Array.isArray(batch) ? batch : [parsed]) as Record<string, unknown>[];
  });
}

beforeEach(() => {
  vi.resetModules();
  windowListeners = [];
  const addEventListener = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (!listener) return;
      windowListeners.push([type, listener]);
      addEventListener(type, listener, options);
    },
  );
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', `/chat/session-${SECRET}?q=${SECRET}`);
  document.title = SECRET;
  ingestBodies = [];
  posthogRequests = [];
  otherRequests = [];
  posthogStatus = 200;
  cookieNotice.date = '2026-12-05';
  ingestAnswer = (sent) => ({ accepted: sent, rejected: 0, consent: 'granted' });
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test_project_key');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', POSTHOG_HOST);
  stubNetwork();
});

afterEach(() => {
  // Nothing in this path may reach any host but the first-party ingest and
  // PostHog's US ingestion.
  expect(otherRequests).toEqual([]);
  // Every request goes through fetch, where it is read; a beacon or XHR would
  // leave this path unseen.
  expect(beaconSpy).not.toHaveBeenCalled();
  expect(xhrSpy).not.toHaveBeenCalled();
  // Each test imports fresh modules but shares the window, so the listeners
  // a test's modules registered go with it and cannot answer the next test.
  for (const [type, listener] of windowListeners) window.removeEventListener(type, listener);
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (document as { cookie?: string }).cookie;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('PostHog through the product-analytics path', () => {
  it('loads nothing, sends nothing and stores nothing before analytics consent', async () => {
    const { analytics } = await loadModules();

    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();

    expect(ingestBodies).toEqual([]);
    expect(posthogRequests).toEqual([]);
    expect(beaconSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(postHogStorageKeys()).toEqual([]);
  });

  it('captures the accepted event after consent, under its route template', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);

    analytics.trackProductEvent('tool_call', {
      outcome: 'succeeded',
      properties: { toolName: 'web_search' },
    });
    await analytics.flushProductEvents();
    await settle();

    const events = capturedEvents();
    expect(events.map((event) => event['event'])).toEqual(['tool_call']);
    const properties = events[0]!['properties'] as Record<string, unknown>;
    expect(properties).toMatchObject({
      surface: 'web',
      outcome: 'succeeded',
      toolName: 'web_search',
      $pathname: '/chat/[sessionId]',
    });
    expect(posthogRequests.every((request) => isPostHogRequest(request.url))).toBe(true);
    expect(postHogStorageKeys().length).toBeGreaterThan(0);
  });

  it('sends PostHog nothing the first-party ingest did not record', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    ingestAnswer = { accepted: 0, consent: 'withheld' };

    analytics.trackProductEvent('generation_stopped');
    await analytics.flushProductEvents();
    await settle();

    expect(ingestBodies).toHaveLength(1);
    expect(posthogRequests).toEqual([]);
    expect(postHogStorageKeys()).toEqual([]);
  });

  it('withdraws PostHog when the account consent or workspace policy is withdrawn elsewhere', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();
    expect(capturedEvents()).toHaveLength(1);
    expect(postHogStorageKeys().length).toBeGreaterThan(0);

    ingestAnswer = { accepted: 0, consent: 'withheld' };
    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();

    expect(capturedEvents()).toHaveLength(1);
    expect(postHogStorageKeys()).toEqual([]);
    const { posthog } = await import('posthog-js/dist/module.slim.no-external');
    expect(posthog.is_capturing()).toBe(false);
  });

  it('carries no chat content, URL, title or referrer in anything it sends', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);

    analytics.trackProductEvent('file_processed', {
      outcome: 'failed',
      properties: {
        kind: 'pdf',
        prompt: SECRET,
        content: SECRET,
        fileName: `${SECRET}.pdf`,
      } as never,
    });
    await analytics.flushProductEvents();
    await settle();

    expect(capturedEvents()).toHaveLength(1);
    for (const request of posthogRequests) {
      expect(request.url).not.toContain(SECRET);
      expect(request.body).not.toContain(SECRET);
      expect(request.body).not.toContain('$referrer');
      expect(request.body).not.toContain('$set_once');
    }
  });

  it('opts out and clears PostHog storage when consent is withdrawn, and resumes on a new grant', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();
    expect(capturedEvents()).toHaveLength(1);
    expect(postHogStorageKeys().length).toBeGreaterThan(0);

    consent.writeCookiePreferences(consent.NECESSARY_ONLY_PREFERENCES);
    await settle();
    expect(postHogStorageKeys()).toEqual([]);

    // The SDK itself is opted out, not only the path that feeds it.
    const { posthog } = await import('posthog-js/dist/module.slim.no-external');
    expect(posthog.is_capturing()).toBe(false);
    posthog.capture('tool_call', { outcome: 'succeeded' });
    await settle();
    expect(capturedEvents()).toHaveLength(1);
    expect(postHogStorageKeys()).toEqual([]);

    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();
    expect(capturedEvents()).toHaveLength(1);

    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    analytics.trackProductEvent('generation_stopped');
    await analytics.flushProductEvents();
    await settle();
    const events = capturedEvents();
    expect(events.map((event) => event['event'])).toEqual([
      'response_regenerated',
      'generation_stopped',
    ]);
    // A new grant starts a new identifier, so nothing links it to the withdrawn one.
    const identifiers = events.map(
      (event) => (event['properties'] as Record<string, unknown>)['distinct_id'],
    );
    expect(identifiers[0]).toEqual(expect.any(String));
    expect(identifiers[1]).toEqual(expect.any(String));
    expect(identifiers[1]).not.toBe(identifiers[0]);
  });

  it('writes only the storage keys the /cookies table names, and no cookie', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    analytics.trackProductEvent('tool_call', { outcome: 'failed' });
    await analytics.flushProductEvents();
    await settle();
    consent.writeCookiePreferences(consent.NECESSARY_ONLY_PREFERENCES);
    await settle();

    expect(capturedEvents()).toHaveLength(1);
    const undisclosed = [...new Set(storageWrites)].filter(
      (key) =>
        key !== consent.COOKIE_CONSENT_STORAGE_KEY &&
        !DISCLOSED_POSTHOG_KEYS.some((pattern) => pattern.test(key)),
    );
    expect(undisclosed).toEqual([]);
    expect(storageWrites.some((key) => key.startsWith('ph_'))).toBe(true);
    expect(cookieWrites).toEqual([]);
  });

  it('stays off when no project key is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '');
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);

    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();

    expect(ingestBodies).toHaveLength(1);
    expect(posthogRequests).toEqual([]);
    expect(postHogStorageKeys()).toEqual([]);
  });

  it('stays off under a cookie notice dated before the first one that names PostHog', async () => {
    cookieNotice.date = '2026-12-04';
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);

    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();

    expect(ingestBodies).toHaveLength(1);
    expect(posthogRequests).toEqual([]);
    expect(postHogStorageKeys()).toEqual([]);
  });

  it('stays off when the configured host is not US Cloud ingestion', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', 'https://eu.i.posthog.com');
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);

    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();

    expect(ingestBodies).toHaveLength(1);
    expect(posthogRequests).toEqual([]);
    expect(postHogStorageKeys()).toEqual([]);
    const { readPostHogSettings } = await import('@shared/lib/posthog-analytics');
    expect(readPostHogSettings()).toBeNull();
  });

  it('withdraws once, so storage events from other tabs do not make it write again', async () => {
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await settle();
    consent.writeCookiePreferences(consent.NECESSARY_ONLY_PREFERENCES);
    await settle();
    expect(postHogStorageKeys()).toEqual([]);

    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem');
    const writesBefore = storageWrites.length;
    // What another withdrawn tab's opt-out and reset look like from here.
    for (let round = 0; round < 5; round += 1) {
      window.dispatchEvent(
        new StorageEvent('storage', { key: consent.COOKIE_CONSENT_STORAGE_KEY }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: '__ph_opt_in_out_phc_test' }));
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    }
    await settle();

    expect(storageWrites.slice(writesBefore)).toEqual([]);
    expect(removeSpy).not.toHaveBeenCalled();
  });

  it('clears PostHog storage on a page that never sent an event, through the consent gate', async () => {
    const { consent } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    // Left by an earlier visit that captured an event.
    window.localStorage.setItem('ph_phc_test_project_key_posthog', '{"distinct_id":"old"}');
    window.localStorage.setItem('__ph_opt_in_out_phc_test_project_key', '1');

    const { AnalyticsConsentGate } = await import('@shared/components/AnalyticsConsentGate');
    render(createElement(AnalyticsConsentGate));
    await act(async () => {
      await settle();
    });
    expect(postHogStorageKeys().length).toBe(2);

    act(() => {
      consent.writeCookiePreferences(consent.NECESSARY_ONLY_PREFERENCES);
    });
    expect(postHogStorageKeys()).toEqual([]);
    expect(ingestBodies).toEqual([]);
    expect(posthogRequests).toEqual([]);
  });

  it('clears leftover PostHog storage on load when consent is not granted', async () => {
    window.localStorage.setItem('ph_phc_test_project_key_posthog', '{"distinct_id":"old"}');
    await loadModules();

    const { AnalyticsConsentGate } = await import('@shared/components/AnalyticsConsentGate');
    render(createElement(AnalyticsConsentGate));

    expect(postHogStorageKeys()).toEqual([]);
  });

  it('does not resend a failed capture after consent is withdrawn', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    posthogStatus = 500;
    const { consent, analytics } = await loadModules();
    consent.writeCookiePreferences(consent.ALL_ACCEPTED_PREFERENCES);
    analytics.trackProductEvent('response_regenerated');
    await analytics.flushProductEvents();
    await vi.waitFor(() => expect(posthogRequests).toHaveLength(1), { timeout: 5000 });

    consent.writeCookiePreferences(consent.NECESSARY_ONLY_PREFERENCES);
    posthogStatus = 200;
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    window.dispatchEvent(new Event('online'));
    await settle();

    expect(posthogRequests).toHaveLength(1);
    expect(postHogStorageKeys()).toEqual([]);
  });
});

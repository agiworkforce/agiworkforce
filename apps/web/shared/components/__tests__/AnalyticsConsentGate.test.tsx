import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NavigationModule = typeof import('next/navigation');
type ScriptModule = typeof import('next/script');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  usePathname: () => '/',
}));
vi.mock('next/script', async (importOriginal) => ({
  ...(await importOriginal<ScriptModule>()),
  default: ({ src }: { src?: string }) =>
    src ? <span data-testid="ga-script" data-src={src} /> : null,
}));

import { AnalyticsConsentGate } from '@shared/components/AnalyticsConsentGate';
import {
  ANALYTICS_CONSENT_PURPOSE,
  ALL_ACCEPTED_PREFERENCES,
  NECESSARY_ONLY_PREFERENCES,
  writeCookiePreferences,
} from '@shared/lib/cookie-consent';
import { flushProductEvents, trackProductEvent } from '@shared/lib/product-analytics';

const TRACKING_ID = 'G-TESTID0000';
const collectionStopped = () =>
  (window as unknown as Record<string, unknown>)[`ga-disable-${TRACKING_ID}`];

beforeEach(() => {
  window.localStorage.clear();
  document.cookie = '__client_uat=1700000000; path=/';
  document.cookie = '_ga=GA1.1.1; path=/';
  document.cookie = '_ga_TESTID0000=GS1.1.1; path=/';
  document.cookie = 'keep_me=1; path=/';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

describe('Google Analytics after analytics is turned off', () => {
  it('stops and deletes its cookies when the choice is withdrawn in this browser', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    const { queryByTestId } = render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);
    expect(queryByTestId('ga-script')).not.toBeNull();
    expect(document.cookie).toContain('_ga=');

    act(() => {
      writeCookiePreferences(NECESSARY_ONLY_PREFERENCES);
    });

    expect(queryByTestId('ga-script')).toBeNull();
    expect(collectionStopped()).toBe(true);
    expect(document.cookie).not.toContain('_ga');
    expect(document.cookie).toContain('keep_me=1');
  });

  it('stops when the server withholds product events for this account', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/consent' && init?.method !== 'POST') {
          return new Response(
            JSON.stringify({
              consents: [
                {
                  purpose: ANALYTICS_CONSENT_PURPOSE,
                  granted: true,
                  recordedAt: new Date().toISOString(),
                },
              ],
              withheldByWorkspace: [ANALYTICS_CONSENT_PURPOSE],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ accepted: 0, consent: 'withheld' }), { status: 200 });
      }),
    );
    writeCookiePreferences(ALL_ACCEPTED_PREFERENCES);
    const { queryByTestId } = render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);
    expect(collectionStopped()).toBe(false);

    await act(async () => {
      trackProductEvent('response_regenerated');
      await flushProductEvents();
    });

    await vi.waitFor(() => expect(collectionStopped()).toBe(true));
    expect(queryByTestId('ga-script')).toBeNull();
  });
});

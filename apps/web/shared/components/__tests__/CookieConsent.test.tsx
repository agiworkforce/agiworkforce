import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AnalyticsConsentGate } from '../AnalyticsConsentGate';
import { CookieConsent } from '../CookieConsent';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import {
  ALL_ACCEPTED_PREFERENCES,
  ANALYTICS_REQUIRES_CONSENT,
  COOKIE_CONSENT_OPEN_EVENT,
  COOKIE_CONSENT_STORAGE_KEY,
  NECESSARY_ONLY_PREFERENCES,
  buildCookieConsentRecord,
  isAnalyticsAllowed,
  parseCookiePreferences,
  readCookiePreferences,
  type CookiePreferences,
} from '@shared/lib/cookie-consent';

vi.mock('next/script', () => ({
  default: ({ src, id, children }: { src?: string; id?: string; children?: string }) =>
    src ? (
      <script data-testid="ga-script" src={src} defer />
    ) : (
      <script data-testid={id ?? 'ga-inline'}>{children}</script>
    ),
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const TRACKING_ID = 'G-TESTID0000';

function gaScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('[data-testid="ga-script"]'));
}

function collectionDisabled(): unknown {
  return (window as unknown as Record<string, unknown>)[`ga-disable-${TRACKING_ID}`];
}

function storeDecision(preferences: CookiePreferences): void {
  window.localStorage.setItem(
    COOKIE_CONSENT_STORAGE_KEY,
    JSON.stringify(buildCookieConsentRecord(preferences)),
  );
}

function setSignedInCookie(signedIn: boolean): void {
  document.cookie = signedIn
    ? '__client_uat=1700000000; path=/'
    : '__client_uat=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
}

beforeEach(() => {
  delete window.agiHost;
  window.localStorage.clear();
  delete (window as unknown as Record<string, unknown>)[`ga-disable-${TRACKING_ID}`];
  setSignedInCookie(false);
});

afterEach(() => {
  delete window.agiHost;
  window.localStorage.clear();
  setSignedInCookie(false);
  document.documentElement.style.removeProperty('--agi-consent-inset');
});

const consentInset = () => document.documentElement.style.getPropertyValue('--agi-consent-inset');

describe('cookie-consent seam', () => {
  it('defaults to opt-in, so an undecided visitor gets no analytics', () => {
    expect(ANALYTICS_REQUIRES_CONSENT).toBe(true);
    expect(isAnalyticsAllowed(null)).toBe(false);
    expect(isAnalyticsAllowed(NECESSARY_ONLY_PREFERENCES)).toBe(false);
    expect(isAnalyticsAllowed(ALL_ACCEPTED_PREFERENCES)).toBe(true);
  });

  it('treats unreadable or malformed storage as undecided, never as consent', () => {
    expect(parseCookiePreferences(null)).toBeNull();
    expect(parseCookiePreferences('not json')).toBeNull();
    expect(parseCookiePreferences('{"analytics":"yes"}')).toBeNull();
    expect(parseCookiePreferences('{"analytics":true}')).toEqual({
      necessary: true,
      analytics: true,
    });
  });
});

describe('AnalyticsConsentGate', () => {
  it('inserts no gtag.js script when nothing is stored', async () => {
    render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);

    await waitFor(() => expect(gaScripts()).toHaveLength(0));
  });

  it('inserts no gtag.js script when the user chose necessary-only', async () => {
    storeDecision(NECESSARY_ONLY_PREFERENCES);

    render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);

    await waitFor(() => expect(gaScripts()).toHaveLength(0));
  });

  it('loads gtag.js for the configured measurement id once analytics is allowed', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);

    render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);

    await waitFor(() => expect(gaScripts()).toHaveLength(1));
    expect(gaScripts()[0]?.getAttribute('src')).toBe(
      `https://www.googletagmanager.com/gtag/js?id=${TRACKING_ID}`,
    );
  });

  it('turns collection off for a gtag.js that already loaded, not just the tags', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);

    render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);
    await waitFor(() => expect(collectionDisabled()).toBe(false));

    storeDecision(NECESSARY_ONLY_PREFERENCES);
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: COOKIE_CONSENT_STORAGE_KEY }));
    });

    await waitFor(() => expect(collectionDisabled()).toBe(true));
    expect(gaScripts()).toHaveLength(0);
  });
});

describe('CookieConsent banner drives the gate', () => {
  it('keeps the website banner out of Desktop without assuming analytics consent', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      window.agiHost = hostBridgeStub();
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull();
      expect(readCookiePreferences()).toBeNull();
      expect(gaScripts()).toHaveLength(0);
      expect(consentInset()).toBe('');
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { key: COOKIE_CONSENT_STORAGE_KEY }));
      });
      expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull();
      await act(async () => {
        window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT));
      });
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Analytics cookies' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
      expect(gaScripts()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opting in loads GA without a reload; opting back out unmounts it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );

      expect(gaScripts()).toHaveLength(0);

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      const allow = await screen.findByRole('button', { name: 'Allow analytics' });

      await act(async () => {
        fireEvent.click(allow);
      });

      await waitFor(() => expect(gaScripts()).toHaveLength(1));
      expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });

      await act(async () => {
        window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT));
      });
      const analyticsSwitch = await screen.findByRole('switch', { name: 'Analytics cookies' });
      await act(async () => {
        fireEvent.click(analyticsSwitch);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
      });

      await waitFor(() => expect(gaScripts()).toHaveLength(0));
      expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers exactly three actions, privacy-preserving default first', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });

      const banner = screen.getByRole('region', { name: 'Cookie consent' });
      expect(within(banner).getByRole('heading', { name: 'Cookies on this site' })).toBeTruthy();

      const buttons = within(banner).getAllByRole('button');
      expect(
        buttons.map((button) => button.textContent?.trim() || button.getAttribute('aria-label')),
      ).toEqual([
        'Necessary only',
        'Allow analytics',
        'Customise',
        'Close and reject non-essential cookies',
      ]);
      expect(buttons.map((button) => button.getAttribute('data-variant'))).toEqual([
        'primary',
        'secondary',
        'secondary',
        null,
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('becomes one compact row on a short screen and never clips the policy link', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });

      const banner = screen.getByRole('region', { name: 'Cookie consent' });
      const card = banner.querySelector('[data-cookie-card]');
      expect(card).toHaveClass('short:flex', 'short:max-w-none', 'short:items-center');
      expect(banner.querySelector('[data-cookie-actions]')).toHaveClass('short:flex-nowrap');
      const link = within(banner).getByRole('link', { name: 'Cookie policy' });
      expect(link.closest('p')?.className).not.toMatch(/line-clamp|truncate/);
      expect(link.closest('p')?.textContent).toMatch(/opt-in\. We set no advertising cookies\./);
    } finally {
      vi.useRealTimers();
    }
  });

  it('"Necessary only" records a real decision and keeps analytics off', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      const necessaryOnly = await screen.findByRole('button', { name: 'Necessary only' });
      await act(async () => {
        fireEvent.click(necessaryOnly);
      });

      expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
      await waitFor(() => expect(gaScripts()).toHaveLength(0));
      expect(screen.queryByRole('button', { name: 'Necessary only' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is actually mounted by the root layout, and GA4 only through the gate', () => {
    const webRoot = resolve(__dirname, '../../..');
    const layout = readFileSync(join(webRoot, 'app/layout.tsx'), 'utf8');
    expect(layout).toMatch(/<CookieConsent\s*\/>/);
    expect(layout).toMatch(/<AnalyticsConsentGate\b/);
    expect(layout).not.toMatch(/<GoogleAnalytics\b/);

    const GATE = 'shared/components/AnalyticsConsentGate.tsx';
    const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'e2e', 'coverage', 'test-results']);
    const offenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        if (SKIP_DIRS.has(entry) || entry.startsWith('.')) continue;
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.endsWith('.tsx')) continue;
        const relative = full.slice(webRoot.length + 1);
        if (relative === GATE || relative.includes('__tests__')) continue;
        if (/<GoogleAnalytics\b/.test(readFileSync(full, 'utf8'))) offenders.push(relative);
      }
    };
    walk(webRoot);

    expect(offenders, 'GoogleAnalytics must only be mounted by AnalyticsConsentGate').toEqual([]);
  });

  it('closing records necessary-only rather than leaving the visitor undecided', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      const close = await screen.findByRole('button', {
        name: 'Close and reject non-essential cookies',
      });
      await act(async () => {
        fireEvent.click(close);
      });

      expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
      await waitFor(() => expect(gaScripts()).toHaveLength(0));
      expect(screen.queryByRole('button', { name: 'Allow analytics' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  // Dismissing used to write nothing at all, so the banner came back on every
  // reload and covered the composer again each time.
  it('stays gone on the next visit after the banner was closed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const first = render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: 'Close and reject non-essential cookies' }),
        );
      });
      first.unmount();

      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(2000);
      });

      expect(screen.queryByRole('button', { name: 'Allow analytics' })).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Close and reject non-essential cookies' }),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  // Scrolling pages (sign-in, public pages) reserve room under their last
  // controls from `--agi-consent-inset` while the banner is up. The app shells
  // ignore it: on the owner's 2026-12-04 decision the card floats over them.
  it('publishes its height while up and releases it once answered', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      expect(consentInset(), 'nothing to clear before the banner appears').toBe('');

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      expect(consentInset(), 'the shells need a height to end at while it is up').not.toBe('');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Necessary only' }));
      });

      await waitFor(() =>
        expect(consentInset(), 'an answered banner must give the space back').toBe(''),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  // The banner used to sample points under itself with elementsFromPoint and
  // scroll the page by whatever it found there, which fired on any ordinary
  // in-flow content (a pricing card's CTA button, a hero eyebrow) and threw
  // the visitor down the page on mount with no interaction from them.
  it('never scrolls the page when it appears over page content', async () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      await screen.findByRole('region', { name: 'Cookie consent' });

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(scrollBy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      scrollBy.mockRestore();
    }
  });

  it('does not re-prompt a visitor who already decided', async () => {
    storeDecision(NECESSARY_ONLY_PREFERENCES);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });

      expect(screen.queryByRole('button', { name: 'Allow analytics' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not interrupt a signed-in visitor with a current decision', async () => {
    setSignedInCookie(true);
    storeDecision(NECESSARY_ONLY_PREFERENCES);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });

      expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-prompts a signed-in visitor whose consent predates the notice', async () => {
    setSignedInCookie(true);
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify({
        ...buildCookieConsentRecord(ALL_ACCEPTED_PREFERENCES),
        noticeVersion: 'cookies:1999-01-01+privacy:1999-01-01',
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });

      expect(await screen.findByRole('region', { name: 'Cookie consent' })).toBeTruthy();
      expect(gaScripts()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes an undecided tab after the visitor answers the notice in another tab', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      expect(await screen.findByRole('region', { name: 'Cookie consent' })).toBeTruthy();

      storeDecision(NECESSARY_ONLY_PREFERENCES);
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { key: COOKIE_CONSENT_STORAGE_KEY }));
      });

      expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not open after the delay if another tab answered first', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      storeDecision(NECESSARY_ONLY_PREFERENCES);

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });

      expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens after the prompt delay for an undecided visitor', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });

      expect(await screen.findByRole('region', { name: 'Cookie consent' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps asking when an undecided visitor signs in while the banner is up', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { rerender } = render(<CookieConsent />);

      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      expect(await screen.findByRole('region', { name: 'Cookie consent' })).toBeTruthy();

      setSignedInCookie(true);
      rerender(<CookieConsent />);

      expect(await screen.findByRole('region', { name: 'Cookie consent' })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('still opens from the explicit /cookies preferences control for a signed-in visitor', async () => {
    setSignedInCookie(true);
    render(<CookieConsent />);

    await act(async () => {
      window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT));
    });

    expect(await screen.findByRole('switch', { name: 'Analytics cookies' })).toBeTruthy();
  });

  it('re-prompts, and keeps analytics off, when the stored consent predates the notice', async () => {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify({
        ...buildCookieConsentRecord(ALL_ACCEPTED_PREFERENCES),
        noticeVersion: 'cookies:1999-01-01+privacy:1999-01-01',
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );

      await act(async () => {
        vi.advanceTimersByTime(2000);
      });

      expect(await screen.findByRole('button', { name: 'Allow analytics' })).toBeTruthy();
      expect(gaScripts()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('cookie consent under a browser opt-out signal', () => {
  function optOut(value: unknown): void {
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value });
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  });

  it('keeps Google Analytics unmounted although an acceptance is stored', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    optOut(true);

    render(<AnalyticsConsentGate trackingId={TRACKING_ID} />);

    await waitFor(() => expect(collectionDisabled()).toBe(true));
    expect(gaScripts()).toHaveLength(0);
  });

  it('does not ask again, because the browser has already answered', async () => {
    optOut(true);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      expect(screen.queryByRole('button', { name: 'Allow analytics' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the analytics switch off, locked, and says why', async () => {
    optOut(true);
    render(<CookieConsent />);

    await act(async () => {
      window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT));
    });

    const analytics = await screen.findByRole('switch', { name: 'Analytics cookies' });
    expect(analytics.getAttribute('aria-checked')).toBe('false');
    expect(analytics).toHaveProperty('disabled', true);
    expect(screen.getByText(/Global Privacy Control/i)).toBeTruthy();
  });

  it('leaves the switch usable when the browser sends nothing', async () => {
    optOut(false);
    render(<CookieConsent />);

    await act(async () => {
      window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_OPEN_EVENT));
    });

    const analytics = await screen.findByRole('switch', { name: 'Analytics cookies' });
    expect(analytics).toHaveProperty('disabled', false);
  });
});

describe('withdrawal when the local write fails', () => {
  it('keeps analytics off for the page, says so, and persists on retry', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      render(
        <>
          <CookieConsent />
          <AnalyticsConsentGate trackingId={TRACKING_ID} />
        </>,
      );
      await waitFor(() => expect(gaScripts().length).toBeGreaterThan(0));

      await act(async () => {
        window.dispatchEvent(new Event(COOKIE_CONSENT_OPEN_EVENT));
      });
      const dialog = await screen.findByRole('dialog');
      await act(async () => {
        fireEvent.click(within(dialog).getByRole('switch', { name: 'Analytics cookies' }));
      });
      await act(async () => {
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save preferences' }));
      });

      expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
      await waitFor(() => expect(gaScripts()).toHaveLength(0));
      expect(screen.getByRole('status').textContent).toContain('could not be saved');

      setItem.mockRestore();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }));
      });

      expect(screen.queryByRole('status')).toBeNull();
      expect(
        JSON.parse(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY) ?? '{}'),
      ).toMatchObject({
        analytics: false,
      });
    } finally {
      setItem.mockRestore();
    }
  });
});

describe('a choice already stored in this browser', () => {
  it('follows a later withdrawal from the account once the visitor is signed in', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    setSignedInCookie(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          consents: [
            {
              purpose: 'product_analytics',
              granted: false,
              recordedAt: new Date(Date.now() + 60_000).toISOString(),
            },
          ],
        }),
      ),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });

      await waitFor(() =>
        expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false }),
      );
      expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe('account lookup retry', () => {
  it('adopts the account decision when the session becomes ready after the first lookup', async () => {
    const fetchMock = vi.fn(async () =>
      setSignedInCookieResponse(document.cookie.includes('__client_uat=1700000000')),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<CookieConsent />);
      await act(async () => {
        vi.advanceTimersByTime(1200);
      });
      expect(await screen.findByRole('region', { name: 'Cookie consent' })).toBeTruthy();

      setSignedInCookie(true);
      await act(async () => {
        window.dispatchEvent(new Event('online'));
      });

      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull(),
      );
      expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

function setSignedInCookieResponse(signedIn: boolean): Response {
  const consents = signedIn
    ? [{ purpose: 'product_analytics', granted: true, recordedAt: new Date().toISOString() }]
    : [];
  return new Response(JSON.stringify({ consents }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

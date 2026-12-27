import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_ANALYTICS_NOTICE_VERSION } from '@agiworkforce/types';

vi.mock('next/script', () => ({
  default: ({ src, id, children }: { src?: string; id?: string; children?: string }) =>
    src ? (
      <script data-testid="ga-script" src={src} defer />
    ) : (
      <script data-testid={id ?? 'ga-inline'}>{children}</script>
    ),
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/privacy/requests' }));

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));

import { AnalyticsConsentGate } from '@shared/components/AnalyticsConsentGate';
import {
  ALL_ACCEPTED_PREFERENCES,
  COOKIE_CONSENT_STORAGE_KEY,
  buildCookieConsentRecord,
  readCookieConsentRecord,
  readCookiePreferences,
  type CookiePreferences,
} from '@shared/lib/cookie-consent';
import { CONSENT_PURPOSES, findConsentPurpose } from '@/lib/consent-purposes';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { ConsentCentre } from '../requests/ConsentCentre';

const TRACKING_ID = 'G-TESTID0000';
const ANALYTICS_PURPOSE = 'product_analytics';
const PRODUCT_UPDATES_PURPOSE = 'product_updates';

function gaScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('[data-testid="ga-script"]'));
}

function storeDecision(preferences: CookiePreferences): void {
  window.localStorage.setItem(
    COOKIE_CONSENT_STORAGE_KEY,
    JSON.stringify(buildCookieConsentRecord(preferences)),
  );
}

function analyticsDisabledFlag(): unknown {
  return (window as unknown as Record<string, unknown>)[`ga-disable-${TRACKING_ID}`];
}

interface StoredConsent {
  purpose: string;
  granted: boolean;
  noticeVersion?: string;
}

function recordedNotice(purpose: string): string {
  return purpose === ANALYTICS_PURPOSE
    ? PRODUCT_ANALYTICS_NOTICE_VERSION
    : POLICY_LAST_UPDATED.privacy;
}

function stubConsentApi(initial: StoredConsent[], withheldByWorkspace: string[] = []) {
  const consents = new Map(
    initial.map((entry) => [
      entry.purpose,
      {
        granted: entry.granted,
        noticeVersion: entry.noticeVersion ?? recordedNotice(entry.purpose),
      },
    ]),
  );
  const posted: Array<{ purpose: string; granted: boolean }> = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/consent' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as {
        decisions: Array<{ purpose: string; granted: boolean }>;
      };
      for (const decision of body.decisions) {
        consents.set(decision.purpose, {
          granted: decision.granted,
          noticeVersion: recordedNotice(decision.purpose),
        });
        posted.push(decision);
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url === '/api/consent') {
      return new Response(
        JSON.stringify({
          noticeVersion: POLICY_LAST_UPDATED.privacy,
          purposes: CONSENT_PURPOSES,
          consents: [...consents.entries()].map(([purpose, { granted, noticeVersion }]) => ({
            purpose,
            granted,
            noticeVersion,
            surface: 'web-consent-centre',
            recordedAt: '2026-09-01T00:00:00.000Z',
          })),
          withheldByWorkspace,
        }),
        { status: 200 },
      );
    }
    throw new Error(`unexpected fetch ${url}`);
  });

  vi.stubGlobal('fetch', fetchMock);
  return { posted, fetchMock };
}

function productUpdatesRow(): HTMLElement {
  const row = screen
    .getByText(findConsentPurpose(PRODUCT_UPDATES_PURPOSE)?.description ?? '')
    .closest<HTMLElement>('td, li, div');
  if (!row) throw new Error('product updates consent row not found');
  return row;
}

function productUpdatesButton(): HTMLButtonElement {
  const button = productUpdatesRow().querySelector('button');
  if (!button) throw new Error('product updates consent button not found');
  return button;
}

function analyticsButton(): HTMLElement {
  const purpose = CONSENT_PURPOSES.find((entry) => entry.id === ANALYTICS_PURPOSE);
  const row = screen.getByText(purpose?.description ?? '').closest('td, li, div');
  if (!row) throw new Error('analytics consent row not found');
  const button = row.querySelector('button');
  if (!button) throw new Error('analytics consent button not found');
  return button;
}

beforeEach(() => {
  window.localStorage.clear();
  delete (window as unknown as Record<string, unknown>)[`ga-disable-${TRACKING_ID}`];
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('consent centre analytics withdrawal reaches the analytics gate', () => {
  it('stops analytics in the same open tab when consent is withdrawn', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    const { posted } = stubConsentApi([{ purpose: ANALYTICS_PURPOSE, granted: true }]);

    render(
      <>
        <ConsentCentre optedOutBySignal={false} />
        <AnalyticsConsentGate trackingId={TRACKING_ID} />
      </>,
    );

    await waitFor(() => expect(gaScripts()).toHaveLength(1));

    await act(async () => {
      fireEvent.click(analyticsButton());
    });

    await waitFor(() => expect(gaScripts()).toHaveLength(0));
    expect(posted).toContainEqual({ purpose: ANALYTICS_PURPOSE, granted: false });
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: false });
    expect(analyticsDisabledFlag()).toBe(true);
  });

  it('stops analytics for a workspace block without storing it as the person’s own answer', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    stubConsentApi([{ purpose: ANALYTICS_PURPOSE, granted: true }], [ANALYTICS_PURPOSE]);

    render(<ConsentCentre optedOutBySignal={false} />);

    await waitFor(() => expect(readCookiePreferences()?.analytics).toBe(false));
    expect(readCookieConsentRecord()).toMatchObject({ withheldByWorkspace: true });
    expect(readCookieConsentRecord()).not.toHaveProperty('onAccount');
  });

  it('does not turn analytics on in this browser from an account grant older than the cookie notice', async () => {
    stubConsentApi([{ purpose: ANALYTICS_PURPOSE, granted: true }]);

    render(
      <>
        <ConsentCentre optedOutBySignal={false} />
        <AnalyticsConsentGate trackingId={TRACKING_ID} />
      </>,
    );

    await waitFor(() => expect(analyticsButton().textContent).toBe('Withdraw consent'));
    expect(readCookiePreferences()).toBeNull();
    expect(gaScripts()).toHaveLength(0);
  });

  it('shows a grant from before the analytics notice as not given and asks again', async () => {
    const { posted } = stubConsentApi([
      { purpose: ANALYTICS_PURPOSE, granted: true, noticeVersion: '2026-09-29' },
    ]);

    render(<ConsentCentre optedOutBySignal={false} />);

    await waitFor(() => expect(screen.getByText(/Not given; confirm to turn on/u)).toBeTruthy());
    expect(screen.queryByText(/Consent given/u)).toBeNull();
    expect(analyticsButton().textContent).toBe('Give consent');

    await act(async () => {
      fireEvent.click(analyticsButton());
    });

    expect(posted).toContainEqual({ purpose: ANALYTICS_PURPOSE, granted: true });
    await waitFor(() => expect(analyticsButton().textContent).toBe('Withdraw consent'));
  });

  it('turns analytics back on in the same tab when consent is given again', async () => {
    stubConsentApi([{ purpose: ANALYTICS_PURPOSE, granted: false }]);

    render(
      <>
        <ConsentCentre optedOutBySignal={false} />
        <AnalyticsConsentGate trackingId={TRACKING_ID} />
      </>,
    );

    await waitFor(() => expect(screen.getAllByRole('button').length).toBeGreaterThan(0));
    expect(gaScripts()).toHaveLength(0);

    await act(async () => {
      fireEvent.click(analyticsButton());
    });

    await waitFor(() => expect(gaScripts()).toHaveLength(1));
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
    expect(analyticsDisabledFlag()).toBe(false);
  });

  it('reconciles a browser that still allows analytics with an account that withdrew it', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    stubConsentApi([{ purpose: ANALYTICS_PURPOSE, granted: false }]);

    render(
      <>
        <ConsentCentre optedOutBySignal={false} />
        <AnalyticsConsentGate trackingId={TRACKING_ID} />
      </>,
    );

    await waitFor(() => expect(readCookiePreferences()?.analytics).toBe(false));
    await waitFor(() => expect(gaScripts()).toHaveLength(0));
  });

  it('leaves the analytics preference alone when another purpose changes', async () => {
    storeDecision(ALL_ACCEPTED_PREFERENCES);
    stubConsentApi([
      { purpose: ANALYTICS_PURPOSE, granted: true },
      { purpose: 'product_updates', granted: true },
    ]);

    render(
      <>
        <ConsentCentre optedOutBySignal={false} />
        <AnalyticsConsentGate trackingId={TRACKING_ID} />
      </>,
    );

    await waitFor(() => expect(gaScripts()).toHaveLength(1));

    const updates = CONSENT_PURPOSES.find((entry) => entry.id === 'product_updates');
    const row = screen.getByText(updates?.description ?? '').closest('td, li, div');
    const button = row?.querySelector('button');
    if (!button) throw new Error('product updates consent button not found');

    await act(async () => {
      fireEvent.click(button);
    });

    await waitFor(() => expect(gaScripts()).toHaveLength(1));
    expect(readCookiePreferences()).toEqual({ necessary: true, analytics: true });
  });
});

describe('consent centre under a browser opt-out signal', () => {
  it('shows a non-essential purpose as refused and will not let the browser grant it', async () => {
    stubConsentApi([]);

    render(<ConsentCentre optedOutBySignal={true} />);

    await waitFor(() => expect(analyticsButton()).toBeTruthy());
    expect(analyticsButton()).toHaveProperty('disabled', true);
    expect(screen.getAllByText(/sending Global Privacy Control/i).length).toBeGreaterThan(0);
  });

  it('still lets a recorded consent be withdrawn, which agrees with the signal', async () => {
    const { posted } = stubConsentApi([{ purpose: ANALYTICS_PURPOSE, granted: true }]);

    render(<ConsentCentre optedOutBySignal={true} />);

    await waitFor(() => expect(analyticsButton()).toBeTruthy());
    expect(analyticsButton()).toHaveProperty('disabled', false);

    await act(async () => {
      fireEvent.click(analyticsButton());
    });

    expect(posted).toContainEqual({ purpose: ANALYTICS_PURPOSE, granted: false });
  });

  it('leaves every purpose grantable when no signal reached the page', async () => {
    stubConsentApi([]);

    render(<ConsentCentre optedOutBySignal={false} />);

    await waitFor(() => expect(analyticsButton()).toBeTruthy());
    expect(analyticsButton()).toHaveProperty('disabled', false);
    expect(screen.queryByText(/sending Global Privacy Control/i)).toBeNull();
  });
});

describe('product updates agreed on a waitlist form, seen from the consent centre', () => {
  it('shows the grant and withdraws it as a new refusal against the current notice', async () => {
    const { posted, fetchMock } = stubConsentApi([
      { purpose: PRODUCT_UPDATES_PURPOSE, granted: true },
    ]);

    render(<ConsentCentre optedOutBySignal={false} />);

    await waitFor(() => expect(productUpdatesButton()).toHaveTextContent('Withdraw consent'));
    expect(productUpdatesRow()).toHaveTextContent(
      `Consent given on 2026-09-01, against notice revision ${POLICY_LAST_UPDATED.privacy}.`,
    );

    await act(async () => {
      fireEvent.click(productUpdatesButton());
    });

    await waitFor(() => expect(productUpdatesButton()).toHaveTextContent('Give consent'));
    expect(posted).toEqual([{ purpose: PRODUCT_UPDATES_PURPOSE, granted: false }]);
    const write = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(write?.[1]?.body))).toEqual({
      decisions: [{ purpose: PRODUCT_UPDATES_PURPOSE, granted: false }],
      surface: 'web-consent-centre',
      noticeVersion: POLICY_LAST_UPDATED.privacy,
    });
    expect(productUpdatesRow()).toHaveTextContent('Withdrawn on 2026-09-01');
    expect(screen.getByRole('status')).toHaveTextContent('Withdrawal recorded.');
  });

  it('tells an account that was never asked apart from one that refused', async () => {
    stubConsentApi([]);

    render(<ConsentCentre optedOutBySignal={false} />);

    await waitFor(() => expect(productUpdatesButton()).toHaveTextContent('Give consent'));
    expect(productUpdatesRow()).toHaveTextContent(
      'Never asked. No decision is on record, which is not the same as a refusal.',
    );
  });
});

describe('the rights page reads the request signal', () => {
  it('passes what the request carried into the consent centre', () => {
    const page = readFileSync(join(resolve(__dirname, '..'), 'requests/page.tsx'), 'utf8');
    expect(page).toMatch(/readGlobalPrivacyControlHeader\(await headers\(\)\)/);
    expect(page).toMatch(/<ConsentCentre optedOutBySignal=\{optedOutBySignal\} \/>/);
  });
});

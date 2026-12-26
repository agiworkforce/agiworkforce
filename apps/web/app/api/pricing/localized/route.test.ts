import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mockGetLocalizedPricingCatalog = vi.fn();

vi.mock('@/lib/server/localized-pricing-service', () => ({
  getLocalizedPricingCatalog: (...args: unknown[]) => mockGetLocalizedPricingCatalog(...args),
}));

const checkoutChargesEnabled = vi.hoisted(() => vi.fn());
vi.mock('@/lib/billing/checkout-switch', () => ({ checkoutChargesEnabled }));

import { GET } from './route';

describe('GET /api/pricing/localized', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkoutChargesEnabled.mockResolvedValue(false);
    mockGetLocalizedPricingCatalog.mockResolvedValue({
      country: 'IN',
      requestedCurrency: 'inr',
      plans: {},
    });
  });

  it('uses the trusted deployment country header', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/pricing/localized', {
        headers: { 'x-vercel-ip-country': 'IN' },
      }),
    );

    expect(mockGetLocalizedPricingCatalog).toHaveBeenCalledWith('IN');
    expect(response.status).toBe(200);
    expect(response.headers.get('vary')).toContain('X-Vercel-IP-Country');
    await expect(response.json()).resolves.toMatchObject({ country: 'IN' });
  });

  it.each([true, false])('says whether the server takes a checkout: %j', async (open) => {
    checkoutChargesEnabled.mockResolvedValue(open);

    const response = await GET(new NextRequest('http://localhost/api/pricing/localized'));

    await expect(response.json()).resolves.toMatchObject({ checkoutOpen: open });
  });

  it('lets a change of the switch reach a visitor within two minutes', async () => {
    const response = await GET(new NextRequest('http://localhost/api/pricing/localized'));

    const caching = response.headers.get('cache-control') ?? '';
    const seconds = [...caching.matchAll(/(?:s-maxage|stale-while-revalidate)=(\d+)/g)].map(
      (match) => Number(match[1]),
    );
    expect(seconds).toHaveLength(2);
    expect(seconds.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(120);
  });

  it('still answers the prices, with checkout closed, when the switch cannot be read in time', async () => {
    vi.useFakeTimers();
    checkoutChargesEnabled.mockReturnValue(new Promise(() => undefined));
    try {
      const pending = GET(new NextRequest('http://localhost/api/pricing/localized'));
      await vi.advanceTimersByTimeAsync(2_000);
      const response = await pending;

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({ checkoutOpen: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to US pricing when geolocation is unavailable locally', async () => {
    await GET(new NextRequest('http://localhost/api/pricing/localized'));

    expect(mockGetLocalizedPricingCatalog).toHaveBeenCalledWith('US');
  });
});

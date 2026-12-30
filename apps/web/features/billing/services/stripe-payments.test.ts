import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: vi.fn(async () => 'token') }));
vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: vi.fn(async (headers) => headers) }));

import { finishBrowserHandoff } from '@/features/desktop-host/lib/browser-handoff';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import {
  AgeConfirmationRequiredError,
  UpgradeAccessRequiredError,
  ageConfirmationHref,
  fetchSavedPaymentMethods,
  openBillingPortal,
  previewUpgrade,
  startPlanCheckout,
  startTopUpCheckout,
  upgradePlanMidCycle,
  UpgradeQuoteStaleError,
  upgradeToPremiumPlan,
  upgradeToUltraPlan,
} from './stripe-payments';

describe('stripe payments', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: '' },
    });
  });

  it('reports a failed payment method read instead of answering that none is on file', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: { message: 'Billing is temporarily unavailable.' } }),
    } as Response);

    await expect(fetchSavedPaymentMethods()).rejects.toThrow('Billing is temporarily unavailable.');
  });

  it('still answers an empty list when the account really has no payment method', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ payment_methods: [] }),
    } as Response);

    await expect(fetchSavedPaymentMethods()).resolves.toEqual([]);
  });

  it('starts Ultra checkout with the canonical tier id', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.example/ultra' }),
    } as Response);

    await upgradeToUltraPlan();

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      plan: 'ultra',
      billingInterval: 'monthly',
    });
  });

  it('names a checkout refused for missing upgrade access, so the caller can offer the waitlist', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: {
          code: 'waitlist_access_required',
          message: 'Paid upgrades open in stages. Join the waitlist or enter an access code.',
        },
      }),
    } as Response);

    const refusal = upgradeToPremiumPlan();

    await expect(refusal).rejects.toBeInstanceOf(UpgradeAccessRequiredError);
    await expect(refusal).rejects.toThrow(
      'Paid upgrades open in stages. Join the waitlist or enter an access code.',
    );
  });

  it('names a checkout refused for an unconfirmed age, so the caller can send the buyer to confirm it', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: { code: 'age_confirmation_required', message: 'Confirm your age to continue.' },
      }),
    } as Response);

    await expect(upgradeToPremiumPlan()).rejects.toBeInstanceOf(AgeConfirmationRequiredError);
    expect(ageConfirmationHref('/pricing?seats=3#pricing-team-title')).toBe(
      '/login/complete?redirectTo=%2Fpricing%3Fseats%3D3%23pricing-team-title',
    );
  });

  it('answers a gateway timeout with a message that says nothing was charged', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 504,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    } as unknown as Response);

    await expect(upgradeToPremiumPlan()).rejects.toThrow('Nothing was charged');
  });

  it('keeps any other checkout refusal a plain error', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { code: 'forbidden', message: 'Checkout is not allowed.' } }),
    } as Response);

    const refusal = upgradeToPremiumPlan();

    await expect(refusal).rejects.toThrow('Checkout is not allowed.');
    await expect(refusal).rejects.not.toBeInstanceOf(UpgradeAccessRequiredError);
  });

  it('sends a fresh checkout idempotency key with every plan checkout', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.example/ultra' }),
    } as Response);

    await upgradeToUltraPlan();
    await upgradeToUltraPlan();

    const keys = fetchMock.mock.calls.map(
      (call) => (call[1]?.headers as Record<string, string>)['Idempotency-Key'],
    );
    expect(fetchMock.mock.calls.every((call) => call[0] === '/api/checkout')).toBe(true);
    expect(keys).toHaveLength(2);
    for (const key of keys) expect(key).toMatch(/^agi\.checkout\.web\.[0-9a-f-]{36}$/);
    expect(new Set(keys).size).toBe(2);
  });

  it('never lets the browser choose the charged currency', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.example/basic' }),
    } as Response);

    await upgradeToPremiumPlan();

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      plan: 'premium',
      billingInterval: 'monthly',
    });
  });

  it('returns the server-signed preview token with the displayed prorated amount', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        amountDueNowCents: 10_042,
        currency: 'usd',
        previewToken: 'signed-preview-token',
        recurringAmountCents: 20_000,
        recurringCurrency: 'usd',
        recurringTaxBehavior: 'exclusive',
      }),
    } as Response);

    // charge is null when the server sends no breakdown, so the dialog falls
    // back to stating the total on its own rather than rendering an empty receipt.
    await expect(previewUpgrade({ plan: 'ultra' })).resolves.toEqual({
      amountDueNowCents: 10_042,
      currency: 'usd',
      previewToken: 'signed-preview-token',
      recurring: { amountCents: 20_000, currency: 'usd', taxBehavior: 'exclusive' },
      charge: null,
      promotion: null,
      grandfatheredNotice: null,
    });
  });

  it.each(['subscription_pending_cancellation', 'scheduled_change_pending'])(
    'keeps the reason when the plan has to be settled in Billing first (%s)',
    async (code) => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ error: { code, message: 'Settle it in Billing.' } }),
      } as Response);

      await expect(previewUpgrade({ plan: 'ultra' })).rejects.toMatchObject({
        name: 'PlanChangeBlockedError',
        message: 'Settle it in Billing.',
      });
      await expect(
        upgradePlanMidCycle({ plan: 'ultra', previewToken: 'token' }),
      ).rejects.toMatchObject({ name: 'PlanChangeBlockedError' });
    },
  );

  it('sends a promotion code with the preview and returns the discount the server applied', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        amountDueNowCents: 1_500,
        currency: 'usd',
        previewToken: 'signed-preview-token',
        recurringAmountCents: 2_000,
        recurringCurrency: 'usd',
        recurringTaxBehavior: 'exclusive',
        promotion: { code: 'SPRING', percentOff: 25, duration: 'once' },
      }),
    } as Response);

    const result = await previewUpgrade({ plan: 'premium', promotionCode: 'SPRING' });

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      plan: 'premium',
      promotionCode: 'SPRING',
    });
    expect(result.promotion).toEqual({
      code: 'SPRING',
      percentOff: 25,
      amountOffCents: null,
      currency: null,
      duration: 'once',
      durationInMonths: null,
    });
  });

  it('passes through the itemized charge so the dialog can show a receipt', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        amountDueNowCents: 11_819,
        currency: 'usd',
        previewToken: 'signed-preview-token',
        recurringAmountCents: 20_000,
        recurringCurrency: 'usd',
        recurringTaxBehavior: 'exclusive',
        charge: {
          lineItems: [
            { description: 'Max plan - 20x', amountCents: 20_000 },
            { description: 'Unused time on Max plan - 5x', amountCents: -8_913 },
          ],
          subtotalCents: 11_087,
          taxCents: 732,
          totalDueTodayCents: 11_819,
          renewsAt: '2026-03-26T00:00:00.000Z',
        },
      }),
    } as Response);

    const result = await previewUpgrade({ plan: 'ultra' });
    expect(result.charge?.totalDueTodayCents).toBe(11_819);
    expect(result.charge?.lineItems).toHaveLength(2);
  });

  it('carries the renewal price in the currency and tax treatment the server selected', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        amountDueNowCents: 450_000,
        currency: 'inr',
        previewToken: 'signed-preview-token',
        recurringAmountCents: 999_900,
        recurringCurrency: 'inr',
        recurringTaxBehavior: 'inclusive',
      }),
    } as Response);

    const result = await previewUpgrade({ plan: 'max' });

    expect(result.recurring).toEqual({
      amountCents: 999_900,
      currency: 'inr',
      taxBehavior: 'inclusive',
    });
  });

  it('refuses a preview without authoritative renewal terms instead of assuming USD', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        amountDueNowCents: 450_000,
        currency: 'inr',
        previewToken: 'signed-preview-token',
        recurringAmountCents: 999_900,
      }),
    } as Response);

    await expect(previewUpgrade({ plan: 'max' })).rejects.toThrow(
      'Upgrade preview returned an unexpected response.',
    );
  });

  it('surfaces a typed checkout fallback when the stored subscription is stale', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        error: {
          code: 'checkout_required',
          message: 'Start a new checkout to continue.',
        },
        checkout: {
          amountDueNowCents: 20_000,
          currency: 'usd',
        },
      }),
    } as Response);

    await expect(previewUpgrade({ plan: 'ultra' })).rejects.toMatchObject({
      name: 'CheckoutRequiredError',
      amountDueNowCents: 20_000,
      currency: 'usd',
    });
  });

  it('starts the requested checkout fallback without browser-supplied identity data', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.example/ultra' }),
    } as Response);

    await startPlanCheckout({ plan: 'ultra', billingInterval: 'monthly' });

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      plan: 'ultra',
      billingInterval: 'monthly',
    });
    expect(window.location.href).toBe('https://checkout.example/ultra');
  });

  it('says the page went to checkout when it runs in a browser', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.example/pro' }),
    } as Response);

    await expect(startPlanCheckout({ plan: 'premium' })).resolves.toBe('navigated');
  });

  describe('in the desktop shell', () => {
    const openExternal = vi.fn(async () => undefined);

    beforeEach(() => {
      openExternal.mockClear();
      window.agiHost = hostBridgeStub({ openExternal });
    });

    afterEach(() => {
      finishBrowserHandoff();
      delete window.agiHost;
    });

    it('opens checkout in the browser on purpose and leaves this page where it is', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ url: 'https://checkout.example/pro' }),
      } as Response);

      await expect(startPlanCheckout({ plan: 'premium' })).resolves.toBe('handed-off');

      expect(openExternal).toHaveBeenCalledWith('https://checkout.example/pro');
      expect(window.location.href).toBe('');
    });

    it('names the page the person is on as the way back from the portal', async () => {
      Object.assign(window.location, {
        pathname: '/chat/abc',
        search: '',
        hash: '#settings/billing',
      });
      const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ url: 'https://billing.example/session' }),
      } as Response);

      await openBillingPortal(undefined, 'cancel');

      const portalCall = fetchSpy.mock.calls.find(([url]) => String(url) === '/api/portal');
      expect(JSON.parse(String(portalCall?.[1]?.body))).toEqual({
        returnPath: '/chat/abc#settings/billing',
        flow: 'cancel',
      });
    });

    it('tells an upgrade whose agreed price is gone apart from one that failed', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({
          error: {
            code: 'upgrade_quote_stale',
            message: 'The price changed. Nothing was charged.',
          },
        }),
      } as Response);

      await expect(
        upgradePlanMidCycle({ plan: 'max', previewToken: 'signed-preview-token' }),
      ).rejects.toBeInstanceOf(UpgradeQuoteStaleError);
    });

    it('sends the portal and a top-up to the browser the same way', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ url: 'https://billing.example/session' }),
      } as Response);

      await expect(openBillingPortal()).resolves.toBe('handed-off');
      await expect(startTopUpCheckout(10)).resolves.toBe('handed-off');

      expect(openExternal).toHaveBeenCalledTimes(2);
      expect(window.location.href).toBe('');
    });

    it('sends an upgrade payment that needs confirmation to the browser and keeps this page', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        status: 402,
        json: async () => ({
          paymentActionRequired: true,
          paymentUrl: 'https://invoice.stripe.com/i/acct_test/test_invoice',
        }),
      } as Response);

      await expect(
        upgradePlanMidCycle({ plan: 'max', previewToken: 'signed-preview-token' }),
      ).resolves.toEqual({ activation: 'payment_handed_off', handoff: 'handed-off' });
      expect(openExternal).toHaveBeenCalledWith(
        'https://invoice.stripe.com/i/acct_test/test_invoice',
      );
      expect(window.location.href).toBe('');
    });
  });

  it('starts a top-up checkout with only the selected whole-dollar amount', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.example/top-up' }),
    } as Response);

    await startTopUpCheckout(20);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/billing/top-up',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ amountUsd: 20 });
    expect(window.location.href).toBe('https://checkout.example/top-up');
  });

  it('hands an upgrade payment that needs confirmation to Stripe’s hosted invoice page, with no on-page Stripe.js', async () => {
    // Stripe.js frames cannot load under this app's Cross-Origin-Embedder-Policy, so an on-page
    // confirmation never settled and the order page sat on "Subscribing…" (seen 2026-12-13).
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 402,
      json: async () => ({
        paymentActionRequired: true,
        paymentUrl: 'https://invoice.stripe.com/i/acct_test/test_invoice',
        clientSecret: 'pi_upgrade_secret',
      }),
    } as Response);

    await expect(
      upgradePlanMidCycle({ plan: 'max', previewToken: 'signed-preview-token' }),
    ).resolves.toEqual({ activation: 'payment_handed_off', handoff: 'navigated' });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      previewToken: 'signed-preview-token',
    });
    expect(window.location.href).toBe('https://invoice.stripe.com/i/acct_test/test_invoice');
  });

  it('says the plan is unchanged when a payment needs confirmation but no safe payment page came back', async () => {
    for (const paymentUrl of [undefined, 'http://invoice.example/plain', 'javascript:alert(1)']) {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        status: 402,
        json: async () => ({ paymentActionRequired: true, paymentUrl }),
      } as Response);

      await expect(
        upgradePlanMidCycle({ plan: 'max', previewToken: 'signed-preview-token' }),
      ).rejects.toThrow('Your current plan is unchanged');
      expect(window.location.href).toBe('');
    }
  });
});

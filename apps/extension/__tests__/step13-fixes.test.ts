/**
 * Step 13, behaviour only: what a save does while the blocked-sites list is damaged, how a tab's frames
 * are asked, what makes a page a payment page, a site tool's name, the default submit button of Enter,
 * and what Full access asks. Each test runs the real function; none reads source text.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE_ALLOWLIST_STORAGE_KEY } from '../src/background/policy';
import { saveApprovedSites } from '../src/features/options/allowlist-save';
import { USER_SITE_BLOCKLIST_STORAGE_KEY } from '../src/features/site-policy/userBlocklist';
import { everyFrameAddress } from '../src/features/computer-use/blockedFrames';
import { detectPaymentSignals } from '../src/features/computer-use/paymentSignal';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import { actionNeedsApproval } from '../src/features/computer-use/askBeforeActing';

function memory(initial: Record<string, unknown>) {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    get: vi.fn(async (keys: string | string[]) => {
      const names = typeof keys === 'string' ? [keys] : keys;
      return Object.fromEntries(
        names.filter((name) => name in data).map((name) => [name, data[name]]),
      );
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(data, items);
    }),
  };
}

describe('E32: withdrawing an approval works while the blocked-sites list is damaged', () => {
  const damaged = { [USER_SITE_BLOCKLIST_STORAGE_KEY]: 'not a list' };

  it('writes the shorter list and leaves the block list alone', async () => {
    const storage = memory({
      ...damaged,
      [SITE_ALLOWLIST_STORAGE_KEY]: ['https://news.example.org', 'https://shop.example.com'],
    });
    await saveApprovedSites(['https://shop.example.com'], storage);
    expect(storage.data[SITE_ALLOWLIST_STORAGE_KEY]).toEqual(['https://shop.example.com']);
    expect(storage.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toBe('not a list');
  });

  it('still refuses to approve anything new, and says the list is damaged and how to reset it', async () => {
    const storage = memory({ ...damaged, [SITE_ALLOWLIST_STORAGE_KEY]: [] });
    await expect(saveApprovedSites(['https://shop.example.com'], storage)).rejects.toThrow(
      /Reset blocked sites/,
    );
    expect(storage.data[SITE_ALLOWLIST_STORAGE_KEY]).toEqual([]);
  });

  it('lifts a block only for a host this save adds', async () => {
    const storage = memory({
      [USER_SITE_BLOCKLIST_STORAGE_KEY]: ['bank.example', 'shop.example.com'],
      [SITE_ALLOWLIST_STORAGE_KEY]: ['https://news.example.org'],
    });
    await saveApprovedSites(['https://news.example.org', 'https://shop.example.com'], storage);
    expect(storage.data[USER_SITE_BLOCKLIST_STORAGE_KEY]).toEqual(['bank.example']);
  });
});

describe('E29 and E30: asking a tab’s frames where they are', () => {
  type Scripting = { executeScript: ReturnType<typeof vi.fn> };
  const install = (scripting: Scripting, tabUrl = 'https://news.example.com/') => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      scripting,
      tabs: { get: vi.fn(async () => ({ id: 7, url: tabUrl })) },
    };
  };

  afterEach(() => vi.useRealTimers());

  it('is complete on a Chrome error page: there is nothing to ask, and nothing is hidden', async () => {
    install(
      {
        executeScript: vi.fn(async () =>
          Promise.reject(new Error('Frame with ID 0 is showing error page')),
        ),
      },
      'chrome-error://chromewebdata/',
    );
    expect(await everyFrameAddress(7)).toEqual({ addresses: [], complete: true, errorPage: true });
  });

  it('is complete for the top frame’s error page by the main frame id, on an ordinary address', async () => {
    install({
      executeScript: vi.fn(async () =>
        Promise.reject(new Error('Frame with ID 0 is showing error page')),
      ),
    });
    expect((await everyFrameAddress(7)).complete).toBe(true);
  });

  it('is not complete for a sub-frame’s error page on a tab that is not on an error page', async () => {
    install({
      executeScript: vi.fn(async () =>
        Promise.reject(new Error('Frame with ID 7 is showing error page')),
      ),
    });
    expect(await everyFrameAddress(7, { knownFrames: 3 })).toEqual({
      addresses: [],
      complete: false,
    });
  });

  it('is incomplete when a frame cannot be asked for another reason', async () => {
    install({
      executeScript: vi.fn(async () => Promise.reject(new Error('Cannot access contents'))),
    });
    expect((await everyFrameAddress(7)).complete).toBe(false);
  });

  it('asks without waiting for frames to load, and gives up on a frame that never answers', async () => {
    vi.useFakeTimers();
    const executeScript = vi.fn(() => new Promise(() => undefined));
    install({ executeScript });
    const answer = everyFrameAddress(7, { timeoutMs: 1500 });
    await vi.advanceTimersByTimeAsync(1600);
    expect(await answer).toEqual({ addresses: [], complete: false });
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ injectImmediately: true }),
    );
  });

  it('stops waiting when the step is stopped', async () => {
    install({ executeScript: vi.fn(() => new Promise(() => undefined)) });
    const controller = new AbortController();
    const answer = everyFrameAddress(7, { signal: controller.signal, timeoutMs: 60_000 });
    controller.abort();
    expect((await answer).complete).toBe(false);
  });

  it('is incomplete when fewer frames answer than the page’s own frame tree holds', async () => {
    install({
      executeScript: vi.fn(async () => [{ frameId: 0, result: 'https://news.example.com/' }]),
    });
    expect((await everyFrameAddress(7, { knownFrames: 3 })).complete).toBe(false);
    expect((await everyFrameAddress(7, { knownFrames: 1 })).complete).toBe(true);
  });
});

describe('E5 and E16: what makes a page a payment page, by its structure', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // The address and the inline style of a real Stripe Card Element frame: a 1px width that is stretched
  // by min-width, and a controller id in the fragment that names the same controller as the metrics frame.
  const REAL_CARD_FRAME =
    '<iframe name="__privateStripeFrame1234" src="https://js.stripe.com/v3/elements-inner-card-4a1b2c3d.html#wait=false&controllerId=__privateStripeController1" title="Secure card payment input frame" style="border: none !important; margin: 0px !important; padding: 0px !important; width: 1px !important; min-width: 100% !important; overflow: hidden !important; display: block !important; user-select: none !important; height: 19.2px;"></iframe>';

  it('counts a real Stripe card frame, with its controller id and its stretched 1px width', () => {
    document.body.innerHTML = `<form>${REAL_CARD_FRAME}</form>`;
    expect(detectPaymentSignals(document)).toBe('payment');
  });

  it('counts the Payment Element as well', () => {
    document.body.innerHTML =
      '<iframe name="__privateStripeFrame9" src="https://js.stripe.com/v3/elements-inner-payment-aabbcc.html#controllerId=__privateStripeController2" title="Secure payment input frame"></iframe>';
    expect(detectPaymentSignals(document)).toBe('payment');
  });

  it('does not count the metrics controller, however it is drawn', () => {
    document.body.innerHTML =
      '<iframe name="__privateStripeMetricsController0" src="https://js.stripe.com/v3/m-outer-3437aaddcdf6922d623e172c2d6f9278.html#url=https%3A%2F%2Fexample.org&title=Pay&referrer=&muid=a&sid=b&version=6&preview=false&__shared_params__[version]=v3" aria-hidden="true" style="display: none !important"></iframe>';
    expect(detectPaymentSignals(document)).toBe('none');
  });

  // Stripe's Express Checkout button and its payment-method messaging ("Pay in 4 with Klarna") sit on
  // product pages and take no card; their real addresses carry the same controller id as a card frame.
  it.each([
    [
      'the Express Checkout frame',
      'https://js.stripe.com/v3/elements-inner-express-checkout-0d3b1f7c.html#wait=false&componentName=expressCheckout&controllerId=__privateStripeController4711',
    ],
    [
      'the payment-method messaging frame',
      'https://js.stripe.com/v3/elements-inner-payment-method-messaging-5fa0c2d1.html#componentName=paymentMethodMessaging&controllerId=__privateStripeController4712',
    ],
    [
      'the older express frame',
      'https://js.stripe.com/v3/elements-inner-expresscheckout-0d3b1f7c.html#controllerId=__privateStripeController4711',
    ],
  ])('does not count %s', (_name, src) => {
    document.body.innerHTML = `<iframe name="__privateStripeFrame77" src="${src}" title="Secure payment button frame"></iframe>`;
    expect(detectPaymentSignals(document)).toBe('none');
  });

  it('still counts a card frame beside an express checkout frame', () => {
    document.body.innerHTML = `<iframe name="__privateStripeFrame77" src="https://js.stripe.com/v3/elements-inner-express-checkout-0d3b1f7c.html#controllerId=__privateStripeController4711"></iframe>${REAL_CARD_FRAME}`;
    expect(detectPaymentSignals(document)).toBe('payment');
  });

  // The names a page gives its fields are not a safe way to tell a payment card from a gift card: a
  // field named for a card number or an account number counts, hidden or not (step 12's matchers,
  // restored in step 14 because `creditCardNumber`, `card[number]` and the like are real payment
  // fields the anchored names missed). The over-asks this brings back are row text.
  it('counts a field named for a card number or an account number, whatever the card is for', () => {
    for (const markup of [
      '<form><input name="giftCardNumber"></form>',
      '<form><input name="loyaltyCardNumber"></form>',
      '<form><input name="accountNumber"></form>',
      '<form><input type="hidden" name="cardnumber"></form>',
      '<form><input name="creditCardNumber"><input name="creditCardCvv"></form>',
      '<form><input name="card[number]"><input name="card[cvc]"></form>',
    ]) {
      document.body.innerHTML = markup;
      expect(detectPaymentSignals(document), markup).toBe('payment');
    }
  });

  it('counts a card number that comes with its expiry and security code', () => {
    document.body.innerHTML =
      '<form><input name="cardnumber"><input name="exp-date"><input name="cvc"></form>';
    expect(detectPaymentSignals(document)).toBe('payment');
    document.body.innerHTML = '<form><input autocomplete="cc-number"></form>';
    expect(detectPaymentSignals(document)).toBe('payment');
  });

  it('counts an IBAN, a routing number and an account number', () => {
    for (const name of ['iban', 'routing-number', 'accountNumber']) {
      document.body.innerHTML = `<form><input name="${name}"></form>`;
      expect(detectPaymentSignals(document), name).toBe('payment');
    }
  });
});

describe('step 15 A: a card frame inside a hidden new-card section still counts', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    // A real page has layout: the root has a height, and a frame under a hidden section is drawn 0 by 0.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const tall = this === document.documentElement;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: tall ? 1024 : 0,
        height: tall ? 800 : 0,
        toJSON: () => ({}),
      } as DOMRect;
    });
  });

  it.each([
    [
      'a Braintree hosted-fields frame',
      '<section hidden><iframe src="https://assets.braintreegateway.com/web/3.97/html/hosted-fields-frame.min.html" name="braintree-hosted-field-number"></iframe></section>',
    ],
    [
      'an Adyen secured-fields frame',
      '<section hidden><iframe src="https://checkoutshopper-live.adyen.com/checkoutshopper/securedfields/1/html/securedFields.html" title="Iframe for secured card number"></iframe></section>',
    ],
    [
      'a frame that names itself a secure card frame',
      '<div style="display:none"><iframe src="https://pay.vendor.example/f" title="Secure card payment input frame"></iframe></div>',
    ],
  ])('counts %s', (_name, markup) => {
    document.body.innerHTML = markup;
    expect(detectPaymentSignals(document)).toBe('payment');
  });

  it('does not count a processor helper frame drawn out of sight, or one marked hidden itself', () => {
    for (const markup of [
      '<iframe src="https://assets.braintreegateway.com/web/3.97/html/device-collector.min.html" width="1" height="1"></iframe>',
      '<iframe src="https://m.stripe.network/inner.html" width="1" height="1"></iframe>',
      '<iframe hidden src="https://assets.braintreegateway.com/web/3.97/html/hosted-fields-frame.min.html"></iframe>',
      '<iframe aria-hidden="true" src="https://checkoutshopper-live.adyen.com/securedFields.html"></iframe>',
      '<iframe src="https://example.org/ad" width="1" height="1"></iframe>',
    ]) {
      document.body.innerHTML = markup;
      expect(detectPaymentSignals(document), markup).toBe('none');
    }
  });
});

describe('E3: a site tool is judged by its name and its fields before it is run', () => {
  const call = (name: string, extra: Record<string, unknown> = {}) =>
    approvalRequirement({
      toolName: 'call_site_tool',
      args: { name, arguments: {}, commits: 'none' },
      pageUrl: 'https://shop.example.com/p/1',
      ...extra,
    });

  it('hands over a tool that places an order or pays, by its name', () => {
    for (const name of ['place_order', 'checkout', 'buy_now', 'placeOrder', 'pay']) {
      expect(call(name), name).toEqual({ alwaysAsk: true, reason: 'purchase' });
    }
  });

  it('hands over a tool whose form holds a card or bank field, whatever it is called', () => {
    expect(
      call('finish', {
        activation: {
          url: null,
          kind: 'none',
          method: null,
          submitsForm: true,
          inDialog: false,
          holdsPayment: true,
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });

  it('keeps the generic card for an ordinary tool, and honours the model’s declaration', () => {
    expect(call('set_theme')).toEqual({ alwaysAsk: true, reason: 'site_tool' });
    expect(
      approvalRequirement({
        toolName: 'call_site_tool',
        args: { name: 'set_theme', arguments: {}, commits: 'money' },
        pageUrl: 'https://shop.example.com/p/1',
      }),
    ).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });
});

describe('E2: Enter presses the form’s default submit button, and that button is judged', () => {
  const enter = (submitter: string | null, page = 'https://shop.example.com/checkout/review') =>
    approvalRequirement({
      toolName: 'press_key',
      args: { key: 'Enter', commits: 'none' },
      pageUrl: page,
      targetSignature: 'input||text|discount_code|Discount code|Discount code',
      focusUnreadable: false,
      activation: {
        url: 'https://shop.example.com/checkout/place',
        kind: 'navigation',
        method: 'post',
        submitsForm: true,
        inDialog: false,
        holdsPayment: false,
        submitter,
      },
    });

  it('hands over an Enter whose default button is "Place order", though the field is a coupon box', () => {
    expect(enter('button||submit|place|Place order|Place order')).toEqual({
      alwaysAsk: true,
      reason: 'purchase',
    });
  });

  it('judges a default button of another language and a subscribing one the way a click on it is', () => {
    expect(
      enter('button||submit||Zahlungspflichtig bestellen|Zahlungspflichtig bestellen'),
    ).toEqual({
      alwaysAsk: true,
      reason: 'purchase',
    });
    expect(enter('button||submit||Subscribe|Subscribe', 'https://news.example.com/')).toEqual({
      alwaysAsk: true,
      reason: 'commitment',
    });
  });

  it('keeps a routine default button routine, and a coupon box with no purchase button as before', () => {
    expect(enter('button||submit||Apply coupon|Apply coupon')).toEqual({
      alwaysAsk: true,
      reason: 'publish',
    });
  });
});

describe('E24: Full access keeps asking for the always-ask steps Auto runs', () => {
  const ask = (
    mode: 'auto' | 'full',
    reason: Parameters<typeof actionNeedsApproval>[0]['reason'],
    crucial: boolean,
  ) =>
    actionNeedsApproval({
      alwaysAsk: true,
      reason,
      crucial,
      mode,
      allowedForTask: false,
      readsOnly: false,
      siteApproved: async () => true,
    });

  // No decision record names a dropdown choice, back, reload or a resize routine in Full access, and
  // E44 (2026-12-04) keeps the other approval modes' meaning, so step 14 put the exemption back.
  it.each(['selection', 'history_navigation', 'reload', 'window_resize'] as const)(
    '%s asks in Full access on an approved site and runs in Auto',
    async (reason) => {
      expect(await ask('auto', reason, false)).toBe(false);
      expect(await ask('full', reason, false)).toBe(true);
    },
  );

  it('asks for a crucial step in both', async () => {
    expect(await ask('auto', 'purchase', true)).toBe(true);
    expect(await ask('full', 'purchase', true)).toBe(true);
  });
});

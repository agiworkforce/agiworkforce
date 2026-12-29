/**
 * The ninth read, the parts that are not label words: what counts as a payment page, the frames of a
 * tab, downloads, the history search and the person's own unrelated downloads. The label rules are the
 * table in `commit-rule-matrix.test.ts`.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detectPaymentSignals } from '../src/features/computer-use/paymentSignal';
import {
  watchClickDownloads,
  type ClickDownloadApi,
} from '../src/features/computer-use/clickDownloadWatch';
import { searchBrowsingHistory } from '../src/features/computer-use/historySearch';
import {
  anySiteBlocked,
  everyFrameAddress,
  blockedFrameAmong,
} from '../src/features/computer-use/blockedFrames';
import { readUserSiteBlocklist } from '../src/features/site-policy/userBlocklist';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';
import { isCheckoutLikeAddress } from './fixtures/checkout-address';

describe('what makes a page a payment page', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is not a Stripe metrics frame, which a processor loads on every page for fraud detection', () => {
    document.body.innerHTML =
      '<iframe name="__privateStripeMetricsController0" src="https://js.stripe.com/v3/m-outer-3437aaddcdf6922d623e172c2d6f9278.html" aria-hidden="true" style="display:none"></iframe>' +
      '<iframe src="https://m.stripe.network/inner.html" aria-hidden="true" tabindex="-1" width="1" height="1"></iframe>';
    expect(detectPaymentSignals(document)).toBe('none');
  });

  it('is not an express-checkout button on a product page', () => {
    document.body.innerHTML =
      '<iframe src="https://js.stripe.com/v3/elements-inner-expresscheckout-0.html" title="Secure express checkout frame"></iframe>';
    expect(detectPaymentSignals(document)).toBe('none');
  });

  it('is a visible card-entry frame, and a card field, and one in a same-origin frame', () => {
    document.body.innerHTML =
      '<iframe src="https://js.stripe.com/v3/elements-inner-card-1.html" title="Secure card payment input frame"></iframe>';
    expect(detectPaymentSignals(document)).toBe('payment');
    document.body.innerHTML = '<form><input autocomplete="cc-number" name="cardnumber"></form>';
    expect(detectPaymentSignals(document)).toBe('payment');
    document.body.innerHTML = '<iframe id="inner"></iframe>';
    const inner = (document.getElementById('inner') as HTMLIFrameElement).contentDocument!;
    inner.body.innerHTML = '<form><input autocomplete="cc-number" name="cardnumber"></form>';
    expect(detectPaymentSignals(document)).toBe('payment');
  });
});

describe('what makes an address a checkout', () => {
  it.each([
    'https://shop.example.com/checkout',
    'https://shop.example.com/checkout/payment',
    'https://shop.example.de/kasse/uebersicht',
    'https://shop.example.com/cart',
    'https://shop.example.pl/koszyk/',
    'https://shop.example.id/keranjang',
    'https://shop.example.com/order/confirm',
    'https://shop.example.com/order/review/',
    'https://shop.example.com/order/confirmation',
    'https://shop.example.com/order/summary',
    'https://shop.example.com/order/submit?step=3',
    'https://shop.example.com/orders/confirm',
    'https://shop.example.com/checkout-page',
    'https://shop.example.com/checkoutpage/',
    'https://shop.example.com/onepagecheckout',
    'https://shop.example.com/one-page-checkout?step=2',
    'https://shop.example.com/shop/quick-checkout',
    'https://shop.example.com/guest_checkout',
  ])('%s is one', (url) => {
    expect(isCheckoutLikeAddress(url)).toBe(true);
  });

  it.each([
    'https://www.realestate.example/buy/in-sydney,+nsw/list-1',
    'https://docs.stripe.com/payments/accept-a-payment',
    'https://docs.stripe.com/billing/subscriptions/overview',
    'https://cloud.example.com/pricing/pay-as-you-go',
    'https://www.apple.example/shop/buy-iphone/iphone-16-pro',
    'https://app.example.com/settings/billing',
    'https://example.com/help/payments/how-to-pay',
    'https://shop.example.com/order/history',
    'https://shop.example.com/orders',
    'https://shop.example.com/orders/summary',
    'https://shop.example.com/orders/confirmed',
    'https://shop.example.com/orders/8123',
    'https://shop.example.com/account/orders/summary',
    'https://shop.example.com/blog-one-page-checkout-tips',
  ])('%s is not', (url) => {
    expect(isCheckoutLikeAddress(url)).toBe(false);
  });
});

describe('a button no word list names, on a step to confirm the order', () => {
  it.each(['/order/confirm', '/order/summary', '/onepagecheckout', '/checkout-page'])(
    'is left to the person on %s',
    (path) => {
      const decide = (pageUrl: string) =>
        approvalRequirement({
          toolName: 'click',
          args: { index: 1 },
          pageUrl,
          targetSignature: 'button||button||Go on|Go on',
        });
      expect(decide(`https://shop.example.com${path}`)).toEqual({
        alwaysAsk: true,
        reason: 'purchase',
      });
      expect(decide('https://shop.example.com/products')).toEqual({ alwaysAsk: false });
    },
  );
});

describe('every frame of a tab, asked where it is now', () => {
  it('lists the address each frame reports, cross-site frames included', async () => {
    const executeScript = vi.fn(async () => [
      { frameId: 0, result: 'https://news.example.com/article' },
      { frameId: 4, result: 'https://pay.blocked.example/form' },
      { frameId: 9, result: undefined },
    ]);
    (globalThis as unknown as { chrome: unknown }).chrome = { scripting: { executeScript } };
    const frames = await everyFrameAddress(7);
    expect(frames.addresses).toEqual([
      'https://news.example.com/article',
      'https://pay.blocked.example/form',
    ]);
    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 7, allFrames: true } }),
    );
  });

  it('says it is incomplete when a frame cannot be asked, and a blocked list makes that matter', async () => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      scripting: { executeScript: vi.fn(async () => Promise.reject(new Error('Cannot access'))) },
      storage: { local: { get: vi.fn(async () => ({ agi_site_blocklist: ['bank.example'] })) } },
    };
    expect((await everyFrameAddress(7)).complete).toBe(false);
    expect(await anySiteBlocked()).toBe(true);
    (
      globalThis as unknown as { chrome: { storage: { local: { get: unknown } } } }
    ).chrome.storage.local.get = vi.fn(async () => ({}));
    expect(await anySiteBlocked()).toBe(false);
  });

  it('finds a blocked address among them', async () => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: { local: { get: vi.fn(async () => ({ agi_site_blocklist: ['blocked.example'] })) } },
    };
    expect(
      await blockedFrameAmong(['https://ok.example/', 'https://pay.blocked.example/form']),
    ).toBe('https://pay.blocked.example/form');
  });
});

describe('the history search fails closed on a damaged block list', () => {
  it('is refused, with no entry returned, when the stored list is damaged (the real reader)', async () => {
    const search = vi.fn(async () => [
      { url: 'https://bank.example/statements', title: 'Statement', lastVisitTime: 1 },
    ]);
    for (const stored of [
      'bank.example',
      ['bank.example', 42],
      ['bank.example', '*'],
      { 0: 'bank.example' },
    ]) {
      const storage = {
        get: vi.fn(async () => ({ agi_site_blocklist: stored })),
        set: vi.fn(async () => undefined),
      };
      await expect(
        searchBrowsingHistory({ query: 'statement', days: 7 }, {
          search,
          sitePolicy: async () => ({}) as never,
          // What side_panel.ts passes: the strict reader over the stored value.
          blockedOrigins: () => readUserSiteBlocklist(storage, { failClosed: true }),
          now: () => 1,
        } as never),
      ).rejects.toThrow(/unavailable/);
    }
  });

  it('is answered, without the blocked host, when the list is readable', async () => {
    const search = vi.fn(async () => [
      { url: 'https://bank.example/statements', title: 'Statement', lastVisitTime: 1 },
      { url: 'https://news.example.com/statement', title: 'Statement', lastVisitTime: 1 },
    ]);
    const storage = {
      get: vi.fn(async () => ({ agi_site_blocklist: ['bank.example'] })),
      set: vi.fn(async () => undefined),
    };
    const found = await searchBrowsingHistory({ query: 'statement', days: 7 }, {
      search,
      sitePolicy: async () =>
        ({ admin: null, userAllowlist: ['https://news.example.com'] }) as never,
      blockedOrigins: () => readUserSiteBlocklist(storage, { failClosed: true }),
      now: () => 1,
    } as never);
    expect(JSON.stringify(found)).not.toContain('bank.example');
  });
});

function fakeDownloads() {
  type Created = (item: chrome.downloads.DownloadItem) => void;
  const created = new Set<Created>();
  const api: ClickDownloadApi & {
    cancel: ReturnType<typeof vi.fn>;
    removeFile: ReturnType<typeof vi.fn>;
  } = {
    onCreated: { addListener: (l) => created.add(l), removeListener: (l) => created.delete(l) },
    onChanged: { addListener: () => undefined, removeListener: () => undefined },
    search: vi.fn(async ({ id }) => [{ id, state: 'in_progress' }] as never),
    cancel: vi.fn(async () => undefined),
    removeFile: vi.fn(async () => undefined),
    erase: vi.fn(async () => []),
  };
  return {
    api,
    start: (item: Partial<chrome.downloads.DownloadItem> & { id: number }) =>
      created.forEach((listener) => listener(item as chrome.downloads.DownloadItem)),
  };
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 24; turn++) await Promise.resolve();
};

describe('the click download watch and the person’s own downloads', () => {
  const owner = () => Promise.resolve(['https://example.com/page']);

  it('leaves a download from an unlisted site alone: the allowlist is for what the assistant does', async () => {
    const downloads = fakeDownloads();
    const stopped = vi.fn();
    watchClickDownloads({
      ownerPageUrls: owner,
      // The person's block list and an explicit organisation denial only: not being on the assistant's
      // allowlist is not a block.
      allowed: async () => true,
      onForeignStopped: stopped,
      downloads: downloads.api,
    });
    downloads.start({
      id: 1,
      url: 'https://downloads.vendor-unlisted.example.org/setup.dmg',
      referrer: 'https://vendor-unlisted.example.org/download',
    });
    await settle();
    expect(downloads.api.cancel).not.toHaveBeenCalled();
    expect(stopped).not.toHaveBeenCalled();
  });

  it('stops a download with no referrer from a blocked site, deletes nothing, and tells the person', async () => {
    const downloads = fakeDownloads();
    const stopped = vi.fn();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: async (url) => !url.includes('blocked.example'),
      onForeignStopped: stopped,
      downloads: downloads.api,
    });
    downloads.start({ id: 2, url: 'https://files.blocked.example/a.zip', referrer: '' });
    await settle();
    expect(downloads.api.cancel).toHaveBeenCalledWith(2);
    expect(downloads.api.removeFile).not.toHaveBeenCalled();
    expect(stopped).toHaveBeenCalledWith('https://files.blocked.example/a.zip');
  });

  it('cancels, and never deletes, a download the task caused when the rule refuses it', async () => {
    const downloads = fakeDownloads();
    watchClickDownloads({
      ownerPageUrls: owner,
      allowed: async (url) => !url.includes('evil.test'),
      downloads: downloads.api,
    });
    downloads.start({
      id: 3,
      url: 'https://files.evil.test/a.zip',
      referrer: 'https://example.com/page',
    });
    await settle();
    expect(downloads.api.cancel).toHaveBeenCalledWith(3);
    expect(downloads.api.removeFile).not.toHaveBeenCalled();
  });
});

// On a console, buying seats can end on /admin/order/summary: an address does not say who buys there.
// An address that begins with /docs is documentation and is left out of the checkout rule.
describe('an order page under an office address, or under /docs behind a language folder', () => {
  it.each([
    'console.example.com/admin/order/summary',
    'console.example.com/en/admin/order/confirmation',
    'shop.example.com/en/docs/order/summary',
    'shop.example.com/admin/order/place',
    'shop.example.com/admin/order/summary/payment',
    'checkout.example.com/admin/order/summary',
  ])('%s asks before a press', (address) => {
    const decision = approvalRequirement({
      toolName: 'click',
      args: { index: 1 },
      pageUrl: `https://${address}`,
      targetSignature: 'button||button||Go on|Go on',
    });
    expect(decision.alwaysAsk).toBe(true);
  });
});

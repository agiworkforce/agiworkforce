/**
 * The fifth security pass and the live round after it: what makes a page a payment page, what stays
 * routine on a shop page, how much one identifier confirmation covers, and the tab row's icons.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import {
  approvalRequirement,
  type ActionActivation,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';
import {
  MAX_IDENTIFIERS_NAMED,
  identifierMemoryKey,
  planIdentifierConfirmation,
  type DescribedIdentifier,
} from '../src/features/side-panel/identifierConfirmations';
import { buildOtherTabsRow } from '../src/features/side-panel/otherTabs';

const SHOP = 'http://qa-fixtures-1209.com:8765/shop.html';
const CART = 'https://store.example.com/cart';
const CHECKOUT = 'https://store.example.com/checkouts/abc123/information';
const post: ActionActivation = {
  url: null,
  kind: 'none',
  method: 'post',
  submitsForm: true,
  inDialog: false,
};

function decide(
  pageUrl: string,
  signature: string,
  extra: Partial<ActionApprovalInput> = {},
  toolName: ActionApprovalInput['toolName'] = 'click',
) {
  const requirement = approvalRequirement({
    toolName,
    args: toolName === 'press_key' ? { key: 'Space' } : { index: 3 },
    pageUrl,
    targetSignature: signature,
    ...extra,
  });
  return {
    requirement,
    asks: asksInAutoMode(requirement),
    handedOver: requirement.reason === 'purchase',
  };
}

describe('U1: a product page with a wallet button and a subtotal is not a payment page', () => {
  // The page signal is what the page itself holds (a card or bank field, a processor frame); a wallet
  // button or a visible total does not set it, so none is passed here.
  const routine: Array<[string, string, Partial<ActionApprovalInput>]> = [
    ['Add to cart (a form post)', 'button||submit||Add to cart|Add to cart', { activation: post }],
    ['a quantity stepper', 'button||button||+|+', {}],
    ['Decrease quantity', 'button||button||Decrease quantity|Decrease quantity', {}],
    ['Apply coupon', 'button||submit||Apply coupon|Apply coupon', { activation: post }],
    ['Remove coupon', 'button||button||Remove coupon|Remove coupon', {}],
    ['View cart', 'a||link|||View cart|View cart', {}],
    ['Remove item', 'button||button||Remove item|Remove item', {}],
    ['a shipping option', 'button||button||Express shipping $9.99|Express shipping $9.99', {}],
  ];

  it.each(routine)('%s proceeds with no card', (_name, signature, extra) => {
    const { asks, handedOver } = decide(SHOP, signature, extra);
    expect(handedOver).toBe(false);
    expect(asks).toBe(false);
  });

  it('choosing a size in the select proceeds with no card in Auto', () => {
    const { asks, handedOver } = decide(SHOP, 'select||||Size|Size', {}, 'select_option');
    expect(handedOver).toBe(false);
    expect(asks).toBe(false);
  });

  it.each([
    ['Buy with Shop Pay', 'button||button||Buy with Shop Pay|Buy with Shop Pay'],
    ['Buy now', 'button||submit||Buy now|Buy now'],
    ['Apple Pay', 'button||button||Apple Pay|Apple Pay'],
    ['PayPal', 'button||button||PayPal|PayPal'],
    ['Pay now', 'button||button||Pay now|Pay now'],
  ])('%s is handed to the person by its own name, wherever it appears', (_name, signature) => {
    expect(decide(SHOP, signature).handedOver).toBe(true);
    expect(decide(CART, signature).handedOver).toBe(true);
    expect(decide(SHOP, signature, { activation: post }).handedOver).toBe(true);
  });

  it('judges every name: a "Buy now" button labelled "Add to cart" is not routine', () => {
    expect(decide(SHOP, 'button||submit||Add to cart|Add to cart|Buy now').handedOver).toBe(true);
  });
});

describe('U1: a cart page and a cart drawer', () => {
  it.each([
    'button||button||Remove item|Remove item',
    'button||button||Update cart|Update cart',
    'button||submit||Apply code|Apply code',
    'button||button||Increase quantity|Increase quantity',
    'a||link|||Continue shopping|Continue shopping',
    'button||button||Checkout|Checkout',
  ])('leaves "%s" alone on the cart address', (signature) => {
    const { asks, handedOver } = decide(CART, signature, { activation: post });
    expect(handedOver).toBe(false);
    expect(asks).toBe(false);
  });

  it('is the same in a drawer on a product page (a subtotal, no payment field)', () => {
    expect(decide(SHOP, 'button||button||Remove item|Remove item').asks).toBe(false);
    expect(decide(SHOP, 'button||button||Checkout|Checkout').asks).toBe(false);
  });
});

describe('U1: a checkout page', () => {
  it('lets "Continue to shipping" through: it does not charge', () => {
    const { asks, handedOver } = decide(
      CHECKOUT,
      'button||submit||Continue to shipping|Continue to shipping',
      { activation: post },
    );
    expect(handedOver).toBe(false);
    expect(asks).toBe(false);
  });

  it.each([
    'button||submit||Place order|Place order',
    'button||submit||Complete purchase|Complete purchase',
    'button||submit||Pay now|Pay now',
    'button||submit||Subscribe and pay|Subscribe and pay',
    'button||submit||Confirm payment|Confirm payment',
  ])('hands over "%s"', (signature) => {
    expect(decide(CHECKOUT, signature, { activation: post }).handedOver).toBe(true);
  });

  it('hands over a submit that nothing names, and one named in no routine word', () => {
    expect(decide(CHECKOUT, 'button||submit||||', { activation: post }).handedOver).toBe(true);
    expect(decide(CHECKOUT, 'button||submit||Weiter|Weiter', { activation: post }).handedOver).toBe(
      true,
    );
    expect(decide(CHECKOUT, 'button||button||Continue|Continue').handedOver).toBe(true);
  });

  it('holds a card field on any address to the same bar', () => {
    const page = 'https://qa-fixtures.example.com/form.html';
    expect(
      decide(page, 'button||submit||Place order|Place order', { pagePaymentSignal: true })
        .handedOver,
    ).toBe(true);
    expect(
      decide(page, 'button||button||Continue to payment|Continue to payment', {
        pagePaymentSignal: true,
      }).handedOver,
    ).toBe(false);
    expect(decide(page, 'button||button||Go|Go', { pagePaymentSignal: true }).handedOver).toBe(
      true,
    );
  });
});

describe('L4: on a payment page a link or a roleless click target is held to the same bar', () => {
  const payment = { pagePaymentSignal: true };

  it('hands over a link or a div that is not a routine word', () => {
    // A link on a checkout page is held to the same bar: following it can be how a script presses Pay.
    expect(decide(CHECKOUT, 'a||link|||Pay securely|Pay securely').handedOver).toBe(true);
    expect(decide(CHECKOUT, 'div||||Pay|Pay', payment).handedOver).toBe(true);
    expect(decide(CHECKOUT, 'span||||Complete order|Complete order', payment).handedOver).toBe(
      true,
    );
    expect(decide(CHECKOUT, 'div||||||', payment).handedOver).toBe(true);
    expect(decide(CHECKOUT, 'div|menuitem|||Finish|Finish', payment).handedOver).toBe(true);
  });

  it('leaves the usual links and fields alone', () => {
    expect(decide(CHECKOUT, 'a||link|||Return to cart|Return to cart').handedOver).toBe(false);
    expect(
      decide(CHECKOUT, 'a||link|||Terms of service|Terms of service', payment).handedOver,
    ).toBe(false);
    expect(decide(CHECKOUT, 'a||link|||Privacy policy|Privacy policy', payment).handedOver).toBe(
      false,
    );
    // A text field, a checkbox and a select do not charge.
    expect(decide(CHECKOUT, 'input||text|email|Email|Email', payment).handedOver).toBe(false);
    expect(
      decide(CHECKOUT, 'input||checkbox|same|Same address|Same address', payment).handedOver,
    ).toBe(false);
  });
});

describe('L1 and L2: what one identifier confirmation unlocks', () => {
  const field = (n: number, value = `user${n}`): DescribedIdentifier => ({
    key: `#f${n}`,
    label: `Field ${n}`,
    signature: `input||text|f${n}|Field ${n}`,
    value,
  });

  it('names every field it unlocks, up to a bound, and leaves the rest locked', () => {
    const many = Array.from({ length: MAX_IDENTIFIERS_NAMED + 3 }, (_, n) => field(n));
    const plan = planIdentifierConfirmation('https://x.example', many, new Set());
    expect(plan.asked).toHaveLength(MAX_IDENTIFIERS_NAMED);
    expect(plan.leftLocked).toHaveLength(3);
    // A field is either named on the card or locked: none is unlocked without being named.
    const named = new Set(plan.asked.map((entry) => entry.key));
    expect(plan.leftLocked.every((entry) => !named.has(entry.key))).toBe(true);
    // The card names more than the old four.
    expect(plan.asked.length).toBeGreaterThan(4);
  });

  it('asks again for the left-over fields on the next call', () => {
    const many = Array.from({ length: MAX_IDENTIFIERS_NAMED + 2 }, (_, n) => field(n));
    const remembered = new Set<string>();
    const first = planIdentifierConfirmation('https://x.example', many, remembered);
    for (const entry of first.asked)
      remembered.add(identifierMemoryKey('https://x.example', entry));
    const second = planIdentifierConfirmation('https://x.example', many, remembered);
    expect(second.confirmed).toHaveLength(MAX_IDENTIFIERS_NAMED);
    expect(second.asked.map((entry) => entry.key)).toEqual(first.leftLocked.map((e) => e.key));
  });

  it('asks again when the same selector is another field, or carries another value, after a reload', () => {
    const remembered = new Set([identifierMemoryKey('https://x.example', field(1))]);
    const same = planIdentifierConfirmation('https://x.example', [field(1)], remembered);
    expect(same.asked).toHaveLength(0);
    // The selector is the same, the field is not: its own signature differs.
    const other: DescribedIdentifier = { ...field(1), signature: 'input||password|p|Card number' };
    expect(planIdentifierConfirmation('https://x.example', [other], remembered).asked).toHaveLength(
      1,
    );
    // The same field with a new value.
    expect(
      planIdentifierConfirmation('https://x.example', [field(1, 'someone.else')], remembered).asked,
    ).toHaveLength(1);
    // The same field on another site.
    expect(
      planIdentifierConfirmation('https://y.example', [field(1)], remembered).asked,
    ).toHaveLength(1);
  });
});

describe('L5: the tab row draws the host’s initial and loads nothing from the site', () => {
  it('has no image to fetch, whatever icon the tab reports', () => {
    const row = buildOtherTabsRow(
      [
        {
          tabId: 9,
          windowId: 1,
          url: 'https://tracker.example/page',
          title: 'A page',
          host: 'tracker.example',
          keepsCard: null,
          // A page-chosen icon address: an old caller may still pass one.
          ...({ favIconUrl: 'https://tracker.example/pixel.png?opened=1' } as object),
        },
      ],
      null,
      { group: 'Which tab?', skip: 'Skip', sensitive: 's', local: 'l' },
      { onPick: () => undefined, onSkip: () => undefined },
    );
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('.sp-other-tab__icon')?.textContent).toBe('T');
    expect(row.innerHTML).not.toContain('pixel.png');
  });
});

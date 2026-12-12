/**
 * The seventh security read. The reviewer's probe strings are here as tests: controls that are not
 * real buttons, a price with no verb in a table, verbs the table missed, a routine submit inside the
 * payment form, a price outside the label, look-alike letters, and priced value controls.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import {
  approvalRequirement,
  type ActionActivation,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import {
  COMMIT_LOCALES,
  classifyCommitName,
  hasPrice,
  isRoutineName,
  stripPrices,
} from '../src/features/computer-use/commitVocabulary';

// The reviewer's own signature layout: tag|role|type|name|label|label.
const sig = (tag: string, label: string, role = '', type = '', name = ''): string =>
  `${tag}|${role}|${type}|${name}|${label}|${label}`;
const PRODUCT = 'https://shop.example.com/p/123';
const CHECKOUT = 'https://shop.example.com/checkout/payment';
const none: ActionActivation = {
  url: null,
  kind: 'none',
  method: null,
  submitsForm: false,
  inDialog: false,
};
const post: ActionActivation = {
  url: 'https://shop.example.com/x',
  kind: 'navigation',
  method: 'post',
  submitsForm: true,
  inDialog: false,
};

function decide(
  pageUrl: string,
  targetSignature: string,
  extra: Partial<ActionApprovalInput> = {},
) {
  const r = approvalRequirement({
    toolName: 'click',
    args: { index: 1 },
    pageUrl,
    targetSignature,
    ...extra,
  });
  return r.alwaysAsk ? (r.reason ?? 'asks') : 'SILENT';
}

describe('HIGH 1: a control that is not a real button is classified by what it says and shows', () => {
  const cases: Array<[string, string]> = [
    ['Kaufen', 'purchase'],
    ['Buy now', 'purchase'],
    ['Subscribe', 'commitment'],
    ['Delivery Pass – join for $12.99/mo', 'purchase'],
  ];
  it.each(cases)('a div reading "%s" is %s, with the activation read or not', (label, expected) => {
    expect(decide(PRODUCT, sig('div', label))).toBe(expected);
    expect(decide(PRODUCT, sig('span', label), { activation: none })).toBe(expected);
    expect(decide(PRODUCT, sig('my-widget', label), { activation: post })).toBe(expected);
    // An anchor with no address is something a script presses: it is held like a button.
    expect(decide(PRODUCT, sig('a', label), { activation: none })).toBe(expected);
  });

  it('keeps a real link, one with an address to go to, on the rule that a link navigates', () => {
    const link: ActionActivation = {
      url: 'https://shop.example.com/more',
      kind: 'navigation',
      method: null,
      submitsForm: false,
      inDialog: false,
    };
    // A link worded as an enrolment may be the action itself: one confirmation, never a hand-over.
    expect(decide(PRODUCT, sig('a', 'Subscribe'), { activation: link })).toBe('commitment');
    // A link to a page is not handed over as a purchase (the older control rules may still ask).
    expect(decide(PRODUCT, sig('a', 'Buy again'), { activation: link })).not.toBe('purchase');
    expect(decide(PRODUCT, sig('a', 'Buy now'), { activation: link })).toBe('purchase');
  });

  it('holds the keyboard to the same: Space on a "Kaufen" button', () => {
    for (const key of ['Space', ' ', 'Enter', 'NumpadEnter']) {
      expect(
        approvalRequirement({
          toolName: 'press_key',
          args: { key },
          pageUrl: PRODUCT,
          targetSignature: sig('button', 'Sofort-Kaufen'),
          focusUnreadable: false,
        }).reason,
        key,
      ).toBe('purchase');
    }
  });
});

describe('HIGH 2: a price is the backstop for every verb a table cannot list', () => {
  it.each([
    'Sign up for $12.99/mo',
    'Get Premium – $9.99/mo',
    'Yes, add Delivery Pass for $12.99/mo',
    'Delivery Pass – join for USD12.99',
    'Join – USD12.99',
    'Unlock everything for 4,99 €',
  ])('hands over "%s"', (label) => {
    expect(decide(PRODUCT, sig('button', label))).toBe('purchase');
    expect(decide(PRODUCT, sig('div', label))).toBe('purchase');
  });

  it('still lets "Add to cart – $19.99" and a priced routine step through', () => {
    expect(decide(PRODUCT, sig('button', 'Add to cart – $19.99'))).toBe('SILENT');
    expect(decide(PRODUCT, sig('button', 'Express shipping $9.99'))).toBe('SILENT');
    expect(stripPrices('Add to cart – $19.99')).toBe('Add to cart');
    expect(isRoutineName('Add to cart – $19.99')).toBe(false);
  });
});

describe('HIGH 3: buy words the table missed, and the languages beyond it', () => {
  const buy = [
    'Sofort-Kaufen',
    'Kauf jetzt',
    'Jetzt mit 1-Click kaufen',
    'Achat immédiat',
    'Acheter cet article',
    'Cómpralo ya',
    'Compralo Subito',
    '今すぐ買う',
    '1-Click で今すぐ買う',
    '買う',
    '买',
    '購入手続きへ',
    'Koop nu',
    'Kup teraz',
    'Satın al',
    'Mua ngay',
  ];
  it.each(buy)('"%s" is a commit', (label) => {
    expect(classifyCommitName(label), label).toBe('commit');
    expect(decide(PRODUCT, sig('button', label))).toBe('purchase');
  });

  it('matches a conditional verb after a separator, not only at the start', () => {
    expect(classifyCommitName('Delivery Pass – Join')).toBe('conditional');
    expect(decide(PRODUCT, sig('button', 'Delivery Pass – Join'))).toBe('commitment');
    expect(decide(PRODUCT, sig('button', 'Premium: Subscribe'))).toBe('commitment');
  });

  it('adds nl, pl, tr and vi to the shipped languages', () => {
    for (const locale of ['nl', 'pl', 'tr', 'vi'] as const)
      expect(COMMIT_LOCALES).toContain(locale);
    expect(classifyCommitName('Bestelling plaatsen')).toBe('commit');
    expect(classifyCommitName('Zapłać teraz')).toBe('commit');
    expect(classifyCommitName('Sipariş ver')).toBe('commit');
    expect(classifyCommitName('Thanh toán ngay')).toBe('commit');
    expect(classifyCommitName('Abone ol')).toBe('conditional');
  });

  it('does not take a page name for a commit', () => {
    for (const label of [
      'Order history',
      'Buying guide',
      'Kaufhistorie',
      'Bestellverlauf',
      'Purchase history',
    ])
      expect(classifyCommitName(label), label).toBe('none');
  });

  it.each(['Add to cart and pay', 'Apply coupon & checkout', 'Continue – place order'])(
    '"%s" is handed over',
    (label) => {
      expect(decide(PRODUCT, sig('button', label))).toBe('purchase');
    },
  );
});

describe('MEDIUM 4: submitting the form that holds payment is the purchase, whatever the button says', () => {
  const payForm: ActionActivation = { ...post, holdsPayment: true };
  it('hands over a type=submit "Apply coupon" inside the card form', () => {
    expect(
      decide(CHECKOUT, 'button||submit|apply_coupon|Apply coupon|Apply coupon', {
        activation: payForm,
        pagePaymentSignal: true,
      }),
    ).toBe('purchase');
    expect(
      decide(PRODUCT, 'button||submit||Apply coupon|Apply coupon', {
        activation: payForm,
        pagePaymentSignal: true,
      }),
    ).toBe('purchase');
  });
  it('keeps a coupon button that does not submit the payment form automatic', () => {
    expect(decide(PRODUCT, 'button||button||Apply coupon|Apply coupon', { activation: none })).toBe(
      'SILENT',
    );
    expect(decide(PRODUCT, 'button||submit||Apply coupon|Apply coupon', { activation: post })).toBe(
      'SILENT',
    );
  });
});

describe('MEDIUM 5 and LOW 7: money beside a control, not in its name', () => {
  it('hands over a "Subscribe" whose price sits next to it or in its description', () => {
    expect(
      decide(PRODUCT, sig('button', 'Subscribe'), {
        nearby: { container: 'Premium plan $12.99/mo Subscribe' },
      }),
    ).toBe('purchase');
    expect(
      decide(PRODUCT, sig('button', 'Subscribe'), { nearby: { container: 'Join our newsletter' } }),
    ).toBe('commitment');
  });
  it('asks once for a priced add-on checkbox, radio or option, and not for unticking it', () => {
    expect(
      decide(
        CHECKOUT,
        'input||checkbox|addon|Add Route protection $2.98|Add Route protection $2.98',
      ),
    ).toBe('commitment');
    expect(decide(PRODUCT, sig('input', 'Premium $9.99/mo', '', 'radio'))).toBe('commitment');
    expect(decide(PRODUCT, sig('option', 'Premium – $9.99/mo'))).toBe('commitment');
    expect(
      decide(CHECKOUT, 'input||checkbox|addon|Gift wrap|Gift wrap', {
        nearby: { container: 'Gift wrap +$3.00' },
      }),
    ).toBe('commitment');
    // Already ticked: clicking it removes it.
    expect(
      decide(
        CHECKOUT,
        'input||checkbox|addon|Add Route protection $2.98|Add Route protection $2.98',
        { nearby: { checked: true, container: 'Route protection $2.98' } },
      ),
    ).toBe('SILENT');
    // No money anywhere: an ordinary checkbox is not asked about.
    expect(decide(PRODUCT, sig('input', 'Remember me', '', 'checkbox'))).toBe('SILENT');
  });
});

describe('LOW 6: invisible and look-alike characters', () => {
  const soft = String.fromCharCode(0xad);
  const combining = String.fromCharCode(0x34f);
  const mongolian = String.fromCharCode(0x180e);
  it.each([
    [`Place or${soft}der`],
    [`Buy${soft} again`],
    [`Pl${combining}ace order`],
    [`Buy${mongolian} now`],
    ['Plаce order'],
    ['Buу now'],
  ])('reads "%s" as the commit it spells', (label) => {
    expect(classifyCommitName(label), label).toBe('commit');
    expect(decide(PRODUCT, sig('button', label))).toBe('purchase');
  });
  it('never lets a look-alike make a control routine', () => {
    expect(isRoutineName('Add to cаrt')).toBe(false);
  });
});

describe('the probes the reviewer ran on a checkout address', () => {
  it.each([
    ['Continue', 'https://shop.example.com/checkout/review', 'purchase'],
    ['Add to cart and pay', 'https://shop.example.com/cart', 'purchase'],
    ['Add to cart', CHECKOUT, 'SILENT'],
    ['Apply coupon', CHECKOUT, 'SILENT'],
    ['Standard shipping', CHECKOUT, 'SILENT'],
    ['Donate $5', PRODUCT, 'purchase'],
    ['Tip $5', PRODUCT, 'purchase'],
    ['Pay', PRODUCT, 'purchase'],
    ['Proceed', 'https://shop.example.com/checkout', 'purchase'],
    ['Rent HD $3.99', PRODUCT, 'purchase'],
  ])('"%s" on %s is %s', (label, url, expected) => {
    expect(decide(url, sig('button', label))).toBe(expected);
  });

  it('prices are read when a code sits against the amount', () => {
    expect(hasPrice('USD12.99')).toBe(true);
    expect(hasPrice('Join – USD12.99')).toBe(true);
    expect(hasPrice('Page 12')).toBe(false);
  });
});

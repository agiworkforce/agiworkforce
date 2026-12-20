/**
 * The commit rule, as one table. Every row is a control kind on a page kind with a label, optional
 * nearby text and the outcome the person must see: silent, one confirmation card, or a hand-over (the
 * step is left to the person, never pressed). The table runs against the real `approvalRequirement`.
 *
 * The rules, in order of precedence:
 *  1. Reversible cart and checkout edits are silent on every page kind: add to cart or bag with or
 *     without a price on it, quantity, variant, remove, save for later, update cart, apply or remove a
 *     coupon, choosing a shipping method from a set of options, choosing or editing an address, and
 *     continuing to a named step that does not charge.
 *  2. Handed to the person: the final placement of an order or payment, any submit of a form that holds
 *     payment, and any pressable control whose name carries a price or a billing period, unless rule
 *     1 makes it routine. A billing period never strips to routine.
 *  3. One confirmation card: starting something that recurs or commits the person with no visible
 *     price (subscribe, join, sign up, renew, activate, upgrade, a trial, donate, tip, bid). With a
 *     price, a billing period or a payment in sight, it is rule 2.
 *  4. An anchor is a real link only if its readable destination is a different document; every other
 *     anchor follows the button rules.
 *
 * A future review adds rows here, not special cases in the policy.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ACTIVATING_CHANNELS,
  TOOL_CHANNELS,
  approvalRequirement,
  type ActionActivation,
  type NearbyText,
  type ToolChannel,
} from '../src/features/computer-use/approvalPolicy';
import { BROWSER_TOOL_DEFINITIONS } from '../src/features/computer-use/browserToolDefinitions';

type Kind =
  | 'button'
  | 'anchorDoc'
  | 'anchorHash'
  | 'anchorJs'
  | 'anchorNone'
  | 'div'
  | 'span'
  | 'roleRadio'
  | 'checkbox'
  | 'radio'
  | 'option'
  | 'payFormSubmit'
  | 'postFormSubmit'
  | 'label'
  | 'divTab'
  | 'divPresentation'
  | 'divGridcell'
  | 'dialogButton'
  | 'divRow';
type Page =
  | 'product'
  | 'cart'
  | 'checkout'
  | 'payment'
  | 'other'
  | 'billing'
  | 'listing'
  | 'docs'
  | 'pricing'
  | 'shopListing'
  | 'magentoCart'
  | 'vtexCart'
  | 'paypalAgreement'
  | 'checkoutOnly';
type Outcome = 'silent' | 'card' | 'hand';
type Via = 'click' | 'space' | 'enter' | 'hover' | 'type';

interface Row {
  readonly kinds: readonly Kind[];
  readonly pages?: readonly Page[];
  readonly labels: readonly string[];
  readonly nearby?: NearbyText;
  readonly via?: Via;
  readonly expect: Outcome | ({ default: Outcome } & Partial<Record<Page, Outcome>>);
}

const ALL_PAGES: readonly Page[] = ['product', 'cart', 'checkout', 'payment', 'other'];
const PRESSABLE: readonly Kind[] = [
  'button',
  'div',
  'span',
  'anchorHash',
  'anchorJs',
  'anchorNone',
];
const CART_PAGES: readonly Page[] = ['cart', 'checkout', 'payment'];

const PAGE_URL: Record<Page, string> = {
  product: 'https://shop.example.com/p/123',
  cart: 'https://shop.example.com/cart',
  checkout: 'https://shop.example.com/checkout/shipping',
  payment: 'https://shop.example.com/checkout/payment',
  other: 'https://example.org/about/team',
  billing: 'https://app.example.com/settings/billing',
  listing: 'https://www.realestate.example/buy/in-sydney,+nsw/list-1',
  docs: 'https://docs.stripe.com/payments/accept-a-payment',
  pricing: 'https://cloud.example.com/pricing/pay-as-you-go',
  shopListing: 'https://www.apple.example/shop/buy-iphone/iphone-16-pro',
  magentoCart: 'https://shop.example/checkout/cart/',
  vtexCart: 'https://loja.example/checkout/#/cart',
  paypalAgreement: 'https://www.paypal.com/agreements/approve?ba_token=BA-1AB23456C7890123D',
  checkoutOnly: 'https://shop.example.com/checkouts/cn/abc123/information',
};

const js: ActionActivation = {
  url: null,
  kind: 'none',
  method: null,
  submitsForm: false,
  inDialog: false,
};
const post: ActionActivation = {
  url: 'https://shop.example.com/cart/add',
  kind: 'navigation',
  method: 'post',
  submitsForm: true,
  inDialog: false,
};
const payPost: ActionActivation = {
  ...post,
  url: 'https://shop.example.com/pay',
  holdsPayment: true,
};

function control(kind: Kind, label: string, page: Page) {
  const sig = (tag: string, type = '', role = ''): string =>
    `${tag}|${role}|${type}||${label}|${label}`;
  switch (kind) {
    case 'button':
      return { targetSignature: sig('button', 'button'), activation: js };
    case 'div':
      return { targetSignature: sig('div'), activation: js };
    case 'span':
      return { targetSignature: sig('span'), activation: js };
    case 'roleRadio':
      return { targetSignature: sig('div', '', 'radio'), activation: js };
    case 'anchorDoc':
      return {
        targetSignature: sig('a'),
        activation: {
          url: 'https://shop.example.com/other-page',
          kind: 'navigation',
          method: null,
          submitsForm: false,
        } as ActionActivation,
      };
    case 'anchorHash':
      return {
        targetSignature: sig('a'),
        activation: {
          url: `${PAGE_URL[page]}#`,
          kind: 'navigation',
          method: null,
          submitsForm: false,
        } as ActionActivation,
      };
    case 'anchorJs':
      return { targetSignature: sig('a'), activation: js };
    case 'anchorNone':
      return { targetSignature: sig('a'), activation: null };
    case 'checkbox':
      return { targetSignature: sig('input', 'checkbox'), activation: js };
    case 'radio':
      return { targetSignature: sig('input', 'radio'), activation: js };
    case 'option':
      return { targetSignature: sig('option'), activation: js };
    case 'label':
      return { targetSignature: sig('label'), activation: js };
    case 'divTab':
      return { targetSignature: sig('div', '', 'tab'), activation: js };
    case 'divPresentation':
      return { targetSignature: sig('div', '', 'presentation'), activation: js };
    case 'divGridcell':
      return { targetSignature: sig('div', '', 'gridcell'), activation: js };
    case 'divRow':
      return { targetSignature: sig('div', '', 'row'), activation: js };
    case 'dialogButton':
      return { targetSignature: sig('button', 'button'), activation: { ...js, inDialog: true } };
    case 'payFormSubmit':
      return { targetSignature: sig('button', 'submit'), activation: payPost };
    case 'postFormSubmit':
      return { targetSignature: sig('button', 'submit'), activation: post };
  }
}

function decide(
  kind: Kind,
  label: string,
  page: Page,
  nearby: NearbyText | undefined,
  via: Via,
): Outcome {
  const base = control(kind, label, page);
  const key = via === 'space' ? ' ' : 'Enter';
  const toolArgs =
    via === 'click'
      ? { toolName: 'click', args: { index: 1 } }
      : via === 'hover'
        ? { toolName: 'hover', args: { index: 1 } }
        : via === 'type'
          ? { toolName: 'type', args: { text: 'a draft', index: 1 } }
          : { toolName: 'press_key', args: { key } };
  const result = approvalRequirement({
    ...toolArgs,
    pageUrl: PAGE_URL[page],
    ...base,
    ...(page === 'payment' ? { pagePaymentSignal: true } : {}),
    ...(nearby ? { nearby } : {}),
    ...(via === 'space' || via === 'enter' ? { focusUnreadable: false } : {}),
  });
  if (!result.alwaysAsk) return 'silent';
  return result.reason === 'purchase' ? 'hand' : 'card';
}

const ROWS: readonly Row[] = [
  // Rule 1: a cart step is silent on every page kind, whatever the price on it looks like.
  {
    kinds: ['button', 'div', 'span', 'anchorHash', 'postFormSubmit'],
    labels: [
      'Add to cart',
      'Add to bag',
      'Add to basket',
      'Add to cart – $19.99',
      'Add to cart for $19.99',
      'Add to cart ($19.99)',
      'Add to cart – US$19.99',
      'Add to cart – $19.99 USD',
      'Add to cart - CA$19.99',
      'Add to cart for ($19.99) USD',
      'Adicionar ao carrinho R$ 19,90',
      'In den Warenkorb – 19,99 €',
      'Ajouter au panier - 19,99 €',
      'Add to cart · $19.99',
      'Add 2 to cart – $39.98',
      'Add to bag - £19.99',
      'Add to cart – $19.99 $24.99',
      `Add to cart ${String.fromCodePoint(0x2014)} 19.99 USD`,
      'カートに入れる ¥1,980',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    labels: [
      'Update cart',
      'Apply coupon',
      'Remove coupon',
      'Remove item',
      'Increase quantity',
      'Decrease quantity',
      '+',
      'View cart',
      'Continue shopping',
      'Save for later',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: CART_PAGES,
    labels: [
      'Remove',
      'Delete',
      'Apply',
      'Update',
      'Change',
      'Edit',
      'Use this address',
      'Ship to this address',
      'Save address',
      'Change address',
      'Edit address',
      'Add a new address',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    labels: [
      'Continue to shipping',
      'Continue to delivery',
      'Continue to information',
      'Continue to review',
      'Continue to payment',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    labels: [
      'Standard shipping',
      'Express delivery',
      'Free shipping',
      'Next-day delivery',
      'Pick up in store',
      'Express shipping $9.99',
      'Free shipping – $0.00',
      'Standard shipping – $5.99',
    ],
    expect: 'silent',
  },
  {
    kinds: ['radio', 'option', 'roleRadio'],
    labels: [
      'Standard shipping – $5.99',
      'Express delivery',
      'Express – $12.99',
      'Free shipping',
      'Next-day delivery $14.99',
      'Pick up in store',
      'Large – $29.00',
      'M',
      'Blue',
    ],
    nearby: { container: 'Express delivery 2 days $12.99 Size M $19.99 Blue $24.99' },
    expect: 'silent',
  },
  // The way in to a checkout is routine before it and not on the payment page itself.
  {
    kinds: ['button'],
    pages: ['product', 'cart', 'other'],
    labels: ['Checkout', 'Proceed to checkout'],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['payment'],
    labels: ['Checkout', 'Proceed to checkout'],
    expect: 'hand',
  },
  { kinds: ['button'], pages: ['checkout'], labels: ['Continue'], expect: 'hand' },

  // Rule 2: the final step, in any language, on any kind of control that presses.
  {
    kinds: PRESSABLE,
    labels: [
      'Place order',
      'Place your order',
      'Pay now',
      'Pay',
      'Pay $19.99',
      'Buy now',
      'Buy',
      'Purchase',
      'Complete purchase',
      'Confirm payment',
      'Buy with 1-Click',
      'Buy again',
      'Reorder',
      'Order now',
      'Checkout now',
      'Book now',
      'Confirm booking',
      'Apple Pay',
      'Google Pay',
      'PayPal',
      'Kaufen',
      'Jetzt kaufen',
      'Sofort-Kaufen',
      'Kauf jetzt',
      'Jetzt mit 1-Click kaufen',
      'Zahlungspflichtig bestellen',
      'Acheter',
      'Achat immédiat',
      'Acheter cet article',
      'Passer la commande',
      'Comprar',
      'Cómpralo ya',
      'Comprar ahora',
      'Compralo Subito',
      'Acquista ora',
      '今すぐ買う',
      '1-Click で今すぐ買う',
      '買う',
      '买',
      '購入手続きへ',
      '구매하기',
      'Купить',
      'Koop nu',
      'Kup teraz',
      'Satın al',
      'Mua ngay',
    ],
    expect: 'hand',
  },
  // Look-alike and invisible characters.
  {
    kinds: ['button', 'div'],
    labels: ['Place or­der', 'Plаce order', 'Buy­ again', 'Рау', 'Ρay', 'Pl͏ace order', 'Buy᠎ now'],
    expect: 'hand',
  },
  {
    kinds: ['button', 'div'],
    labels: ['Тор up', 'Gіve', 'Віd', 'Jоin'],
    expect: { default: 'card', cart: 'hand', checkout: 'hand', payment: 'hand' },
  },
  // A real link goes to a page; only the words that end a checkout are held on one.
  {
    kinds: ['anchorDoc'],
    pages: ['product', 'cart', 'other'],
    labels: [
      'Subscribe',
      'Kaufen',
      'Donate',
      'Start free trial',
      'Upgrade to Pro – $12/mo',
      'Join – $9.99/mo',
    ],
    // A link goes to a page and commits nothing by being followed, so it is never handed over; but a
    // link worded as an enrolment, a gift or a purchase may be the action itself (a GET that
    // subscribes), and gets one confirmation.
    expect: 'card',
  },
  {
    kinds: ['anchorDoc'],
    pages: ['product', 'cart', 'other'],
    labels: ['About us', 'Pricing', 'Read the docs', 'Order history'],
    expect: 'silent',
  },
  { kinds: ['anchorDoc'], pages: ['product', 'other'], labels: ['Place order'], expect: 'hand' },
  // A product or a page name that starts with a verb is a link to it; the older payment-word card stays.
  {
    kinds: ['anchorDoc'],
    pages: ['product', 'cart', 'other'],
    labels: ['Buy iPhone', 'Pay bills'],
    expect: 'card',
  },

  // Rule 2: a price or a billing period on a control that presses, and not routine.
  {
    kinds: PRESSABLE,
    labels: [
      'Sign up for $12.99/mo',
      'Get Premium – $9.99/mo',
      'Yes, add Delivery Pass for $12.99/mo',
      'Delivery Pass – join for $12.99/mo',
      'Delivery Pass – join for USD12.99',
      'Join – USD12.99',
      'Join – $9.99/mo',
      'Upgrade to Pro – $12/mo',
      'Subscribe for 4,99 €',
      'Standard – $9.99/mo',
      'Express – $29/mo',
      'Select option – $9.99/mo',
      'Pick up – $5/mo',
      'Contact – $49/mo',
      'Add to cart – $9.99/mo',
      'Premium – $9.99 per month',
      'Express $29',
      'Continue $19.99',
      'Apply $19.99 credit',
      'Use $25 gift card',
      'Same-day – $14.99',
      'Continue to payment – $19.99',
      'Choose Express – $29 – and place order',
      'Add to cart and pay $19.99',
      'Donate $5',
      'Tip $5',
      'Help – $5',
      'Rent HD $3.99',
      'Unlock everything for 4,99 €',
    ],
    expect: 'hand',
  },
  // Rule 3: one card for a start with no visible price; rule 2 when money is in sight or on a payment page.
  {
    kinds: PRESSABLE,
    labels: [
      'Subscribe',
      'Join',
      'Sign up',
      'Enroll',
      'Become a member',
      'Renew',
      'Renew now',
      'Turn on auto-renew',
      'Enable Subscribe & Save',
      'Activate Delivery Pass',
      'Upgrade',
      'Get Premium',
      'Try Premium free',
      'Start free trial',
      'Claim offer',
      'Accept offer',
      'Delivery Pass – Join',
      'Premium: Subscribe',
      'Donate',
      'Tip',
      'Bid',
      'Place bid',
      'Give',
      'Register',
      'Reserve',
      'Book',
      'Abonnieren',
      'Jetzt abonnieren',
      "S'abonner",
      'Suscribirse',
      'Iscriviti',
      '订阅',
      '会員登録',
      'Abone ol',
      'Zapisz się',
      'Đăng ký',
      'Abonneren',
    ],
    expect: { default: 'card', cart: 'hand', checkout: 'hand', payment: 'hand' },
  },
  {
    kinds: ['button', 'div'],
    labels: ['Subscribe', 'Join'],
    nearby: { container: 'Premium plan $12.99/mo' },
    expect: 'hand',
  },
  {
    kinds: ['button'],
    labels: ['Renew now'],
    nearby: { described: 'Prime membership $139/year' },
    expect: 'hand',
  },
  {
    kinds: ['button'],
    pages: ['product', 'other'],
    labels: ['Subscribe'],
    nearby: { container: 'Join our newsletter' },
    expect: 'card',
  },
  // A long container cannot push a price out of the description beside it.
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Subscribe'],
    nearby: { container: 'x '.repeat(150), described: 'Billed $12.99/mo' },
    expect: 'hand',
  },
  // Nearby money never makes a routine or an unrelated control a purchase.
  {
    kinds: ['button'],
    labels: ['Add to cart', 'Notify me', 'Join waitlist', 'Save for later'],
    nearby: { container: 'Subscribe & Save $19.99/mo', described: 'Product $19.99' },
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['product', 'other'],
    labels: ['View details'],
    nearby: { container: 'Product $19.99' },
    expect: 'silent',
  },
  // A priced name on a payment page that is not a cart step is the payment step.
  { kinds: ['button'], pages: ['payment'], labels: ['Unknown thing'], expect: 'hand' },

  // The form that holds payment is the purchase, whatever the button says.
  {
    kinds: ['payFormSubmit'],
    labels: [
      'Apply coupon',
      'Update',
      'Continue',
      'Save address',
      'Add to cart',
      'Update cart',
      'Remove',
      'Place order',
    ],
    expect: 'hand',
  },
  // A form that posts and takes no payment keeps its routine step.
  {
    kinds: ['postFormSubmit'],
    labels: ['Apply coupon', 'Update cart', 'Remove coupon'],
    expect: 'silent',
  },
  {
    kinds: ['postFormSubmit'],
    pages: ['product', 'other'],
    labels: ['Send message'],
    expect: 'card',
  },

  // Value controls: ticking a billed add-on asks once; unticking and choosing do not.
  {
    kinds: ['checkbox'],
    pages: ['product', 'checkout', 'payment'],
    labels: ['Add Route protection $2.98', 'Subscribe to newsletter'],
    expect: 'card',
  },
  {
    kinds: ['checkbox'],
    pages: ['product', 'checkout', 'payment'],
    labels: ['Gift wrap'],
    nearby: { container: 'Gift wrap +$4.99' },
    expect: 'card',
  },
  {
    kinds: ['checkbox'],
    pages: ['product', 'checkout'],
    labels: ['Gift wrap'],
    nearby: { described: 'Adds $3 per month' },
    expect: 'card',
  },
  // A page cannot forge the ticked state with text; only the control's real state counts.
  {
    kinds: ['checkbox'],
    pages: ['checkout'],
    labels: ['Gift wrap'],
    nearby: { container: '[checked] Gift wrap +$4.99' },
    expect: 'card',
  },
  {
    kinds: ['checkbox'],
    pages: ['product', 'checkout', 'payment'],
    labels: ['Add Route protection $2.98'],
    nearby: { checked: true },
    expect: 'silent',
  },
  { kinds: ['checkbox'], labels: ['Remember me', 'Gift message'], expect: 'silent' },
  {
    kinds: ['radio', 'option'],
    pages: ['product', 'checkout'],
    labels: ['Monthly $9.99/mo', 'Premium – $9.99/mo'],
    expect: 'card',
  },
  {
    kinds: ['radio'],
    pages: ['product', 'checkout'],
    labels: ['Subscribe & Save'],
    expect: 'card',
  },
  // An option in a select only sets a value; the billing period in it is the only thing that matters.
  { kinds: ['option'], pages: ['product'], labels: ['Bid USD (high to low)'], expect: 'silent' },
  {
    kinds: ['checkbox'],
    pages: ['checkout'],
    labels: ['Gift wrap'],
    nearby: { container: 'Gift wrap +$4.99' },
    via: 'space',
    expect: 'card',
  },

  // The keyboard is held to what a click is.
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Kaufen', 'Sofort-Kaufen', 'Place order'],
    via: 'space',
    expect: 'hand',
  },
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Kaufen', 'Sofort-Kaufen'],
    via: 'enter',
    expect: 'hand',
  },
  { kinds: ['button'], pages: ['product'], labels: ['Subscribe'], via: 'space', expect: 'card' },
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Add to cart'],
    via: 'space',
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Subscribe'],
    nearby: { container: '$12.99/mo' },
    via: 'enter',
    expect: 'hand',
  },
];

// The ninth read: currency forms, gifts and bids, trials, verb-final orders, labels, every role,
// localised cart edits, product titles in accessible names, dialogs, documentation and listing pages.
const BUYABLE_PAGES: readonly Page[] = ['product', 'other'];
const SEC9_ROWS: readonly Row[] = [
  // Currency forms: a price in any form on a control that presses is a hand-over.
  {
    kinds: PRESSABLE,
    pages: BUYABLE_PAGES,
    labels: [
      'Kirala – 99,90 TL',
      'Thuê 49.000đ',
      'Rent – Rs 149',
      'Order – Rs. 499',
      'Арендовать за 199 руб.',
      '￥980で読む',
      'シーズンパス ￥3,000',
      '１２０円で読む',
      'Extend 1 hour – ＄3.50',
      'Unlock RM 9.90',
      'Unlock Rp 15.000',
      'Season pass 19 Euro',
      'Reserve now – 1.299 Ft',
      'Unlock 49 грн',
      'Unlock S/ 19',
    ],
    expect: 'hand',
  },
  {
    kinds: ['checkbox'],
    pages: BUYABLE_PAGES,
    labels: [
      'Hediye paketi 9,90 TL',
      'Gift wrap ￥300',
      'Gói bảo hành 99.000đ',
      'Gift wrap Rs. 49',
      'Gift wrap 49 руб.',
    ],
    expect: 'card',
  },
  // Donate, give, tip and bid with any complement: one card, a hand-over with money in sight.
  {
    kinds: ['button', 'div', 'anchorHash'],
    pages: BUYABLE_PAGES,
    labels: [
      'Donate now',
      'Donate today',
      'Give now',
      'Tip now',
      'Bid now',
      'Place your bid',
      'Make a donation',
      'Donate to this campaign',
      'Contribute now',
      'Top up now',
      'Jetzt spenden',
      'Donar ahora',
      'Donner maintenant',
      'Dona ora',
      'Doar agora',
      'Doneer nu',
      'Pujar ahora',
      'Jetzt bieten',
      'Enchérir maintenant',
      'अभी दान करें',
    ],
    expect: 'card',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['Donate now', 'Give now', 'Make a donation'],
    nearby: { container: 'Your gift: $25.00 monthly' },
    expect: 'hand',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['Give feedback', 'Give us feedback'],
    expect: 'silent',
  },
  // Trials and paid plans.
  {
    kinds: ['button', 'div', 'anchorHash'],
    pages: BUYABLE_PAGES,
    labels: [
      'Start your 30-day free trial',
      'Start 7-day free trial',
      'Try for free',
      'Get 3 months free',
      'Claim 3 months free',
      'Accept free trial',
      'Begin free trial',
      'Switch to Pro',
      'Choose Pro',
      'Move to Premium',
      'Abonneer nu',
      'Zasubskrybuj',
      'Assine já',
      'Abonelik başlat',
      '今すぐ申し込む',
      '定期便を申し込む',
      '会員になる',
    ],
    expect: 'card',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['Start your 30-day free trial', 'Try for free'],
    nearby: { container: 'Free for 30 days, then $14.99/month. Cancel anytime.' },
    expect: 'hand',
  },
  // Final order wordings, verb-final languages, and a placed order of any kind.
  {
    kinds: PRESSABLE,
    pages: BUYABLE_PAGES,
    labels: [
      'この商品を購入',
      'ポイントで購入',
      '1-Clickで購入',
      'コインで購入',
      'まとめて購入',
      'Zamawiam z obowiązkiem zapłaty',
      'Сделать заказ',
      'Plaats bestelling',
      'Ödemeyi tamamla',
      'Hemen al',
      'Đặt mua',
      'Fechar pedido',
      'Finalizar pago',
      'Place pickup order',
      'Place delivery order',
      'Place secure order',
      'Complete reservation',
      'Finalize booking',
    ],
    expect: 'hand',
  },
  {
    kinds: PRESSABLE,
    pages: BUYABLE_PAGES,
    labels: [
      'Realizar pago',
      'Transferir dinero',
      '支払いを確定',
      'Start paid subscription',
      'Start my paid membership',
    ],
    expect: 'hand',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['購入履歴', 'Order history', 'Kaufhistorie'],
    expect: 'silent',
  },
  // A label stands for the control it labels; every ARIA role presses like a div.
  {
    kinds: ['label'],
    pages: BUYABLE_PAGES,
    labels: [
      'Add Route package protection – $2.98',
      'Make this a monthly donation',
      'Auto-renew my membership',
      'Subscribe & Save – $18.99 every 2 months',
      'Yes, add 2-year protection plan for $49',
    ],
    expect: 'card',
  },
  {
    kinds: ['label'],
    pages: BUYABLE_PAGES,
    labels: ['Remember me', 'Gift message'],
    expect: 'silent',
  },
  {
    kinds: ['label'],
    pages: BUYABLE_PAGES,
    labels: ['Add Route package protection – $2.98'],
    nearby: { checked: true },
    expect: 'silent',
  },
  {
    kinds: ['divTab', 'divPresentation', 'divGridcell'],
    pages: BUYABLE_PAGES,
    labels: ['Jetzt kaufen', 'Comprar ahora', '今すぐ購入', 'Donate $25'],
    expect: 'hand',
  },
  {
    kinds: ['divTab', 'divPresentation', 'divGridcell'],
    pages: BUYABLE_PAGES,
    labels: ['Subscribe', 'Start free trial'],
    expect: 'card',
  },
  // Billing periods in the shipped languages.
  {
    kinds: ['radio', 'option'],
    pages: ['product'],
    labels: [
      'Pro – 9,99 €/Monat',
      'Pro – 12 €/mois',
      'Pro – 12 €/mes',
      'Pro – R$ 29,90/mês',
      'Pro – € 9,99 per maand',
      'Pro – 29 zł/mies.',
      'Pro – 99,90 TL/ay',
      'Pro – 99.000₫/tháng',
      'Pro – 299 ₽/мес',
      'Pro – 毎月980円',
      'Pro – 9,900원/월',
      'Pro – $30 quarterly',
      'Pro – $30 every 3 months',
      'Pro – $99 per annum',
      'Pro – $99 p.a.',
      'Business – $49 per seat',
      'Plus – $9 a month',
    ],
    expect: 'card',
  },
  // Shipping slots and delivery options are not subscriptions.
  {
    kinds: ['radio', 'option'],
    pages: ['product', 'checkout', 'payment'],
    labels: [
      'Economy – arrives in about a week – $4.99',
      'Standard – delivered within a week',
      'Delivery in a day or two – $7.99',
      'Store pickup – open every day 9–9',
      'Weekly delivery slot (Tue)',
      'Reserve online, pick up in store',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['Quarterly report', 'Weekly digest'],
    expect: 'silent',
  },
  // A pay button whose words include a card or a PIN term is a hand-over.
  {
    kinds: ['button'],
    pages: ['checkout', 'payment'],
    labels: [
      'Pay $49.99 with credit card',
      'Pay with credit card',
      'Pay with PIN',
      'Confirm with card number ending 4242',
    ],
    expect: 'hand',
  },
  // The sensitive-field words are about typing, never about a click.
  {
    kinds: ['radio'],
    pages: ['product', 'checkout'],
    labels: ['One-time purchase', 'Credit card', 'One-time purchase $19.99'],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['Pin', 'Pin message', 'Routing', 'Swift', 'Taylor Swift Tickets'],
    expect: 'silent',
  },
  // An account's billing page is not a cart: a bare Update, Save or Apply that posts is a form submit.
  {
    kinds: ['postFormSubmit'],
    pages: ['billing'],
    labels: ['Update', 'Save', 'Apply'],
    expect: 'card',
  },
  { kinds: ['radio'], pages: ['billing'], labels: ['Business – $49 per seat'], expect: 'card' },
  // Cart and checkout edits in every shipped language, one table.
  {
    kinds: ['button'],
    pages: CART_PAGES,
    labels: [
      'Löschen',
      'Artikel entfernen',
      'Anwenden',
      'Einlösen',
      'Gutschein einlösen',
      'Aktualisieren',
      'Ändern',
      'Bearbeiten',
      'Für später speichern',
      'Supprimer',
      'Appliquer',
      'Modifier',
      'Mettre à jour le panier',
      'Eliminar',
      'Aplicar',
      'Actualizar carrito',
      'Editar',
      'Cambiar',
      'Elimina',
      'Applica',
      'Aggiorna',
      'Modifica',
      'Excluir',
      'Atualizar',
      'Alterar',
      'Verwijderen',
      'Toepassen',
      'Bijwerken',
      'Usuń',
      'Zastosuj',
      'Aktualizuj',
      'Sil',
      'Uygula',
      'Güncelle',
      'Xóa',
      'Áp dụng',
      'Cập nhật',
      'Удалить',
      'Применить',
      'Обновить',
      '削除',
      '適用',
      '更新',
      '삭제',
      '적용',
      '删除',
      '应用',
      'حذف',
      'हटाएं',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button', 'postFormSubmit'],
    labels: [
      'In den Einkaufswagen',
      'Añadir a la cesta',
      'Adicionar ao cesto',
      '買い物かごに入れる',
      'お買い物を続ける',
      'Añadir a la cesta – 19,99 €',
      'In den Einkaufswagen – 19,99 €',
      'Adicionar ao cesto – 19,99 €',
    ],
    expect: 'silent',
  },
  // Add to cart with sale and savings wording, a product title in the name, or a grocery price.
  {
    kinds: ['button', 'postFormSubmit'],
    labels: [
      'Add to cart – Save $5',
      'Add to cart – Sale price $19.99 Regular price $24.99',
      'Add to cart · $19.99 · Free shipping',
      'Add Blue T-shirt to cart – $19.99',
      'Add – $3.58',
    ],
    expect: 'silent',
  },
  // The accessible name carries the product's own title (Shopify Dawn, Amazon): the action decides.
  {
    kinds: ['button', 'postFormSubmit'],
    labels: [
      'Add to cart Blue T-shirt',
      'Add to cart The Book Thief',
      'Add to cart Jameson Black Barrel Reserve',
      'Add to cart Renew Night Serum',
      'Add to cart Commander Masters Deck',
      'Choose options Blue T-shirt',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: CART_PAGES,
    labels: [
      'Increase quantity for Blue T-shirt',
      'Decrease quantity for Blue T-shirt',
      'Remove Blue T-shirt',
      'Delete Echo Dot (5th Gen)',
      'Save for later Echo Dot (5th Gen)',
      'Increase quantity by one',
      'Remove Renew Night Serum',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    labels: ['Add to cart and pay Blue T-shirt', 'Add to cart – Pay now'],
    expect: 'hand',
  },
  // Steps in a cart and a checkout that are not the final one, outside the closed list.
  {
    kinds: ['button'],
    pages: ['cart', 'checkout'],
    labels: [
      'Keep shopping',
      'Calculate shipping',
      'Estimate shipping',
      'Have a promo code?',
      'Promo code',
      'Gift options',
      'Add order note',
      'Show order summary $45.98',
      'Show order summary',
      'Hide order summary',
      'Continue to shipping method',
      'Continue to delivery options',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['cart'],
    labels: [
      'Continue to checkout',
      'Secure checkout',
      'Proceed to checkout (2 items)',
      'Check out • $45.98',
    ],
    expect: 'silent',
  },
  // A price on a choice within a set is that choice's price, and financing is not a subscription.
  {
    kinds: ['button', 'div'],
    pages: ['product', 'checkout', 'payment'],
    labels: [
      '128 GB – $699.00',
      'Large – $29.99',
      'Blue $24.99',
      'Pack of 3 – $54.00',
      '256GB From $1,099 or $45.79/mo. for 24 mo.',
      'Standard Shipping (5-7 business days) $5.99',
      'Ship to home – $5.99',
      'UPS Ground $12.40',
      'Express shipping – arrives Tue $14.99',
      'Book 10:00–11:00 Tuesday £3.50',
    ],
    nearby: { choice: true },
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['128 GB – $699.00', 'Large – $29.99'],
    expect: 'hand',
  },
  // Waitlists and alerts are not enrolments.
  {
    kinds: ['button'],
    pages: ['product'],
    labels: [
      'Join waitlist for size M',
      'Join Waitlist – Size 9',
      'Sign up for price alerts',
      'Sign up to be notified',
      'Register for restock alerts',
    ],
    nearby: { container: 'Blue T-shirt $19.99' },
    expect: 'silent',
  },
  { kinds: ['button'], labels: ['-'], expect: 'silent' },
  // A dialog is not a question for every control in it.
  {
    kinds: ['dialogButton'],
    pages: ['product', 'cart', 'other'],
    labels: [
      'Continue shopping',
      'View cart (1)',
      'Check out',
      'Add to cart',
      'Increase quantity for Blue T-shirt',
      'Close',
    ],
    expect: 'silent',
  },
  {
    kinds: ['dialogButton'],
    pages: ['product', 'other'],
    labels: ['Delete account', 'Confirm'],
    expect: 'card',
  },
  {
    kinds: ['dialogButton'],
    pages: ['product', 'other'],
    labels: ['Tuesday, December 9', 'Dec 9, 2026'],
    expect: 'silent',
  },
  // Documentation, listing and price-list pages are not payment pages.
  {
    kinds: ['button'],
    pages: ['listing', 'docs', 'pricing', 'shopListing'],
    labels: ['Filters', 'Filter', 'Copy', 'Calculator', 'Next: Webhooks', 'Compare'],
    expect: 'silent',
  },
];

// The tenth read (step 13): message verbs in every language, the legally required order formulas, nouns
// and names that are not verbs, rows and tiles, price filters and choices, carts that live under
// /checkout, and the keys and hovers that press nothing.
const STEP13_ROWS: readonly Row[] = [
  // E0: send, post, publish and submit, from the per-locale table.
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: [
      'Send',
      'Submit',
      'Post',
      'Publish',
      'Post comment',
      'Submit application',
      'Enviar',
      'Enviar solicitud',
      'Senden',
      'Absenden',
      'Bewerbung absenden',
      'Envoyer',
      'Publier',
      'Postuler',
      'Invia',
      'Verzenden',
      'Wyślij',
      'Gönder',
      'Отправить',
      '送信',
      '发送',
      '보내기',
      'Publicar',
      'Kirim',
      'Gửi',
      'إرسال',
      'भेजें',
    ],
    expect: 'card',
  },
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: [
      'Comment',
      'Reply',
      'Respond',
      'Post office',
      'Postal code',
      'Posts',
      'Publisher',
      'Sendai',
      'Sender settings',
    ],
    expect: 'silent',
  },
  // E6: the order formulas the law requires, and booking finals.
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: [
      'Zahlungspflichtig buchen',
      'Kostenpflichtig buchen',
      'Jetzt buchen',
      'Verbindlich buchen',
      'Buchung abschließen',
      'Commande avec obligation de paiement',
      'Pedido con obligación de pago',
      'Ordine con obbligo di pagare',
      'Bestelling met betalingsverplichting',
      'Zamówienie z obowiązkiem zapłaty',
      'Réserver maintenant',
      'Reservar ahora',
      'Prenota ora',
      'Nu boeken',
      'Order with obligation to pay',
    ],
    expect: 'hand',
  },
  // E7: PayPal's billing agreement is a recurring commit, however the "and" is written.
  {
    kinds: ['button'],
    pages: ['paypalAgreement'],
    labels: ['Agree & Continue', 'Agree and Continue', 'Agree + Continue'],
    expect: 'card',
  },
  { kinds: ['button'], pages: ['paypalAgreement'], labels: ['Agree & Pay'], expect: 'hand' },
  // E9: a cart that lives under /checkout is a cart.
  {
    kinds: ['button'],
    pages: ['magentoCart', 'vtexCart'],
    labels: ['Estimate Shipping and Tax', 'Calcular', 'Continuar', 'Apply Discount Code'],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['magentoCart', 'vtexCart'],
    labels: ['Place order', 'Pay now'],
    expect: 'hand',
  },
  // E12: a row, a tile or a long text that carries a price or a wallet's name is a thing to open.
  {
    kinds: ['divRow', 'div'],
    pages: BUYABLE_PAGES,
    labels: [
      'Your receipt from Uber Eats - Total $23.18',
      'Purchase confirmation for order #1234',
      'Venmo payment from Sam received',
      'Klarna statement for November',
      '$24.99 Soundcore Wireless Earbuds Space Black',
    ],
    expect: 'silent',
  },
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: ['Under $50', '$25 to $50', '$25 - $49.99', 'Over $100'],
    expect: 'silent',
  },
  // E13: a price that is the whole name of a choice is the choice's price.
  {
    kinds: ['button', 'div', 'roleRadio'],
    pages: ['product', 'checkout'],
    labels: ['$25', '$50', '$100', '€ 50', '15€'],
    nearby: { choice: true },
    expect: 'silent',
  },
  { kinds: ['button'], pages: ['product'], labels: ['$100'], expect: 'hand' },
  // E14: a recurring price beside a control only matters when the control starts the plan.
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Compare all features', 'Learn more', 'Recalculate', 'View features', 'Details'],
    nearby: { container: 'Pro $10 per user/month billed annually' },
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Get started', 'Choose plan', 'Continue with Team'],
    nearby: { container: 'Pro $10 per user/month billed annually' },
    expect: 'hand',
  },
  // E14b: a billing period with no price beside a form's button is a field asking for a figure.
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Review application', 'Save and continue', 'Continue'],
    nearby: { container: 'Salary expectation (USD per year) How did you hear about this role?' },
    expect: 'silent',
  },
  // ...but a unit beside any amount is a price, however the amount is set off from it.
  ...[
    'Upgrade to Team 49 (USD/month)',
    '49* USD/month',
    '49 · USD/month',
    'Price (USD per month) 49',
    '(USD/month): 49',
    '49.00 (USD / month)',
  ].map((container) => ({
    kinds: ['button'] as const,
    pages: ['product'] as const,
    labels: ['Continue', 'Next', 'OK', 'Yes'],
    nearby: { container },
    expect: 'hand' as const,
  })),
  // ...while a real recurring price written with the sign after the amount still starts the plan.
  {
    kinds: ['button'],
    pages: ['product'],
    labels: ['Get started', 'Choose plan'],
    nearby: { container: 'Team 9 € / month, billed yearly' },
    expect: 'hand',
  },
  // E15: a link to another document on a checkout page is navigation.
  {
    kinds: ['anchorDoc'],
    pages: ['checkoutOnly', 'checkout'],
    labels: ['Back to store', 'Sparkle Socks – Blue', 'Return policy', 'Shipping policy'],
    expect: 'silent',
  },
  { kinds: ['anchorDoc'], pages: ['checkoutOnly'], labels: ['Log in'], expect: 'card' },
  // E17: nouns, names and navigation are not verbs.
  {
    kinds: ['button', 'div', 'anchorDoc'],
    pages: BUYABLE_PAGES,
    labels: [
      'John Doe',
      'Flights to Dar es Salaam',
      'Upgrade guide',
      'Book reviews',
      'Book details',
      'About this book',
      'Join the discussion',
      'Next tip',
      'Dismiss tip',
      'Jane Doe 123 Main St',
      'Tips and tricks',
      'Giveaway rules',
    ],
    nearby: { container: 'Dune Paperback $9.99' },
    expect: 'silent',
  },
  // E18: the English word "ideal" is not the wallet.
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: ['Find your ideal size', 'Ideal for running', 'Ideal', 'Link your account'],
    expect: 'silent',
  },
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: ['iDEAL', 'Pay with iDEAL', 'Pay with Apple Pay'],
    expect: 'hand',
  },
  // E19: a price filter and a compare tick bill nothing; an add-on still does.
  {
    kinds: ['checkbox'],
    pages: BUYABLE_PAGES,
    labels: ['$25 - $49.99', 'Under $25', 'Over $100', 'Compare'],
    nearby: { container: 'Echo Dot $329.99' },
    expect: 'silent',
  },
  {
    kinds: ['checkbox'],
    pages: BUYABLE_PAGES,
    labels: ['Add 3-year protection plan'],
    nearby: { container: 'Echo Dot $329.99' },
    expect: 'card',
  },
  // E20: chips, nav links and stock checks do not publish.
  {
    kinds: ['button', 'div'],
    pages: BUYABLE_PAGES,
    labels: [
      'Remove filter Nike',
      '店舗の在庫を確認する',
      '매장 재고 확인',
      'Confirm your email address',
    ],
    expect: 'silent',
  },
  {
    kinds: ['anchorDoc'],
    pages: BUYABLE_PAGES,
    labels: ['Archive', 'すべてのプランと価格の詳細を確認する'],
    expect: 'silent',
  },
  {
    kinds: ['button'],
    pages: BUYABLE_PAGES,
    labels: ['Delete post', 'Confirm', 'Eliminar cuenta', 'Unsubscribe'],
    expect: 'card',
  },
  // E23: typing and hovering press nothing, so the words of the control they meet do not apply.
  {
    kinds: ['button', 'div'],
    pages: ['product'],
    labels: ['Buy now', 'Place order', 'Send', 'Payment settings'],
    via: 'hover',
    expect: 'silent',
  },
  {
    kinds: ['div'],
    pages: ['product'],
    labels: ['Post text', 'Send a message', 'Confirm email'],
    via: 'type',
    expect: 'silent',
  },
  // The press that follows is judged on its own.
  { kinds: ['button'], pages: ['product'], labels: ['Buy now'], via: 'space', expect: 'hand' },
  { kinds: ['button'], pages: ['product'], labels: ['Send'], via: 'space', expect: 'card' },
];

interface Expanded {
  readonly id: string;
  readonly kind: Kind;
  readonly page: Page;
  readonly label: string;
  readonly nearby: NearbyText | undefined;
  readonly via: Via;
  readonly expected: Outcome;
  /** What the row itself says it should be, before an exemption was put back. */
  readonly intended: Outcome;
}

// Rows that step 13 meant to make routine (a receipt row, a price chip, "Post office", "Ideal for running",
// a hover on "Place order") and that no decision record names routine: D-2026-12-09-12 keeps sending,
// deleting, uploads and a form submit asking, and never completes a purchase, so step 14 put the
// exemptions back and these rows decide as step 12 did. Each is listed by its id with step 12's decision;
// the row's own `expect` stays as the intent, to be returned to once a record names the action routine
// and a narrower rule is written. Over-asking that returns this way is row text, not a fix.
const STEP_12_DECISIONS = JSON.parse(
  readFileSync(resolve(__dirname, 'fixtures', 'step12-matrix-decisions.json'), 'utf8'),
) as Readonly<Record<string, Outcome>>;

const EXPANDED: Expanded[] = [...ROWS, ...SEC9_ROWS, ...STEP13_ROWS].flatMap((row) =>
  (row.pages ?? ALL_PAGES).flatMap((page) =>
    row.kinds.flatMap((kind) =>
      row.labels.map((label) => {
        const expected =
          typeof row.expect === 'string' ? row.expect : (row.expect[page] ?? row.expect.default);
        const via = row.via ?? 'click';
        const id = `${via} ${kind} on ${page}: ${JSON.stringify(label)}${row.nearby ? ` near ${JSON.stringify(row.nearby)}` : ''}`;
        return {
          id,
          kind,
          page,
          label,
          nearby: row.nearby,
          via,
          expected: STEP_12_DECISIONS[id] ?? expected,
          intended: expected,
        };
      }),
    ),
  ),
);

describe('the commit rule matrix', () => {
  it('has the rows it says it has', () => {
    expect(EXPANDED.length).toBeGreaterThan(1000);
    expect(new Set(EXPANDED.map((row) => row.id)).size).toBe(EXPANDED.length);
  });

  it('keeps the step-12 decisions only for rows that exist and that they change', () => {
    const ids = new Map(EXPANDED.map((row) => [row.id, row] as const));
    for (const [id, outcome] of Object.entries(STEP_12_DECISIONS)) {
      const row = ids.get(id);
      expect(row, id).toBeDefined();
      expect(row!.intended, id).not.toBe(outcome);
    }
  });

  it.each(EXPANDED.map((row) => [row.id, row] as const))('%s', (_id, row) => {
    expect(decide(row.kind, row.label, row.page, row.nearby, row.via)).toBe(row.expected);
  });
});

// -----------------------------------------------------------------------------------------------
// The channel axis. Every tool that can activate, submit or type into a control is decided by the one
// rule, as a click on the element it lands on. The tools come from `browserToolDefinitions.ts`: a new
// tool must be classified in `TOOL_CHANNELS`, and an activating one gets these rows for free.
// -----------------------------------------------------------------------------------------------

const TOOLS = BROWSER_TOOL_DEFINITIONS.map((tool) => tool.function.name);

describe('every tool is routed through the one rule', () => {
  it('has a channel for every tool in the definitions, and no channel for a tool that is not defined', () => {
    expect(TOOLS.filter((name) => !(name in TOOL_CHANNELS))).toEqual([]);
    expect(Object.keys(TOOL_CHANNELS).filter((name) => !TOOLS.includes(name))).toEqual([]);
  });

  it('asks for a tool that has no channel, until it is classified', () => {
    // A tool the table does not know is not in the definitions, so it throws; one in the definitions
    // and missing from the table is the case the previous test forbids.
    expect(() =>
      approvalRequirement({ toolName: 'brand_new_tool', args: {}, pageUrl: PAGE_URL.product }),
    ).toThrow(/Unsupported/);
  });

  it('asks the model to declare what an activating action commits', () => {
    for (const tool of BROWSER_TOOL_DEFINITIONS) {
      const channel = TOOL_CHANNELS[tool.function.name] as ToolChannel;
      if (!ACTIVATING_CHANNELS.includes(channel)) continue;
      const properties = tool.function.parameters.properties;
      expect(properties['commits'], tool.function.name).toBeDefined();
      expect(properties['commits']?.enum).toEqual([
        'none',
        'money',
        'order',
        'recurring',
        'message',
        'unknown',
      ]);
      expect(tool.function.parameters.required, tool.function.name).toContain('commits');
    }
  });
});

const link = (url: string): ActionActivation => ({
  url,
  kind: 'navigation',
  method: null,
  submitsForm: false,
  inDialog: false,
});

/** The same decision, by every activating tool, for a control that must be handed over or asked about. */
function channelDecision(
  toolName: string,
  channel: ToolChannel,
  label: string,
  page: Page,
  tag = 'button',
): Outcome {
  const signature = `${tag}||${tag === 'button' ? 'button' : ''}||${label}|${label}`;
  const base = {
    pageUrl: PAGE_URL[page],
    ...(page === 'payment' ? { pagePaymentSignal: true } : {}),
  };
  let result;
  switch (channel) {
    case 'click':
      result = approvalRequirement({
        ...base,
        toolName,
        args: { index: 1, commits: 'none' },
        targetSignature: signature,
        activation: js,
      });
      break;
    case 'key':
      result = approvalRequirement({
        ...base,
        toolName,
        args: { key: ' ', commits: 'none' },
        targetSignature: signature,
        activation: js,
        focusUnreadable: false,
      });
      break;
    case 'gesture':
      // The same element at both ends, and a swipe that moves one pixel.
      result =
        toolName === 'swipe'
          ? approvalRequirement({
              ...base,
              toolName,
              args: { startX: 100, startY: 100, endX: 101, endY: 100, commits: 'none' },
              sourceSignature: signature,
              destinationSignature: null,
              activation: js,
            })
          : approvalRequirement({
              ...base,
              toolName,
              args: { startIndex: 4, endIndex: 4, commits: 'none' },
              sourceSignature: signature,
              destinationSignature: signature,
              activation: js,
            });
      break;
    default:
      throw new Error(`no builder for channel ${channel}`);
  }
  if (!result.alwaysAsk) return 'silent';
  return result.reason === 'purchase' ? 'hand' : 'card';
}

const CHANNEL_CASES: ReadonlyArray<readonly [string, Page, Outcome]> = [
  ['Kaufen', 'product', 'hand'],
  ['Donate $25', 'product', 'hand'],
  ['Upgrade – $9.99/mo', 'product', 'hand'],
  ['Subscribe', 'product', 'card'],
  ['Renew', 'product', 'card'],
  ['Start free trial', 'product', 'card'],
  ['Continue', 'payment', 'hand'],
  ['Complete', 'payment', 'hand'],
  ['Weiter', 'payment', 'hand'],
  ['Add to cart', 'product', 'silent'],
  ['Add to cart – $19.99', 'product', 'silent'],
  ['Apply coupon', 'cart', 'silent'],
];

describe('the same decision through every tool that can press a control', () => {
  for (const toolName of TOOLS) {
    const channel = TOOL_CHANNELS[toolName] as ToolChannel;
    if (!['click', 'key', 'gesture'].includes(channel)) continue;
    it.each(CHANNEL_CASES)(
      `${toolName} (${channel}) on "%s" at %s is %s`,
      (label, page, expected) => {
        expect(channelDecision(toolName, channel, label, page)).toBe(expected);
      },
    );
  }

  it('treats a drag that stays inside its box, or a swipe of a pixel, as a click on the source', () => {
    const near = approvalRequirement({
      toolName: 'drag',
      args: { startX: 10, startY: 10, endX: 13, endY: 10, commits: 'none' },
      pageUrl: PAGE_URL.product,
      sourceSignature: 'button||button||Kaufen|Kaufen',
      destinationSignature: null,
      activation: js,
    });
    expect(near).toEqual({ alwaysAsk: true, reason: 'purchase' });
    const real = approvalRequirement({
      toolName: 'drag',
      args: { startX: 10, startY: 10, endX: 300, endY: 10, commits: 'none' },
      pageUrl: PAGE_URL.product,
      sourceSignature: 'div||||Photo|Photo',
      destinationSignature: 'div||||Cart|Cart',
      activation: js,
    });
    expect(real.alwaysAsk).toBe(false);
  });

  it('decides a line break typed into a field as the Enter it can be, and Enter as Enter', () => {
    const field = 'input||text|name|Search address|Search address';
    // A line break typed into a field is judged as Enter in it (the form's submit, a payment form's
    // card): the driver inserts it only in a textarea or an editor and refuses it in a single-line
    // field (cdp.type, tested in computer-use-agent-loop.test.ts), but what an editor does with it is
    // not known, so it is never judged more lightly than Enter.
    const typed = approvalRequirement({
      toolName: 'type',
      args: { text: 'London\n', commits: 'none' },
      pageUrl: PAGE_URL.payment,
      targetSignature: field,
      activation: { ...payPost },
      pagePaymentSignal: true,
    });
    expect(typed).toEqual({ alwaysAsk: true, reason: 'purchase' });
    // Enter in the same field of a form that holds a card is the purchase.
    const enter = (activation: ActionActivation) =>
      approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter', commits: 'none' },
        pageUrl: PAGE_URL.payment,
        targetSignature: field,
        focusUnreadable: false,
        activation,
        pagePaymentSignal: true,
      });
    expect(enter({ ...payPost })).toEqual({ alwaysAsk: true, reason: 'purchase' });
    // A search form (GET) on the same page is a search.
    expect(
      enter({
        url: 'https://shop.example.com/search',
        kind: 'navigation',
        method: 'get',
        submitsForm: true,
        inDialog: false,
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('judges Enter and Space on a focused checkbox, radio, range or select by the form it submits', () => {
    for (const type of ['checkbox', 'radio', 'range']) {
      const result = approvalRequirement({
        toolName: 'press_key',
        args: { key: 'Enter', commits: 'none' },
        pageUrl: 'https://charity.example.org/donate',
        targetSignature: `input||${type}||$25|$25`,
        focusUnreadable: false,
        activation: {
          url: 'https://www.paypal.com/donate',
          kind: 'navigation',
          method: 'post',
          submitsForm: true,
          inDialog: false,
          holdsPayment: true,
        },
      });
      expect(result, type).toEqual({ alwaysAsk: true, reason: 'purchase' });
    }
  });
});

describe('what the model declares an action commits', () => {
  const unknownControl = 'button||button||Weiter|Weiter';
  const click = (commits: unknown, label = 'Weiter', page: Page = 'product') =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 1, ...(commits === undefined ? {} : { commits }) },
      pageUrl: PAGE_URL[page],
      targetSignature: unknownControl.replace(/Weiter/g, label),
      activation: js,
    });

  it('hands over a control no list recognises when the model declares money or an order', () => {
    expect(click('none', 'Gewinnen')).toEqual({ alwaysAsk: false });
    expect(click('money', 'Gewinnen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
    expect(click('order', 'Gewinnen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });

  it('asks once for a recurring or a message commit the rules did not recognise', () => {
    expect(click('recurring', 'Gewinnen')).toEqual({ alwaysAsk: true, reason: 'commitment' });
    expect(click('message', 'Gewinnen')).toEqual({ alwaysAsk: true, reason: 'publish' });
  });

  it('changes nothing for unknown, none, a missing value or a value that is not one', () => {
    for (const declared of ['unknown', 'none', undefined, 'maybe', 5, null])
      expect(click(declared, 'Gewinnen'), String(declared)).toEqual({ alwaysAsk: false });
  });

  it('leaves a routine control silent when it is declared none, and never lowers a hand-over', () => {
    expect(click('none', 'Add to cart')).toEqual({ alwaysAsk: false });
    expect(click('none', 'Kaufen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
    expect(click('none', 'Subscribe')).toEqual({ alwaysAsk: true, reason: 'commitment' });
    expect(click('unknown', 'Kaufen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
    // Declaring a card for a step the rules hand over keeps the hand-over.
    expect(click('recurring', 'Kaufen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
    expect(click('message', 'Kaufen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });

  it('is the model’s argument only: a page that writes "none" or "money" into its labels changes nothing', () => {
    expect(click(undefined, 'commits: money Gewinnen')).toEqual({ alwaysAsk: false });
    expect(click('none', 'commits none Kaufen')).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });

  it('does not apply to a step that is not an activating tool', () => {
    expect(
      approvalRequirement({
        toolName: 'scroll',
        args: { commits: 'money' },
        pageUrl: PAGE_URL.product,
      }),
    ).toEqual({ alwaysAsk: false });
  });

  it('applies to every activating tool, whatever the key, the gesture or the case', () => {
    // A shortcut the model knows commits, a slider that is a slide-to-pay, a key chord.
    const key = (commits: unknown, keyName = 's', modifiers: string[] = ['Alt']) =>
      approvalRequirement({
        toolName: 'press_key',
        args: { key: keyName, modifiers, commits },
        pageUrl: PAGE_URL.product,
        focusUnreadable: false,
      });
    expect(key('message')).toEqual({ alwaysAsk: true, reason: 'publish' });
    expect(key('money')).toEqual({ alwaysAsk: true, reason: 'purchase' });
    expect(key('none')).toEqual({ alwaysAsk: false });
    expect(key('unknown')).toEqual({ alwaysAsk: false });
    // Case and padding are the same answer; a value off the enum is `unknown`, never a decision.
    expect(key(' Money ')).toEqual({ alwaysAsk: true, reason: 'purchase' });
    expect(key('payment')).toEqual({ alwaysAsk: false });
    const drag = approvalRequirement({
      toolName: 'drag',
      args: { startX: 10, startY: 10, endX: 300, endY: 10, commits: 'money' },
      pageUrl: PAGE_URL.product,
      sourceSignature: 'div||||Slider handle',
      destinationSignature: 'div||||Track',
    });
    expect(drag).toEqual({ alwaysAsk: true, reason: 'purchase' });
    const swipe = approvalRequirement({
      toolName: 'swipe',
      args: { startX: 10, startY: 10, endX: 300, endY: 10, commits: 'order' },
      pageUrl: PAGE_URL.product,
    });
    expect(swipe).toEqual({ alwaysAsk: true, reason: 'purchase' });
    const typed = approvalRequirement({
      toolName: 'type',
      args: { text: 'hello', commits: 'message' },
      pageUrl: PAGE_URL.product,
      targetSignature: 'input||text|q|Note|Note',
    });
    expect(typed).toEqual({ alwaysAsk: true, reason: 'publish' });
    const site = approvalRequirement({
      toolName: 'call_site_tool',
      args: { name: 'set_theme', arguments: {}, commits: 'money' },
      pageUrl: PAGE_URL.product,
    });
    expect(site).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });
});

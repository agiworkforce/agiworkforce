/**
 * Where a store-billed customer requests a refund or manages a subscription.
 * The App Store and Google Play take these payments, so they decide refunds
 * under their own rules (D-2026-12-13-06); nothing here refunds through Stripe.
 *
 * Sources, read 2026-12-13: Apple, "Request a refund for apps or content that
 * you bought from Apple" (support.apple.com/en-us/118223); Google, "Request a
 * refund on Google Play" (support.google.com/googleplay/answer/15574897); "Cancel a
 * subscription from Apple" (support.apple.com/en-us/118428); "Cancel, pause, or
 * change a subscription on Google Play" (support.google.com/googleplay/answer/7018481).
 */

export type SupportStoreSource = 'apple' | 'google';

export interface StoreRefundRoute {
  store: 'App Store' | 'Google Play';
  /** Where the customer asks the store for a refund. */
  refund: string;
  /** Where the customer cancels or changes the store subscription. */
  manage: string;
  /** One customer-ready sentence. */
  explanation: string;
}

const ROUTES: Readonly<Record<SupportStoreSource, StoreRefundRoute>> = {
  apple: {
    store: 'App Store',
    refund: 'https://reportaproblem.apple.com/',
    manage: 'https://support.apple.com/en-us/118428',
    explanation:
      'Apple took this payment, so only Apple can refund it. Sign in at reportaproblem.apple.com, choose "Request a refund", pick the reason and the purchase; Apple decides under its own rules and usually updates you within 24 to 48 hours.',
  },
  google: {
    store: 'Google Play',
    refund: 'https://support.google.com/googleplay?p=refundAWF',
    manage: 'https://play.google.com/store/account/subscriptions',
    explanation:
      'Google Play took this payment, so only Google can refund it. On play.google.com open your profile, then Payments & subscriptions, Budget & order history, find the order and choose "Report a problem"; Google decides under its own rules, usually within one to four days.',
  },
};

export function storeRefundRouteOf(source: SupportStoreSource): StoreRefundRoute {
  return ROUTES[source];
}

/** The store of a filed store charge id `mobile_iap:<ios|android>:<transaction>`. */
export function storeSourceOfPlatform(platform: string): SupportStoreSource | null {
  if (platform === 'ios') return 'apple';
  if (platform === 'android') return 'google';
  return null;
}

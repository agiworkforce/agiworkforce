import { describe, expect, it } from 'vitest';

import {
  UNKNOWN_PURCHASE_COUNTRY,
  autoReloadConsentText,
  purchasedCreditExpiresAt,
  purchasedCreditExpiryRule,
  purchasedCreditLifetimeLine,
  purchasedCreditMetadata,
} from '../billing-topups';
import { mobileIapCountrySellsTopUps, mobileIapStorefrontSellsTopUps } from '../mobile-iap';

const PURCHASED_AT = new Date('2027-01-15T10:30:00.000Z');

describe('purchased credit lifetime (owner decision 2026-12-02)', () => {
  it('expires a US web pack 12 months after purchase, with a 30-day reminder', () => {
    expect(purchasedCreditExpiryRule('US', 'web')).toMatchObject({ months: 12, reminderDays: 30 });
    expect(purchasedCreditExpiresAt('US', PURCHASED_AT, 'web')?.toISOString()).toBe(
      '2028-01-15T10:30:00.000Z',
    );
  });

  it('keeps a Japanese pack at 6 months with a 7-day reminder, never lengthened', () => {
    expect(purchasedCreditExpiryRule('JP', 'web')).toMatchObject({ months: 6, reminderDays: 7 });
    expect(purchasedCreditExpiresAt('JP', PURCHASED_AT, 'web')?.toISOString()).toBe(
      '2027-07-15T10:30:00.000Z',
    );
  });

  it('expires a web pack with no billing country on the web rule, recording the unknown code', () => {
    expect(purchasedCreditMetadata(null, PURCHASED_AT, 'web')).toEqual({
      purchase_country: UNKNOWN_PURCHASE_COUNTRY,
      purchase_expires_at: '2028-01-15T10:30:00.000Z',
    });
  });

  it('records a US web pack with both keys, so the ledger opens an expiring lot', () => {
    expect(purchasedCreditMetadata('us', PURCHASED_AT, 'web')).toEqual({
      purchase_country: 'US',
      purchase_expires_at: '2028-01-15T10:30:00.000Z',
    });
  });

  it('never expires a store pack, so the ledger opens no expiring lot for it', () => {
    expect(purchasedCreditExpiryRule('US', 'store')).toBeNull();
    expect(purchasedCreditExpiryRule(null, 'store')).toBeNull();
    expect(purchasedCreditMetadata('US', PURCHASED_AT, 'store')).toEqual({
      purchase_country: 'US',
    });
    expect(purchasedCreditMetadata(null, PURCHASED_AT, 'store')).toEqual({});
  });

  it('keeps store packs on sale outside Japan and unsold in Japan, whatever the web rule says', () => {
    expect(mobileIapCountrySellsTopUps('US')).toBe(true);
    expect(mobileIapStorefrontSellsTopUps('USA')).toBe(true);
    expect(mobileIapCountrySellsTopUps('JP')).toBe(false);
    expect(mobileIapStorefrontSellsTopUps('JPN')).toBe(false);
  });

  it('clamps to the last day of a shorter month', () => {
    expect(
      purchasedCreditExpiresAt('US', new Date('2027-02-28T00:00:00.000Z'), 'web')?.toISOString(),
    ).toBe('2028-02-28T00:00:00.000Z');
    expect(
      purchasedCreditExpiresAt('JP', new Date('2027-08-31T00:00:00.000Z'), 'web')?.toISOString(),
    ).toBe('2028-02-29T00:00:00.000Z');
  });

  it('states each channel in one line', () => {
    expect(purchasedCreditLifetimeLine('web')).toBe(
      'Purchased credits expire 12 months after purchase, or 6 months in Japan.',
    );
    expect(purchasedCreditLifetimeLine('web', 'US')).toBe(
      'Purchased credits expire 12 months after purchase.',
    );
    expect(purchasedCreditLifetimeLine('web', 'JP')).toBe(
      'Purchased credits in Japan expire 6 months after purchase.',
    );
    expect(purchasedCreditLifetimeLine('store')).toBe('Purchased credits don’t expire.');
  });

  it('puts the web line in the auto-reload consent', () => {
    const text = autoReloadConsentText({
      amountUsd: 20,
      thresholdCredits: 100,
      card: { brand: 'visa', last4: '4242' },
    });
    expect(text).toContain(
      'Purchased credits expire 12 months after purchase, or 6 months in Japan.',
    );
  });
});

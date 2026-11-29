import { describe, expect, it } from 'vitest';

import {
  CHECKOUT_TAX_POLICY,
  buildCheckoutLocalizationParams,
  buildCheckoutTaxParams,
  buildPaymentIntentTaxCalculationParams,
  describeSessionTax,
  priceTaxBehaviorForCurrency,
} from './tax-policy';

describe('buildCheckoutTaxParams', () => {
  it('asks Stripe Tax to calculate tax and to collect a business tax id', () => {
    expect(buildCheckoutTaxParams({ hasExistingCustomer: false })).toMatchObject({
      automatic_tax: { enabled: true },
      tax_id_collection: { enabled: true },
    });
  });

  it('collects a full billing address so the tax invoice can carry one', () => {
    expect(buildCheckoutTaxParams({ hasExistingCustomer: true }).billing_address_collection).toBe(
      'required',
    );
  });

  it('sets customer_update.name for an existing customer, which Stripe REQUIRES with tax_id_collection', () => {
    expect(buildCheckoutTaxParams({ hasExistingCustomer: true }).customer_update).toEqual({
      address: 'auto',
      name: 'auto',
    });
  });

  it('omits customer_update entirely when no customer is attached', () => {
    expect(buildCheckoutTaxParams({ hasExistingCustomer: false }).customer_update).toBeUndefined();
  });

  it('keeps USD prices tax-exclusive, which is what /terms tells the customer', () => {
    expect(priceTaxBehaviorForCurrency('usd')).toBe('exclusive');
    expect(priceTaxBehaviorForCurrency('USD')).toBe('exclusive');
    expect(CHECKOUT_TAX_POLICY.persistsTaxIdentifiers).toBe(false);
  });

  it('keeps every currency tax-exclusive: no price includes tax, India included', () => {
    for (const currency of ['inr', 'eur', 'gbp', 'jpy', 'cad', 'aud']) {
      expect(priceTaxBehaviorForCurrency(currency)).toBe('exclusive');
    }
    expect(CHECKOUT_TAX_POLICY.defaultPriceMode).toBe('exclusive');
  });
});

describe('buildCheckoutLocalizationParams', () => {
  it('turns on Adaptive Pricing for the session', () => {
    expect(buildCheckoutLocalizationParams()).toEqual({ adaptive_pricing: { enabled: true } });
  });
});

describe('buildPaymentIntentTaxCalculationParams', () => {
  it.each([
    ['inr', 'exclusive'],
    ['usd', 'exclusive'],
  ] as const)('marks a %s line item %s', (currency, behavior) => {
    const params = buildPaymentIntentTaxCalculationParams({
      customerId: 'cus_1',
      currency,
      amountMinor: 39_900,
      reference: 'ref',
    });
    expect(params.line_items[0]?.tax_behavior).toBe(behavior);
  });
});

describe('describeSessionTax', () => {
  it('treats a completed calculation of zero as collected, not as a failure', () => {
    const outcome = describeSessionTax({
      id: 'cs_1',
      automatic_tax: { enabled: true, status: 'complete' },
      total_details: { amount_tax: 0 },
      customer_details: { tax_ids: [{ type: 'eu_vat', value: 'DE123456789' }] },
    } as never);

    expect(outcome).toEqual({
      status: 'complete',
      calculated: true,
      taxAmountMinor: 0,
      taxIdTypes: ['eu_vat'],
    });
  });

  it('never surfaces the tax id VALUE, only its type', () => {
    const outcome = describeSessionTax({
      id: 'cs_2',
      automatic_tax: { enabled: true, status: 'complete' },
      total_details: { amount_tax: 400 },
      customer_details: { tax_ids: [{ type: 'gb_vat', value: 'GB123456789' }] },
    } as never);

    expect(JSON.stringify(outcome)).not.toContain('GB123456789');
    expect(outcome.taxAmountMinor).toBe(400);
  });

  it('reports a failed calculation as uncollected', () => {
    expect(
      describeSessionTax({
        id: 'cs_3',
        automatic_tax: { enabled: true, status: 'failed' },
        total_details: { amount_tax: 0 },
      } as never),
    ).toMatchObject({ status: 'failed', calculated: false, taxAmountMinor: null });
  });

  it('reports a missing buyer location as uncollected', () => {
    expect(
      describeSessionTax({
        id: 'cs_4',
        automatic_tax: { enabled: true, status: 'requires_location_inputs' },
      } as never),
    ).toMatchObject({ status: 'requires_location_inputs', calculated: false });
  });

  it('reports a session created without automatic tax at all', () => {
    expect(
      describeSessionTax({ id: 'cs_5', automatic_tax: { enabled: false, status: null } } as never),
    ).toMatchObject({ status: 'not_requested', calculated: false });
    expect(describeSessionTax({ id: 'cs_6' } as never)).toMatchObject({
      status: 'not_requested',
      calculated: false,
    });
  });
});

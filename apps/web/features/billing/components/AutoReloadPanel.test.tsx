import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as BillingAccountModule from '../services/billing-account';

vi.mock('../services/billing-account', async (importOriginal) => ({
  ...(await importOriginal<typeof BillingAccountModule>()),
  PaymentMethodRequiredError: class PaymentMethodRequiredError extends Error {},
  saveAutoReload: vi.fn(),
  fetchAutoReload: vi.fn(async () => ({
    enabled: false,
    thresholdCredits: 500,
    amountUsd: 25,
    paymentMethod: { brand: 'visa', last4: '4242' },
    consent: null,
    lastFailure: null,
  })),
}));

import { AutoReloadPanel } from './AutoReloadPanel';

describe('AutoReloadPanel', () => {
  beforeEach(() => {
    document.documentElement.lang = 'es';
  });
  afterEach(() => {
    document.documentElement.lang = 'en';
  });

  it('marks the charge authorization as English, whatever language the page is in', async () => {
    render(<AutoReloadPanel onAddPaymentMethod={vi.fn()} portalPending={false} />);
    fireEvent.click(await screen.findByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    const terms = await screen.findByText(/you authorize .* to charge your default card/i);
    expect(terms.closest('[lang]')).toHaveAttribute('lang', 'en');
  });
});

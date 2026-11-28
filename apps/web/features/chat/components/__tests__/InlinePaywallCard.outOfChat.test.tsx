import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InlinePaywallCard, paywallRecoveryLabel } from '../InlinePaywallCard';

describe('recoveries that clear outside the chat', () => {
  it('names each button for what it does', () => {
    expect(paywallRecoveryLabel('manage_billing', 'basic')).toBe('Manage billing');
    expect(paywallRecoveryLabel('contact_support', 'basic')).toBe('Contact support');
  });

  it('does not headline a support recovery as an upgrade or badge a plan', () => {
    render(
      <InlinePaywallCard
        feature="token_cap"
        currentTier="max_15x"
        requiredTier="basic"
        recoveryAction="contact_support"
        showUpgradeCta
        onUpgrade={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(screen.queryByText(/^Upgrade to/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Contact support' })).toBeTruthy();
  });
});

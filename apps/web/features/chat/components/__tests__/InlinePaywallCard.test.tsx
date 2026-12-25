import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  InlinePaywallCard,
  normalizePaywallFeature,
  normalizeRequiredTier,
} from '../InlinePaywallCard';
import type { PaywallFeature, RequiredTier, UserTier } from '../InlinePaywallCard';
import type { PaywallRecoveryAction } from '../InlinePaywallCard';
import { MANAGED_USAGE_LIMITS, getBillingPlanPricing } from '@agiworkforce/types';

const PLAN_LABEL = {
  max: getBillingPlanPricing('max').label,
  ultra: getBillingPlanPricing('ultra').label,
  premium: getBillingPlanPricing('premium').label,
} as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeProps(
  overrides: Partial<{
    feature: PaywallFeature;
    currentTier: UserTier;
    requiredTier: RequiredTier;
    reason: string;
    recoveryAction: PaywallRecoveryAction;
    onUpgrade: () => void;
    onDismiss: () => void;
  }> = {},
) {
  return {
    feature: 'web_search' as PaywallFeature,
    currentTier: 'free' as UserTier,
    requiredTier: 'premium' as RequiredTier,
    onUpgrade: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('InlinePaywallCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  // Copy per feature x tier combos
  // -------------------------------------------------------------------------

  describe('headline copy', () => {
    // G11: the headline now discloses the required tier's published monthly
    // price (Gemini benchmark: "Get 5x more usage with AI Ultra.
    // $99.99/month"), read via the same getBillingPlanPricing/getPlanPriceUsd
    // call the component already made for the tier label.
    const cases: Array<[PaywallFeature, RequiredTier, string]> = [
      ['web_search', 'premium', 'Upgrade to Premium, $20/mo for web search'],
      ['video_generation', 'ultra', `Upgrade to ${PLAN_LABEL.ultra}, $200/mo for video generation`],
      ['opus_5', 'max', `Upgrade to ${PLAN_LABEL.max}, $100/mo for Opus access`],
      ['computer_use', 'premium', `Upgrade to ${PLAN_LABEL.premium}, $20/mo for computer use`],
      ['deep_research', 'max', `Upgrade to ${PLAN_LABEL.max}, $100/mo for deep research`],
      [
        'image_quota',
        'premium',
        `Upgrade to ${PLAN_LABEL.premium}, $20/mo for more image generation`,
      ],
      // Models and features, not more usage: Free is more generous than
      // Premium in its shorter windows until the plan numbers are revised (D-2026-12-02-05).
      // Both cards read PAYWALL_FEATURE_COPY.
      ['token_cap', 'premium', 'Upgrade to Premium, $20/mo for more models and features'],
      ['mcp', 'premium', 'Upgrade to Premium, $20/mo for MCP server support'],
    ];

    it.each(cases)(
      'feature=%s requiredTier=%s renders "%s"',
      (feature, requiredTier, expectedHeadline) => {
        render(<InlinePaywallCard {...makeProps({ feature, requiredTier })} />);
        expect(screen.getByText(expectedHeadline, { exact: false })).toBeInTheDocument();
      },
    );
  });

  describe('plan usage', () => {
    it('states how much more the plan it sells gives, not its credit counts', () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'ultra' })} />);
      const weeklyMultiple =
        MANAGED_USAGE_LIMITS.ultra.weeklyCredits / MANAGED_USAGE_LIMITS.premium.weeklyCredits;
      expect(MANAGED_USAGE_LIMITS.ultra.fiveHourCredits).toBeNull();
      expect(
        screen.getByText(`${weeklyMultiple}x more weekly usage than ${PLAN_LABEL.premium}.`),
      ).toBeInTheDocument();
      expect(screen.queryByText(/more usage per session/)).toBeNull();
      expect(screen.queryByText(/credits per 5 hours/)).toBeNull();
    });

    it('compares Premium with no plan, since Free now has as much usage', () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'premium' })} />);
      expect(screen.queryByText(/more usage/)).toBeNull();
      expect(screen.queryByText(/than Free/)).toBeNull();
    });

    it('states no plan usage when the way out is not a plan', () => {
      render(
        <InlinePaywallCard
          {...makeProps({ requiredTier: 'ultra', recoveryAction: 'manage_billing' })}
        />,
      );
      expect(screen.queryByText(/more usage/)).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Tier badge
  // -------------------------------------------------------------------------

  describe('tier badge', () => {
    it('shows "Premium" badge for premium tier', () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'premium' })} />);
      expect(screen.getByText('Premium')).toBeInTheDocument();
    });

    it(`shows "${PLAN_LABEL.max}" badge for max tier`, () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'max' })} />);
      expect(screen.getByText(`${PLAN_LABEL.max}`)).toBeInTheDocument();
    });

    it(`shows "${PLAN_LABEL.ultra}" badge for ultra tier`, () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'ultra' })} />);
      expect(screen.getByText(`${PLAN_LABEL.ultra}`)).toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // G11 price disclosure edge cases: per-seat suffix, and the deliberately
  // priceless contract tier.
  // -------------------------------------------------------------------------

  describe('price suffix edge cases', () => {
    it('shows the per-seat rate for the per-seat Team tier', () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'team' })} />);
      expect(
        screen.getByRole('button', { name: 'Upgrade to Team, $25/seat/mo' }),
      ).toBeInTheDocument();
    });

    it('never prints a number for the contract-priced Enterprise tier', () => {
      render(<InlinePaywallCard {...makeProps({ requiredTier: 'enterprise' })} />);
      const button = screen.getByRole('button', { name: 'Upgrade to Enterprise' });
      expect(button).toBeInTheDocument();
      expect(button.textContent).not.toMatch(/\$/);
    });
  });

  // -------------------------------------------------------------------------
  // CTA interactions
  // -------------------------------------------------------------------------

  describe('onUpgrade fires on upgrade click', () => {
    it('calls onUpgrade when upgrade button is clicked', () => {
      const onUpgrade = vi.fn();
      render(<InlinePaywallCard {...makeProps({ onUpgrade })} />);

      const upgradeButton = screen.getByRole('button', { name: /upgrade to premium/i });
      fireEvent.click(upgradeButton);

      expect(onUpgrade).toHaveBeenCalledTimes(1);
    });

    it('offers subscription copy for an account with no active plan', () => {
      render(
        <InlinePaywallCard
          {...makeProps({
            feature: 'video_generation',
            requiredTier: 'ultra',
            recoveryAction: 'subscribe',
          })}
        />,
      );

      expect(
        screen.getByText(`Subscribe to ${PLAN_LABEL.ultra}, $200/mo for video generation`, {
          exact: false,
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: `Subscribe to ${PLAN_LABEL.ultra}, $200/mo` }),
      ).toBeInTheDocument();
    });

    it('offers billing repair instead of an upgrade to an inactive subscriber', () => {
      const onUpgrade = vi.fn();
      render(
        <InlinePaywallCard
          {...makeProps({
            feature: 'video_generation',
            requiredTier: 'ultra',
            recoveryAction: 'manage_billing',
            reason: 'Your subscription is past_due. Please update your payment method.',
            onUpgrade,
          })}
        />,
      );

      expect(screen.getByText('Update billing to continue video generation')).toBeInTheDocument();
      expect(screen.queryByText(`Upgrade to ${PLAN_LABEL.ultra}`, { exact: false })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Manage billing' }));
      expect(onUpgrade).toHaveBeenCalledTimes(1);
    });

    it('offers usage details without advertising a same-tier upgrade', () => {
      render(
        <InlinePaywallCard
          {...makeProps({
            feature: 'token_cap',
            currentTier: 'ultra',
            requiredTier: 'ultra',
            recoveryAction: 'view_usage',
            reason: `Your ${PLAN_LABEL.ultra} usage for this billing period is used up.`,
          })}
        />,
      );

      expect(screen.getByRole('button', { name: 'View usage' })).toBeInTheDocument();
      expect(screen.queryByText(`Upgrade to ${PLAN_LABEL.ultra}`, { exact: false })).toBeNull();
    });

    // QA-037: an Ultra subscriber whose credit account had no allocation read
    // as "budget exhausted", and the card answered with "Upgrade to" the
    // cheapest plan. The card is handed the current tier; it must use it.
    it('never offers a tier the subscriber already holds', () => {
      render(
        <InlinePaywallCard
          {...makeProps({
            feature: 'token_cap',
            currentTier: 'ultra',
            requiredTier: 'premium',
            recoveryAction: 'upgrade',
          })}
        />,
      );

      expect(screen.queryByText('Upgrade to Premium', { exact: false })).toBeNull();
      expect(screen.getByRole('button', { name: 'View usage' })).toBeInTheDocument();
    });

    it('never offers a subscribe CTA to a subscriber above the required tier', () => {
      render(
        <InlinePaywallCard
          {...makeProps({
            feature: 'web_search',
            currentTier: 'max',
            requiredTier: 'premium',
            recoveryAction: 'subscribe',
          })}
        />,
      );

      expect(screen.queryByText('Subscribe to', { exact: false })).toBeNull();
      expect(screen.getByRole('button', { name: 'View usage' })).toBeInTheDocument();
    });

    it('still offers a genuine upgrade when the required tier is above the current one', () => {
      render(
        <InlinePaywallCard
          {...makeProps({
            feature: 'web_search',
            currentTier: 'free',
            requiredTier: 'premium',
            recoveryAction: 'upgrade',
          })}
        />,
      );

      expect(
        screen.getByRole('button', { name: new RegExp(`Upgrade to ${PLAN_LABEL.premium}`) }),
      ).toBeInTheDocument();
    });

    it('does not render a pricing navigation link for the upgrade action', () => {
      render(
        <InlinePaywallCard {...makeProps({ feature: 'web_search', requiredTier: 'premium' })} />,
      );

      expect(screen.queryByRole('link', { name: /upgrade/i })).not.toBeInTheDocument();
    });
  });

  describe('untrusted paywall metadata', () => {
    it('normalizes legacy and invalid required tiers, and a removed plan, to the lowest plan on sale', () => {
      expect(normalizeRequiredTier('hobby')).toBe('premium');
      expect(normalizeRequiredTier('not-a-plan')).toBe('premium');
      expect(normalizeRequiredTier('basic')).toBe('premium');
      expect(normalizeRequiredTier('ultra')).toBe('ultra');
    });

    it('normalizes unknown feature identifiers to a safe generic capability', () => {
      expect(normalizePaywallFeature('future_server_feature')).toBe('paid_capability');
      expect(normalizePaywallFeature('web_search')).toBe('web_search');
    });
  });

  describe('onDismiss fires on Try-later click', () => {
    it('calls onDismiss when Try later button is clicked', () => {
      const onDismiss = vi.fn();
      render(<InlinePaywallCard {...makeProps({ onDismiss })} />);

      const dismissBtn = screen.getByRole('button', { name: /try later/i });
      fireEvent.click(dismissBtn);

      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not call onUpgrade when Try later is clicked', () => {
      const onUpgrade = vi.fn();
      const onDismiss = vi.fn();
      render(<InlinePaywallCard {...makeProps({ onUpgrade, onDismiss })} />);

      fireEvent.click(screen.getByRole('button', { name: /try later/i }));

      expect(onUpgrade).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Optional reason line
  // -------------------------------------------------------------------------

  describe('reason prop', () => {
    it('renders reason text when provided', () => {
      render(<InlinePaywallCard {...makeProps({ reason: '10/10 images used this month' })} />);
      expect(screen.getByText('10/10 images used this month')).toBeInTheDocument();
    });

    it('does not render a reason paragraph when reason is omitted', () => {
      const { container } = render(<InlinePaywallCard {...makeProps()} />);
      const paras = [...container.querySelectorAll('p.text-muted-foreground')];
      expect(paras.map((para) => para.textContent)).toEqual([]);
    });

    it('does not render a reason paragraph when reason is an empty string', () => {
      const { container } = render(<InlinePaywallCard {...makeProps({ reason: '' })} />);
      const paras = [...container.querySelectorAll('p.text-muted-foreground')];
      expect(paras.map((para) => para.textContent)).toEqual([]);
    });

    it('renders reason text when reason is a non-empty string', () => {
      render(
        <InlinePaywallCard {...makeProps({ reason: 'You have reached your monthly token cap' })} />,
      );
      expect(screen.getByText('You have reached your monthly token cap')).toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Accessibility
  // -------------------------------------------------------------------------

  describe('accessibility', () => {
    it('card has an aria-labelledby pointing to the title element', () => {
      const { container } = render(<InlinePaywallCard {...makeProps()} />);
      const section = container.querySelector('[aria-labelledby="paywall-card-title"]');
      expect(section).toBeInTheDocument();
      const titleEl = document.getElementById('paywall-card-title');
      expect(titleEl).toBeInTheDocument();
    });
  });
});

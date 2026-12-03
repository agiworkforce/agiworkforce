import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  BILLING_PLAN_PRICING,
  PLAN_LABEL,
  getPublishedPlanPricePerMonthUsd,
  managedUsageComparisonLines,
  type UIPlanTier,
} from '@agiworkforce/types';
import { PlanCard } from './PlanCard';

const PAID_TIERS = ['basic', 'pro', 'max', 'max_15x', 'team'] as const;
// The usage catalog decides which paid plans are measured against another; the cards follow it.
const COMPARED_TIERS = PAID_TIERS.filter((tier) => managedUsageComparisonLines(tier).length > 0);
const UNCOMPARED_TIERS = PAID_TIERS.filter(
  (tier) => managedUsageComparisonLines(tier).length === 0,
);

function bulletTexts(): string[] {
  return screen.getAllByRole('listitem').map((item) => item.textContent ?? '');
}

describe('PlanCard', () => {
  it.each(['local', 'free', ...PAID_TIERS] as const)(
    'claims nothing unlimited on the %s card',
    (tier) => {
      render(<PlanCard tier={tier} isCurrentPlan={false} onCtaClick={vi.fn()} />);

      expect(bulletTexts().join('\n')).not.toMatch(/unlimited/i);
    },
  );

  it('compares at least one paid plan and leaves at least one uncompared', () => {
    expect(COMPARED_TIERS.length).toBeGreaterThan(0);
    expect(UNCOMPARED_TIERS).toContain('basic');
  });

  it.each(COMPARED_TIERS)(
    'opens the %s plan with its usage relative to the plan it is measured from',
    (tier) => {
      const lines = managedUsageComparisonLines(tier);
      expect(lines.length).toBeGreaterThan(0);

      render(<PlanCard tier={tier} isCurrentPlan={false} onCtaClick={vi.fn()} />);

      expect(bulletTexts().slice(0, lines.length)).toEqual(lines);
      expect(bulletTexts().join('\n')).not.toMatch(/credits per|per 5 hours/i);
    },
  );

  // PLAN-PAID-ALLOWANCES-BELOW-FREE-01: Free is above Basic in every window until the paid
  // allowances are set, and Premium is no longer presented as a multiple of Basic, so a plan with
  // no baseline in the usage catalog states no multiple.
  it.each(UNCOMPARED_TIERS)(
    'opens the %s plan with what it includes and no usage comparison',
    (tier) => {
      expect(managedUsageComparisonLines(tier)).toEqual([]);

      render(<PlanCard tier={tier} isCurrentPlan={false} onCtaClick={vi.fn()} />);

      const bullets = bulletTexts();
      expect(bullets.length).toBeGreaterThan(0);
      expect(bullets.join('\n')).not.toMatch(/than Free|more usage|credits per|per 5 hours/i);
    },
  );

  it('states the top individual plan weekly usage against the plan it is measured from', () => {
    render(<PlanCard tier="max_15x" isCurrentPlan={false} onCtaClick={vi.fn()} />);

    expect(bulletTexts().slice(0, 2)).toEqual([
      `10x more weekly usage than ${PLAN_LABEL.pro}`,
      'Highest individual usage limits',
    ]);
  });

  it('sells the $200 plan under its catalog name', () => {
    const onCtaClick = vi.fn();
    expect(PLAN_LABEL.max_15x).toBe(BILLING_PLAN_PRICING.max_15x.label);

    render(<PlanCard tier="max_15x" isCurrentPlan={false} onCtaClick={onCtaClick} />);

    expect(screen.getByText(BILLING_PLAN_PRICING.max_15x.label)).toBeInTheDocument();
    expect(
      screen.getByText(`$${BILLING_PLAN_PRICING.max_15x.monthlyPriceUsd} / mo`),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Upgrade to ${PLAN_LABEL.max_15x}` }));
    expect(onCtaClick).toHaveBeenCalledWith('max_15x');
  });

  it('prices Team per seat on yearly billing and names the monthly seat price', () => {
    const onCtaClick = vi.fn();

    render(<PlanCard tier="team" isCurrentPlan={false} onCtaClick={onCtaClick} />);

    expect(
      screen.getByText(`$${getPublishedPlanPricePerMonthUsd('team', 'yearly')} / seat / mo`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `Billed yearly, or $${BILLING_PLAN_PRICING.team.monthlyPriceUsd} per seat billed monthly`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(`$${BILLING_PLAN_PRICING.team.yearlyPriceUsd}`, { exact: false }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Choose seats' }));
    expect(onCtaClick).toHaveBeenCalledWith('team');
  });

  it.each(['local', 'byok', 'free'] as const satisfies readonly UIPlanTier[])(
    'states no usage comparison or credit window for %s',
    (tier) => {
      render(<PlanCard tier={tier} isCurrentPlan onCtaClick={vi.fn()} />);

      expect(bulletTexts().join('\n')).not.toMatch(/credits per 5 hours|more usage|same usage/i);
    },
  );
});

// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ usage: vi.fn(), settled: vi.fn() }));

vi.mock('@/lib/hooks/useManagedUsageSummary', () => ({
  useManagedUsageSummary: () => ({ usage: mocks.usage() }),
}));
vi.mock('@/lib/billing/credit-estimates', () => ({
  estimateResearchCredits: () => ({ typical: 50, total: 120 }),
  estimateVideoCredits: () => 40,
  roundedCredits: (value: number) => value,
}));
vi.mock('@features/chat/lib/use-settled-turn-credits', () => ({
  useSettledTurnCredits: () => mocks.settled(),
}));

import { ResearchCostEstimate } from '../research/ResearchCostEstimate';
import { VideoCostEstimate } from '../Composer/VideoCostEstimate';
import { TokenUsageDisplay } from '../tokens/TokenUsageDisplay';

const PLAN = {
  plan_tier: 'premium',
  subscription_status: 'active',
  overage_enabled: false,
  session_usage_percentage: 10,
  weekly_usage_percentage: 20,
  flagship_weekly_usage_percentage: 0,
};

afterEach(cleanup);

describe('estimates and settled turns state credits only where credits paid', () => {
  it('prices a research run in credits for Free, and in nothing for a plan', () => {
    mocks.usage.mockReturnValue({ ...PLAN, plan_tier: 'free', subscription_status: 'none' });
    const free = render(<ResearchCostEstimate modelId="m" rounds={3} searches={6} />);
    expect(screen.getByTestId('research-cost-estimate').textContent).toMatch(/credits/u);
    free.unmount();

    mocks.usage.mockReturnValue(PLAN);
    render(<ResearchCostEstimate modelId="m" rounds={3} searches={6} />);
    expect(screen.getByTestId('research-cost-estimate').textContent).not.toMatch(/credit/iu);
  });

  it('shows a video estimate in credits only when credits will pay', () => {
    mocks.usage.mockReturnValue(PLAN);
    const plan = render(<VideoCostEstimate modelId="m" resolution="720p" aspectRatio="16:9" />);
    expect(screen.queryByTestId('video-cost-estimate')).toBeNull();
    plan.unmount();

    mocks.usage.mockReturnValue({ ...PLAN, overage_enabled: true, weekly_usage_percentage: 100 });
    render(<VideoCostEstimate modelId="m" resolution="720p" aspectRatio="16:9" />);
    expect(screen.getByTestId('video-cost-estimate').textContent).toMatch(/credits/u);
  });

  it('states a plan-paid turn as a share of the week and a credit-paid turn in credits', () => {
    mocks.settled.mockReturnValue({
      status: 'settled',
      credits: 0,
      funding: 'plan',
      planSharePercent: 3,
    });
    const plan = render(
      <TokenUsageDisplay tokensUsed={1200} requestId="req-1" variant="detailed" />,
    );
    expect(plan.container.textContent).toContain('About 3% of this week');
    expect(plan.container.textContent).not.toMatch(/credit/iu);
    plan.unmount();

    mocks.settled.mockReturnValue({ status: 'settled', credits: 4.5, funding: 'credits' });
    const paid = render(
      <TokenUsageDisplay tokensUsed={1200} requestId="req-1" variant="detailed" />,
    );
    expect(paid.container.textContent).toMatch(/4\.5\d* credits/u);
  });
});

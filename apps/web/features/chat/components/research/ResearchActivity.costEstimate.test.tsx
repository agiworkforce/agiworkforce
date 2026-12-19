import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { getModels } from '@agiworkforce/types';
import type { MessageResearchState } from '@shared/stores/web-chat-store';
import { useModelStore } from '@shared/stores/model-store';
import { estimateResearchCredits } from '@/lib/billing/credit-estimates';

vi.mock('@/features/chat/hooks/use-browser-reply-ready-preference', async () => {
  const { NOTIFICATION_DEFAULTS } =
    await import('@/features/settings/lib/notification-preferences');
  return { useBrowserReplyReadyPreference: () => NOTIFICATION_DEFAULTS.browserReplyReady };
});

const FREE_USAGE = {
  plan_tier: 'free',
  subscription_status: 'none',
  overage_enabled: false,
  session_usage_percentage: 10,
  weekly_usage_percentage: 20,
  flagship_weekly_usage_percentage: 0,
};
vi.mock('@/lib/hooks/useManagedUsageSummary', () => ({
  useManagedUsageSummary: () => ({ usage: FREE_USAGE }),
}));

import { ResearchActivity } from './ResearchActivity';
import { researchEstimateModelId } from './ResearchCostEstimate';

const ROUNDS = 6;
const SEARCHES = 12;

const pricedModelId = getModels().find(
  (model) =>
    estimateResearchCredits({ modelId: model.id, rounds: ROUNDS, searches: SEARCHES }) !== null,
)?.id;

const plan: MessageResearchState = {
  phase: 'awaiting_approval',
  label: 'Review the plan to start searching',
  maxIterations: ROUNDS,
  maxSearches: SEARCHES,
  steps: [{ id: 'plan-1', type: 'search', description: 'alpha query', status: 'pending' }],
};

let previousModel: string;
beforeEach(() => {
  previousModel = useModelStore.getState().selectedModelId;
  useModelStore.setState({ selectedModelId: 'auto' });
});
afterEach(() => {
  useModelStore.setState({ selectedModelId: previousModel });
  cleanup();
});

describe('Deep Research cost estimate while the picker is on Auto', () => {
  it('has a priced catalog model to estimate with', () => {
    expect(pricedModelId).toBeDefined();
  });

  it('prices the plan on the model the server routed the reply to', () => {
    render(
      <ResearchActivity
        isStreaming={false}
        research={plan}
        servedModelId={pricedModelId ?? null}
        onPlanDecision={vi.fn()}
      />,
    );

    expect(screen.getByTestId('research-cost-estimate').textContent).toMatch(
      /^Usually about .+ credits?, at most .+ credits?\.$/u,
    );
  });

  it('says the run is metered, never a made-up price, when no model is resolved yet', () => {
    render(<ResearchActivity isStreaming={false} research={plan} onPlanDecision={vi.fn()} />);

    expect(screen.getByTestId('research-cost-estimate').textContent).toBe(
      'The cost is metered as the research runs and counts toward your usage.',
    );
  });

  it('shows the typical cost of a live run on the routed model', () => {
    render(
      <ResearchActivity
        isStreaming
        research={{ ...plan, phase: 'searching', searches: 2 }}
        servedModelId={pricedModelId ?? null}
      />,
    );

    expect(screen.getByText(/usually about .+ credit/u)).toBeInTheDocument();
  });
});

describe('researchEstimateModelId', () => {
  it('never treats an Auto alias as a model', () => {
    expect(researchEstimateModelId('auto', 'auto')).toBeNull();
    expect(researchEstimateModelId(null, 'auto')).toBeNull();
    expect(researchEstimateModelId('auto', pricedModelId)).toBe(pricedModelId);
  });

  it('prefers the served model over the picker', () => {
    expect(researchEstimateModelId(pricedModelId, 'auto')).toBe(pricedModelId);
    expect(researchEstimateModelId(pricedModelId, 'other')).toBe(pricedModelId);
  });
});

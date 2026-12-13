import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { MessageResearchState } from '@shared/stores/web-chat-store';

const estimates = vi.hoisted(() => ({ modelIds: [] as string[] }));

vi.mock('@/lib/billing/credit-estimates', () => ({
  estimateResearchCredits: (input: { modelId: string }) => {
    estimates.modelIds.push(input.modelId);
    return null;
  },
  roundedCredits: (value: number) => value,
}));
vi.mock('@/features/chat/hooks/use-browser-reply-ready-preference', async () => {
  const { NOTIFICATION_DEFAULTS } =
    await import('@/features/settings/lib/notification-preferences');
  return { useBrowserReplyReadyPreference: () => NOTIFICATION_DEFAULTS.browserReplyReady };
});

import { useModelStore } from '@shared/stores/model-store';
import { ResearchActivity } from './ResearchActivity';

const research: MessageResearchState = {
  phase: 'searching',
  label: 'Searching the web',
  searches: 2,
  sources: 5,
  elapsedMs: 12_000,
  startedAt: '2026-08-05T10:00:00.000Z',
  maxSearches: 12,
  maxIterations: 6,
};

describe('the research cost estimate on Auto', () => {
  it('prices the run by the model that served it, not the picker selection', () => {
    useModelStore.setState({ selectedModelId: 'auto' });
    estimates.modelIds.length = 0;

    render(<ResearchActivity isStreaming research={research} servedModelId="served-model" />);

    expect(estimates.modelIds.length).toBeGreaterThan(0);
    expect(new Set(estimates.modelIds)).toEqual(new Set(['served-model']));
  });
});

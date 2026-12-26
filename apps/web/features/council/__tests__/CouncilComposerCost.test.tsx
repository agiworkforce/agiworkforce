import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { CouncilComposerCost } from '../components/CouncilComposerCost';
import { councilApi } from '../lib/council-client';
import { estimateReply, overviewReply } from './council-fixtures';

const config = overviewReply().defaultCouncil.config;
afterEach(() => vi.restoreAllMocks());

it('says what the council usually uses and where it stops, before the message is sent', async () => {
  const reply = estimateReply(config);
  vi.spyOn(councilApi, 'estimate').mockResolvedValue({
    ...reply,
    estimate: {
      ...reply.estimate,
      typical: { planPercent: 1, credits: null },
      ceiling: { planPercent: 5, credits: null },
      shortfall: 'Your week has less left than this usually uses.',
    },
  });
  render(<CouncilComposerCost config={null} objectiveChars={0} conversationId={null} />);
  // Said at once, before any figure is known.
  expect(screen.getByRole('status')).toHaveTextContent('Very high cost');
  expect(await screen.findByText(/Usually 1% of your week, at most 5% of your week/)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Your week has less left');
});

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { CouncilComposerCost } from '../components/CouncilComposerCost';
import { councilApi } from '../lib/council-client';
import { estimateReply, overviewReply } from './council-fixtures';

const PROJECT = '77777777-7777-4777-8777-777777777777';
const config = overviewReply().defaultCouncil.config;
afterEach(() => vi.restoreAllMocks());

it('says what the council usually uses and where it stops, before the message is sent', async () => {
  const reply = estimateReply(config);
  const estimate = vi.spyOn(councilApi, 'estimate').mockResolvedValue({
    ...reply,
    estimate: {
      ...reply.estimate,
      typical: { planPercent: 1, credits: null },
      ceiling: { planPercent: 5, credits: null },
      shortfall: 'Your week has less left than this usually uses.',
    },
  });
  const onLimit = vi.fn();
  render(
    <CouncilComposerCost
      config={null}
      objective="帳簿を一つにまとめるべきですか? In March?"
      conversationId={null}
      projectId={PROJECT}
      onLimit={onLimit}
    />,
  );
  // Said at once, before any figure is known.
  expect(screen.getByRole('status')).toHaveTextContent(
    'Very high cost: uses much more of your limit',
  );
  expect(await screen.findByText(/Usually 1% of your week, at most 5% of your week/)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Your week has less left');
  expect(estimate.mock.calls[0]![0]).toEqual({
    objectiveChars: 200,
    denseChars: 200,
    projectId: PROJECT,
  });
  await waitFor(() => expect(onLimit).toHaveBeenLastCalledWith(reply.estimate.suggestedLimit));
});

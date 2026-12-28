import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MessageResearchState } from '@shared/stores/web-chat-store';

vi.mock('@/features/chat/hooks/use-browser-reply-ready-preference', async () => {
  const { NOTIFICATION_DEFAULTS } =
    await import('@/features/settings/lib/notification-preferences');
  return { useBrowserReplyReadyPreference: () => NOTIFICATION_DEFAULTS.browserReplyReady };
});

import { forgetResearchPlanAsked, noteResearchPlanAsked } from '../../lib/research-plan-decision';
import { ResearchActivity } from './ResearchActivity';
import {
  ResearchRunControlsProvider,
  type ResearchRunActionHandler,
} from './research-run-controls';

function research(overrides: Partial<MessageResearchState> = {}): MessageResearchState {
  return {
    phase: 'searching',
    label: 'Searching the web',
    searches: 2,
    sources: 5,
    elapsedMs: 12_000,
    startedAt: '2026-08-05T10:00:00.000Z',
    ...overrides,
  };
}

describe('ResearchActivity budget', () => {
  it('shows searches against the cap while the run can still spend it', () => {
    render(
      <ResearchActivity
        isStreaming
        research={research({
          searches: 4,
          maxSearches: 12,
          iteration: 2,
          maxIterations: 6,
          round: 1,
          maxRounds: 4,
        })}
      />,
    );

    expect(screen.getByText(/4 of 12 searches/)).toBeInTheDocument();
    expect(screen.getByText(/round 1 of 4/)).toBeInTheDocument();
  });

  it('never shows more searches than the cap', () => {
    render(<ResearchActivity isStreaming research={research({ searches: 16, maxSearches: 12 })} />);

    expect(screen.getByText(/12 of 12 searches/)).toBeInTheDocument();
    expect(screen.queryByText(/16 of 12/)).not.toBeInTheDocument();
  });

  it('drops the cap once the run is finished', () => {
    render(
      <ResearchActivity
        isStreaming={false}
        research={research({
          phase: 'complete',
          searches: 4,
          maxSearches: 12,
          iteration: 6,
          maxIterations: 6,
        })}
      />,
    );

    expect(screen.getByText(/4 searches/)).toBeInTheDocument();
    expect(screen.queryByText(/of 12/)).toBeNull();
    expect(screen.queryByText(/round/)).toBeNull();
  });

  it('falls back to a bare count when the server reported no cap', () => {
    render(<ResearchActivity isStreaming research={research({ searches: 3 })} />);

    expect(screen.getByText(/3 searches/)).toBeInTheDocument();
    expect(screen.queryByText(/ of /)).toBeNull();
  });
});

describe('ResearchActivity plan queue', () => {
  it('renders each planned step with the status the server reported', () => {
    render(
      <ResearchActivity
        isStreaming
        research={research({
          steps: [
            { id: 'plan-1', type: 'search', description: 'alpha query', status: 'completed' },
            { id: 'plan-2', type: 'search', description: 'beta query', status: 'running' },
            { id: 'plan-3', type: 'search', description: 'gamma query', status: 'pending' },
          ],
        })}
      />,
    );

    const steps = screen.getAllByTestId('research-plan-step');
    expect(steps.map((step) => step.getAttribute('data-status'))).toEqual([
      'completed',
      'running',
      'pending',
    ]);
    expect(screen.getByText('alpha query')).toBeInTheDocument();
    expect(screen.getByText('gamma query')).toBeInTheDocument();
  });

  it('renders no plan list when the run reported no steps', () => {
    render(<ResearchActivity isStreaming research={research()} />);
    expect(screen.queryByTestId('research-plan')).not.toBeInTheDocument();
  });

  it('keeps reporting the run-level header alongside the plan', () => {
    render(
      <ResearchActivity
        isStreaming
        research={research({
          steps: [{ id: 'plan-1', type: 'search', description: 'alpha', status: 'running' }],
        })}
      />,
    );
    expect(screen.getByTestId('research-activity')).toHaveTextContent('Searching the web');
    expect(screen.getByTestId('research-activity')).toHaveTextContent('2 searches, 5 sources');
  });
});

describe('ResearchActivity retry', () => {
  it('offers Retry for a failed run and dispatches it once', async () => {
    const onRetry = vi.fn();
    render(
      <ResearchActivity
        isStreaming={false}
        research={research({ phase: 'error', label: 'Research failed' })}
        onRetry={onRetry}
      />,
    );

    await userEvent.click(screen.getByTestId('research-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offers Resume for an interrupted run, continuing through the retry path', async () => {
    const onRetry = vi.fn();
    render(
      <ResearchActivity
        isStreaming={false}
        research={research({ phase: 'interrupted' })}
        onRetry={onRetry}
      />,
    );
    expect(screen.queryByTestId('research-retry')).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('research-resume'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('never offers Retry for a run that succeeded or is still going', () => {
    const { rerender } = render(
      <ResearchActivity
        isStreaming={false}
        research={research({ phase: 'complete' })}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('research-retry')).not.toBeInTheDocument();

    rerender(
      <ResearchActivity
        isStreaming
        research={research({ phase: 'searching' })}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('research-retry')).not.toBeInTheDocument();
  });

  it('renders no Retry control when the surface cannot send', () => {
    render(<ResearchActivity isStreaming={false} research={research({ phase: 'error' })} />);
    expect(screen.queryByTestId('research-retry')).not.toBeInTheDocument();
  });

  it('disables the control while a retry is already in flight', async () => {
    const onRetry = vi.fn();
    render(
      <ResearchActivity
        isStreaming={false}
        research={research({ phase: 'error' })}
        onRetry={onRetry}
        isRetrying
      />,
    );

    const button = screen.getByTestId('research-retry');
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onRetry).not.toHaveBeenCalled();
  });
});

describe('ResearchActivity plan approval', () => {
  const paused = () =>
    research({
      phase: 'awaiting_approval',
      label: 'Review the plan to start searching',
      steps: [
        { id: 'plan-1', type: 'search', description: 'alpha query', status: 'pending' },
        { id: 'plan-2', type: 'search', description: 'beta query', status: 'pending' },
      ],
    });

  it('offers Start and Cancel for a plan waiting on the user', async () => {
    const onPlanDecision = vi.fn();
    render(
      <ResearchActivity isStreaming={false} research={paused()} onPlanDecision={onPlanDecision} />,
    );

    expect(screen.getByText('alpha query')).toBeInTheDocument();
    expect(screen.queryByTestId('research-plan-sources')).toBeNull();
    await userEvent.click(screen.getByTestId('research-plan-start'));
    expect(onPlanDecision).toHaveBeenCalledWith(
      'start',
      expect.objectContaining({
        files: false,
        allowDomains: [],
        denyDomains: [],
        connectors: [],
        steps: [
          expect.objectContaining({ description: 'alpha query' }),
          expect.objectContaining({ description: 'beta query' }),
        ],
        deliverable: expect.objectContaining({ depth: 'full-report' }),
      }),
    );

    await userEvent.click(screen.getByTestId('research-plan-cancel'));
    expect(onPlanDecision).toHaveBeenCalledWith('cancel');
  });

  it('never offers a decision for a run that is not waiting', () => {
    render(
      <ResearchActivity
        isStreaming
        research={research({ phase: 'searching' })}
        onPlanDecision={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('research-plan-start')).toBeNull();
    expect(screen.queryByTestId('research-plan-cancel')).toBeNull();
  });

  it('renders no decision controls when the surface cannot send', () => {
    render(<ResearchActivity isStreaming={false} research={paused()} />);

    expect(screen.queryByTestId('research-plan-start')).toBeNull();
  });
});

describe('ResearchActivity guidance the run never read', () => {
  it('offers to send guidance a finished run never read as a new message, only on click', async () => {
    const act = vi.fn<ResearchRunActionHandler>(async () => true);
    const controls = { act, connectorOptions: [] };
    const { rerender } = render(
      <ResearchRunControlsProvider value={controls}>
        <ResearchActivity messageId="message-1" isStreaming research={research()} />
      </ResearchRunControlsProvider>,
    );

    await userEvent.click(screen.getByTestId('research-steer'));
    await userEvent.type(screen.getByTestId('research-steer-input'), 'Cover the third quarter');
    await userEvent.click(screen.getByTestId('research-steer-send'));
    expect(act).toHaveBeenCalledWith('message-1', {
      kind: 'steer',
      guidance: 'Cover the third quarter',
    });

    rerender(
      <ResearchRunControlsProvider value={controls}>
        <ResearchActivity
          messageId="message-1"
          isStreaming={false}
          research={research({ phase: 'complete', label: 'Research complete' })}
        />
      </ResearchRunControlsProvider>,
    );

    expect(screen.getByTestId('research-steer-unread')).toHaveTextContent(
      'Not read before the task finished',
    );
    expect(act).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByTestId('research-steer-send-new'));
    expect(act).toHaveBeenLastCalledWith('message-1', {
      kind: 'sendAsNew',
      guidance: 'Cover the third quarter',
    });
    expect(screen.queryByTestId('research-steer-unread')).not.toBeInTheDocument();
  });
});

describe('ResearchActivity completion notification', () => {
  const originalNotification = globalThis.Notification;

  afterEach(() => {
    Object.defineProperty(globalThis, 'Notification', {
      value: originalNotification,
      configurable: true,
      writable: true,
    });
  });

  function stubNotification(permission: NotificationPermission) {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    Object.defineProperty(globalThis, 'Notification', {
      value: { permission, requestPermission },
      configurable: true,
      writable: true,
    });
    return requestPermission;
  }

  it('asks once for permission from the running research view', async () => {
    const user = userEvent.setup();
    const requestPermission = stubNotification('default');
    render(<ResearchActivity isStreaming research={research()} />);

    await user.click(await screen.findByTestId('research-notify-enable'));

    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('research-notify-footer')).toBeNull();
  });

  it('stays out of the way once permission is decided or the run is not active', () => {
    stubNotification('granted');
    const { rerender } = render(<ResearchActivity isStreaming research={research()} />);
    expect(screen.queryByTestId('research-notify-footer')).toBeNull();

    stubNotification('default');
    rerender(<ResearchActivity isStreaming={false} research={research({ phase: 'complete' })} />);
    expect(screen.queryByTestId('research-notify-footer')).toBeNull();
  });
});

type SessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (original) => ({
  ...(await original<SessionSnapshotModule>()),
  useSessionSnapshot: () => () => null,
}));

describe('ResearchActivity plan card that a later message replaced', () => {
  const plan = research({
    phase: 'awaiting_approval',
    label: 'Review the plan to start searching',
    steps: [{ id: 'plan-1', type: 'search', description: 'query one', status: 'pending' }],
  });
  const controls = (latestMessageId: string) => ({
    act: vi.fn<ResearchRunActionHandler>(async () => true),
    connectorOptions: [],
    latestMessageId,
  });

  it('offers Start only on the latest turn', () => {
    const { unmount } = render(
      <ResearchRunControlsProvider value={controls('m1')}>
        <ResearchActivity
          messageId="m1"
          isStreaming={false}
          research={plan}
          onPlanDecision={vi.fn()}
        />
      </ResearchRunControlsProvider>,
    );
    expect(screen.getByTestId('research-plan-start')).toBeInTheDocument();
    unmount();

    render(
      <ResearchRunControlsProvider value={controls('m2')}>
        <ResearchActivity
          messageId="m1"
          isStreaming={false}
          research={plan}
          onPlanDecision={vi.fn()}
        />
      </ResearchRunControlsProvider>,
    );
    expect(screen.queryByTestId('research-plan-start')).not.toBeInTheDocument();
    expect(screen.getByText('Plan not started')).toBeInTheDocument();
  });
});

describe('ResearchActivity plan countdown', () => {
  const steps = [
    { id: 'plan-1', type: 'search' as const, description: 'query one', status: 'pending' as const },
  ];

  /** The decisions the card took by itself while its countdown would have run out. */
  function decidedAlone(over: Partial<Parameters<typeof research>[0]> = {}): unknown[] {
    vi.useFakeTimers();
    try {
      const onPlanDecision = vi.fn();
      const { unmount } = render(
        <ResearchActivity
          messageId="plan"
          isStreaming={false}
          research={research({ phase: 'awaiting_approval', steps, ...over })}
          onPlanDecision={onPlanDecision}
        />,
      );
      act(() => void vi.advanceTimersByTime(60_000));
      unmount();
      return onPlanDecision.mock.calls.map(([decision]) => decision);
    } finally {
      vi.useRealTimers();
    }
  }

  const clarify = [
    {
      id: 'q1',
      header: '',
      question: 'Which country?',
      options: [],
      multiSelect: false,
      isOther: true,
      isSecret: false,
    },
  ];

  afterEach(() => forgetResearchPlanAsked('plan'));

  it('starts a plan by itself only in the page that asked for it', () => {
    expect(decidedAlone()).toEqual([]);
    expect(decidedAlone({ clarify })).toEqual([]);
    noteResearchPlanAsked('plan', 'chat-1');
    expect(decidedAlone()).toEqual(['start']);
    expect(decidedAlone({ clarify })).toEqual(['skip-questions']);
  });
});

describe('ResearchActivity settled cost', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows what the finished run settled at', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ report: { settledCostMicrousd: 49_780_000 } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <ResearchActivity
        isStreaming={false}
        research={research({ phase: 'complete', label: 'Research complete', requestId: 'req-9' })}
      />,
    );

    expect(await screen.findByText(/credits/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/research/reports?requestId=req-9',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
  });
});

describe('ResearchActivity asking card', () => {
  const asking = research({
    phase: 'awaiting_approval',
    label: 'Review the plan to start searching',
    steps: [{ id: 'plan-1', type: 'search', description: 'query one', status: 'pending' }],
    clarify: [
      {
        id: 'q1',
        header: 'Region',
        question: 'Which region should the research cover?',
        options: [
          { id: 'q1o1', label: 'Europe', description: '' },
          { id: 'q1o2', label: 'Asia', description: '' },
        ],
        multiSelect: false,
        isOther: true,
        isSecret: false,
      },
    ],
  });

  it('asks before showing the plan, and answers re-plan', async () => {
    const onPlanDecision = vi.fn();
    render(
      <ResearchActivity isStreaming={false} research={asking} onPlanDecision={onPlanDecision} />,
    );

    expect(screen.getByTestId('research-asking-card')).toBeInTheDocument();
    expect(screen.queryByTestId('research-plan-start')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Europe' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(onPlanDecision).toHaveBeenCalledWith(
      'answer',
      expect.objectContaining({
        answers: 'Q: Which region should the research cover?\nA: Europe',
      }),
    );
  });

  it('skips to the plan without asking again', async () => {
    const onPlanDecision = vi.fn();
    render(
      <ResearchActivity isStreaming={false} research={asking} onPlanDecision={onPlanDecision} />,
    );
    await userEvent.click(screen.getByTestId('research-asking-skip'));
    expect(onPlanDecision).toHaveBeenCalledWith('skip-questions');
  });
});

describe('ResearchActivity cancelled plan', () => {
  it('shows one quiet line with a way to start again and no step statuses', async () => {
    const onRetry = vi.fn();
    render(
      <ResearchActivity
        isStreaming={false}
        onRetry={onRetry}
        research={research({
          phase: 'interrupted',
          label: 'Plan cancelled',
          steps: [
            { id: 'plan-1', type: 'search', description: 'query one', status: 'pending' },
            { id: 'plan-2', type: 'search', description: 'query two', status: 'pending' },
          ],
        })}
      />,
    );

    expect(screen.getByTestId('research-plan-cancelled')).toHaveTextContent('Plan cancelled');
    expect(screen.queryAllByTestId('research-plan-step')).toHaveLength(0);
    expect(screen.queryByText(/queued/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('ResearchActivity compact card', () => {
  it('shows the live source count, favicons and time, and opens the activity view', async () => {
    const { useResearchPanelStore } = await import('../../stores/research-panel-store');
    render(
      <ResearchActivity
        messageId="m1"
        isStreaming
        research={research({
          phase: 'searching',
          planTitle: 'Household food waste',
          elapsedMs: 80_000,
          sourcesForRetry: [
            { url: 'https://www.wrap.ngo/a' },
            { url: 'https://www.wrap.ngo/b' },
            { url: 'https://pubmed.ncbi.nlm.nih.gov/1' },
          ],
        })}
      />,
    );

    expect(screen.getByText('Household food waste')).toBeInTheDocument();
    expect(screen.getByTestId('research-activity-facts')).toHaveTextContent(
      /^3 sources and counting, \d+m \d+s$/,
    );
    expect(screen.queryAllByTestId('research-plan-step')).toHaveLength(0);
    await userEvent.click(screen.getByTestId('research-activity'));
    expect(useResearchPanelStore.getState()).toMatchObject({
      panelOpen: true,
      view: 'activity',
      researchMessageId: 'm1',
    });
  });

  it('opens the report when the run is finished', async () => {
    const { useResearchPanelStore } = await import('../../stores/research-panel-store');
    render(
      <ResearchActivity
        messageId="m2"
        isStreaming={false}
        research={research({ phase: 'complete', label: 'Research complete', elapsedMs: 94_000 })}
      />,
    );
    expect(screen.getByTestId('research-activity-facts')).toHaveTextContent('5 sources, 1m 34s');
    await userEvent.click(screen.getByTestId('research-activity'));
    expect(useResearchPanelStore.getState()).toMatchObject({
      view: 'report',
      researchMessageId: 'm2',
    });
  });
});

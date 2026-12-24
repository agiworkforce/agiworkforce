import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  artifactIndex: vi.fn(),
  authToken: vi.fn(async () => 'token'),
  fetchImpl: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/features/chat/hooks/use-artifact-index', () => ({
  useArtifactIndex: (...args: unknown[]) => mocks.artifactIndex(...args),
}));
vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: () => mocks.authToken() }));

import { ProjectArtifactsPanel } from '../ProjectArtifactsPanel';
import { ProjectWorkPanel } from '../ProjectWorkPanel';
import { agiWorkLowestPlan, agiWorkUpgradeReason } from '@features/chat/lib/agiwork-access';
import {
  billingPlanCapabilityUpgradeMessage,
  type CapabilityDocumentWireView,
} from '@agiworkforce/types';
import { CapabilityProvider } from '@agiworkforce/unified-chat';
import { useBillingStore, type SubscriptionPlan } from '@shared/stores/web-auth-store';

const PROJECT = '44444444-4444-4444-8444-444444444444';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetchImpl);
});

describe('ProjectArtifactsPanel', () => {
  it('asks the index for this project only', () => {
    mocks.artifactIndex.mockReturnValue({ artifacts: [], loaded: true, error: null });

    render(<ProjectArtifactsPanel projectId={PROJECT} projectName="Launch" />);

    expect(mocks.artifactIndex).toHaveBeenCalledWith({ projectId: PROJECT });
  });

  it('lists the project artifacts and opens the chat that produced one', () => {
    mocks.artifactIndex.mockReturnValue({
      loaded: true,
      error: null,
      artifacts: [
        {
          id: 'a1',
          conversationId: 'conv-1',
          messageId: 'msg-1',
          title: 'Quarterly plan',
          type: 'document',
          language: 'md',
          projectId: PROJECT,
          createdAt: '2026-09-13T00:00:00.000Z',
        },
      ],
    });

    render(<ProjectArtifactsPanel projectId={PROJECT} projectName="Launch" />);

    const row = screen.getByRole('button', { name: /Quarterly plan/ });
    row.click();
    expect(mocks.push).toHaveBeenCalledWith('/chat/conv-1');
  });

  it('names the project in its empty state instead of showing a bare list', () => {
    mocks.artifactIndex.mockReturnValue({ artifacts: [], loaded: true, error: null });

    render(<ProjectArtifactsPanel projectId={PROJECT} projectName="Launch" />);

    expect(screen.getByText('No artifacts yet')).toBeInTheDocument();
    expect(screen.getByText(/chats in Launch produce/i)).toBeInTheDocument();
  });

  it('shows a loading status rather than an empty state before the first response', () => {
    mocks.artifactIndex.mockReturnValue({ artifacts: [], loaded: false, error: null });

    render(<ProjectArtifactsPanel projectId={PROJECT} projectName="Launch" />);

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('No artifacts yet')).not.toBeInTheDocument();
  });

  it('says the read failed rather than claiming the project produced nothing', () => {
    mocks.artifactIndex.mockReturnValue({
      artifacts: [],
      loaded: true,
      error: 'artifact index responded 500',
    });

    render(<ProjectArtifactsPanel projectId={PROJECT} projectName="Launch" />);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No artifacts yet')).not.toBeInTheDocument();
  });
});

describe('ProjectWorkPanel', () => {
  let originalSubscription: ReturnType<typeof useBillingStore.getState>['subscription'];

  beforeEach(() => {
    originalSubscription = useBillingStore.getState().subscription;
    useBillingStore.setState({
      subscription: {
        tier: 'premium',
        display_name: 'Premium',
        status: 'active',
        current_period_end: null,
        plan_name: 'Premium',
      },
    });
  });

  afterEach(() => {
    useBillingStore.setState({ subscription: originalSubscription });
  });

  it('asks for this project and for every run state, not only the active ones', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });

    render(<ProjectWorkPanel projectId={PROJECT} projectName="Launch" />);

    await waitFor(() => expect(mocks.fetchImpl).toHaveBeenCalled());
    const url = new URL(String(mocks.fetchImpl.mock.calls[0]![0]), 'https://agiworkforce.com');
    expect(url.searchParams.get('projectId')).toBe(PROJECT);
    expect(url.searchParams.getAll('state')).toContain('completed');
    expect(url.searchParams.getAll('state')).toContain('running');
  });

  it('lists a run with its state and opens its conversation', async () => {
    mocks.fetchImpl.mockResolvedValue({
      ok: true,
      json: async () => ({
        runs: [
          {
            id: 'run-1',
            userId: 'user-1',
            requestId: 'req-1',
            conversationId: 'conv-9',
            conversationTitle: 'Draft the brief',
            originSurface: 'web',
            workMode: 'agiwork',
            state: 'completed',
            provider: 'anthropic',
            model: 'model-a',
            lastEventSequence: 3,
            cancellationRequestedAt: null,
            completedAt: '2026-09-13T00:00:00.000Z',
            createdAt: '2026-09-13T00:00:00.000Z',
            updatedAt: '2026-09-13T00:00:00.000Z',
          },
        ],
      }),
    });

    render(<ProjectWorkPanel projectId={PROJECT} projectName="Launch" />);

    const row = await screen.findByRole('button', { name: /Draft the brief/ });
    expect(screen.getByText('Completed')).toBeInTheDocument();
    row.click();
    expect(mocks.push).toHaveBeenCalledWith('/chat/conv-9');
  });

  it('labels a run by its finer Work state when the server reports one', async () => {
    mocks.fetchImpl.mockResolvedValue({
      ok: true,
      json: async () => ({
        runs: [
          {
            id: 'run-2',
            userId: 'user-1',
            requestId: 'req-2',
            conversationId: 'conv-10',
            conversationTitle: 'Survey pricing',
            originSurface: 'web',
            workMode: 'agiwork',
            state: 'failed',
            workState: 'timed_out',
            provider: 'anthropic',
            model: 'model-a',
            lastEventSequence: 3,
            cancellationRequestedAt: null,
            completedAt: '2026-09-13T00:00:00.000Z',
            createdAt: '2026-09-13T00:00:00.000Z',
            updatedAt: '2026-09-13T00:00:00.000Z',
          },
        ],
      }),
    });

    render(<ProjectWorkPanel projectId={PROJECT} projectName="Launch" />);

    await screen.findByRole('button', { name: /Survey pricing/ });
    expect(screen.getByText('Timed out')).toBeInTheDocument();
  });

  it('says so when the task list cannot be read, rather than claiming there is none', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });

    render(<ProjectWorkPanel projectId={PROJECT} projectName="Launch" />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No tasks yet')).not.toBeInTheDocument();
  });

  it('names the project in its empty state', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });

    render(<ProjectWorkPanel projectId={PROJECT} projectName="Launch" />);

    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
    expect(screen.getByText('Tasks in Launch show up here.')).toBeInTheDocument();
  });
});

describe('ProjectWorkPanel on a plan without tasks', () => {
  const planOf = (tier: SubscriptionPlan['tier']): SubscriptionPlan => ({
    tier,
    display_name: tier,
    status: 'active',
    current_period_end: null,
    plan_name: tier,
  });
  const run = {
    id: 'run-3',
    userId: 'user-1',
    requestId: 'req-3',
    conversationId: 'conv-11',
    conversationTitle: 'Earlier brief',
    originSurface: 'web',
    workMode: 'agiwork',
    state: 'completed',
    provider: 'anthropic',
    model: 'model-a',
    lastEventSequence: 3,
    cancellationRequestedAt: null,
    completedAt: '2026-09-13T00:00:00.000Z',
    createdAt: '2026-09-13T00:00:00.000Z',
    updatedAt: '2026-09-13T00:00:00.000Z',
  };
  let original: ReturnType<typeof useBillingStore.getState>['subscription'];

  beforeEach(() => {
    original = useBillingStore.getState().subscription;
  });

  afterEach(() => {
    useBillingStore.setState({ subscription: original });
  });

  function renderWithWorkGrant(
    tier: SubscriptionPlan['tier'],
    onUpgradeRequest?: () => void,
    granted = false,
  ) {
    useBillingStore.setState({ subscription: planOf(tier) });
    const document: CapabilityDocumentWireView = {
      granted: granted ? ['canUseAgiWork'] : [],
      deniedBy: {},
      sources: { model: 'test', tier: 'test', surface: 'test', settings: 'test' },
    };
    return render(
      <CapabilityProvider platform="web" document={document}>
        <ProjectWorkPanel
          projectId={PROJECT}
          projectName="Launch"
          {...(onUpgradeRequest ? { onUpgradeRequest } : {})}
        />
      </CapabilityProvider>,
    );
  }

  it.each(['free', 'basic'] as const)(
    'says tasks are not on the %s plan, with Upgrade, instead of promising a switch',
    async (tier) => {
      mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });
      const onUpgradeRequest = vi.fn();

      renderWithWorkGrant(tier, onUpgradeRequest);

      expect(await screen.findByText('Tasks are not on your plan')).toBeInTheDocument();
      expect(screen.getByText(billingPlanCapabilityUpgradeMessage('agi_work'))).toBeInTheDocument();
      expect(screen.queryByText('No tasks yet')).not.toBeInTheDocument();
      expect(screen.queryByText(/Switch a chat/i)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
      expect(onUpgradeRequest).toHaveBeenCalledTimes(1);
      expect(onUpgradeRequest).toHaveBeenCalledWith(agiWorkLowestPlan(), {
        reason: agiWorkUpgradeReason(),
      });
    },
  );

  it('says tasks are not on the plan for a Free account when no capability document has arrived', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });
    useBillingStore.setState({ subscription: planOf('free') });

    render(
      <ProjectWorkPanel projectId={PROJECT} projectName="Launch" onUpgradeRequest={vi.fn()} />,
    );

    expect(await screen.findByText('Tasks are not on your plan')).toBeInTheDocument();
    expect(screen.queryByText(/Switch a chat/i)).not.toBeInTheDocument();
  });

  it('says the plan message even when the run list could not be read', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });

    renderWithWorkGrant('free', vi.fn());

    expect(await screen.findByText('Tasks are not on your plan')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers no Upgrade button when the surface gives no way to upgrade', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });

    renderWithWorkGrant('free');

    await screen.findByText('Tasks are not on your plan');
    expect(screen.queryByRole('button', { name: 'Upgrade' })).not.toBeInTheDocument();
  });

  it('keeps listing the runs a project already has after a downgrade', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [run] }) });

    renderWithWorkGrant('free', vi.fn());

    expect(await screen.findByRole('button', { name: /Earlier brief/ })).toBeInTheDocument();
    expect(screen.queryByText('Tasks are not on your plan')).not.toBeInTheDocument();
  });

  it('keeps the empty state for a plan that has tasks', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });

    renderWithWorkGrant('premium', vi.fn(), true);

    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
    expect(screen.getByText('Tasks in Launch show up here.')).toBeInTheDocument();
    expect(screen.queryByText(/Switch a chat/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Tasks are not on your plan')).not.toBeInTheDocument();
  });

  it('shows no upgrade for a plan that has tasks but is denied for another reason', async () => {
    mocks.fetchImpl.mockResolvedValue({ ok: true, json: async () => ({ runs: [] }) });

    renderWithWorkGrant('premium', vi.fn(), false);

    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upgrade' })).not.toBeInTheDocument();
  });
});

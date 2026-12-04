import React from 'react';
import { render } from '@testing-library/react-native';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import { SYNTHETIC_CLOUD_MODEL_ID } from '@/test-utils/modelFixtures';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : icon) });
});

jest.mock('../store', () => ({
  useCloudTaskStore: (selector: (state: { answerInput: () => void }) => unknown) =>
    selector({ answerInput: jest.fn() }),
}));

jest.mock('@/src/features/billing/nativePurchaseAvailability', () => {
  const actual = jest.requireActual('@/src/features/billing/nativePurchaseAvailability');
  const override: { value: boolean | null } = { value: null };
  return {
    override,
    get NATIVE_PURCHASES_AVAILABLE() {
      return override.value ?? actual.NATIVE_PURCHASES_AVAILABLE;
    },
  };
});
const mockNativePurchases = jest.requireMock<{ override: { value: boolean | null } }>(
  '@/src/features/billing/nativePurchaseAvailability',
).override;

jest.mock('../components/CloudRunSteerSection', () => ({ CloudRunSteerSection: () => null }));
jest.mock('../components/CloudRunInputForm', () => ({ CloudRunInputForm: () => null }));
jest.mock('../components/CloudRunFilesSection', () => ({ CloudRunFilesSection: () => null }));

import { CloudRunDetailSheet } from '../components/CloudRunDetailSheet';
import type { CloudRunDetail } from '../store';

const RUN_ID = '22222222-2222-4222-8222-222222222222';

function runWith(usage: CloudAgentRun['usage']): CloudAgentRun {
  return {
    id: RUN_ID,
    userId: 'user-1',
    requestId: 'request-1',
    conversationId: 'conv-run',
    originSurface: 'mobile',
    workMode: 'research',
    state: 'completed',
    provider: 'managed',
    model: SYNTHETIC_CLOUD_MODEL_ID,
    lastEventSequence: 4,
    cancellationRequestedAt: null,
    completedAt: '2026-11-14T11:00:00.000Z',
    createdAt: '2026-11-14T10:00:00.000Z',
    updatedAt: '2026-11-14T11:00:00.000Z',
    ...(usage ? { usage } : {}),
  };
}

function renderSheet(run: CloudAgentRun) {
  const detail: CloudRunDetail = {
    runId: RUN_ID,
    run,
    transcript: 'Done.',
    activity: [],
    plan: [],
    files: [],
    status: 'settled',
    error: null,
    pendingAction: null,
  };
  return render(
    <CloudRunDetailSheet
      detail={detail}
      title="Research task"
      onClose={jest.fn()}
      onResolveApproval={jest.fn()}
      onStop={jest.fn()}
      onOpenConversation={jest.fn()}
    />,
  );
}

const BASE = {
  providerCalls: 2,
  inputTokens: 100,
  outputTokens: 50,
  reasoningTokens: 0,
  settledAt: '2026-11-14T11:00:00.000Z',
};

describe('what a cloud task cost in a build that sells through the App Store or Google Play', () => {
  beforeEach(() => {
    mockNativePurchases.value = true;
  });
  afterEach(() => {
    mockNativePurchases.value = null;
  });

  it('states credits only for a task that bought or given credits paid for', () => {
    const screen = renderSheet(runWith({ ...BASE, costCents: 12, funding: 'credits' }));
    expect(screen.getByText(/credits/)).toBeTruthy();
  });

  it('says only that a plan-paid task counted toward the plan, never its cost in credits', () => {
    const screen = renderSheet(runWith({ ...BASE, costCents: null, funding: 'plan' }));
    expect(screen.getByText('Counted toward your plan usage')).toBeTruthy();
    expect(screen.queryByText(/credits/)).toBeNull();
  });

  it('says a task the free allowance paid for counted toward usage, never a trial', () => {
    const screen = renderSheet(runWith({ ...BASE, costCents: null }));
    expect(screen.getByText('Counted toward your usage')).toBeTruthy();
    expect(screen.queryByText(/trial/i)).toBeNull();
  });
});

describe('what a cloud task cost in a build that sells nothing', () => {
  beforeEach(() => {
    mockNativePurchases.value = false;
  });
  afterEach(() => {
    mockNativePurchases.value = null;
  });

  it.each([
    ['credits', { ...BASE, costCents: 12, funding: 'credits' as const }],
    ['the plan', { ...BASE, costCents: null, funding: 'plan' as const }],
    ['the free allowance', { ...BASE, costCents: null }],
  ])('shows no cost for a task %s paid for, and still shows its usage', (_payer, usage) => {
    const screen = renderSheet(runWith(usage));
    expect(screen.queryByText('Cost')).toBeNull();
    expect(screen.queryByText(/credit|trial/i)).toBeNull();
    expect(screen.getByText('Usage')).toBeTruthy();
    expect(screen.getByText('2 calls · 150 tokens')).toBeTruthy();
  });
});

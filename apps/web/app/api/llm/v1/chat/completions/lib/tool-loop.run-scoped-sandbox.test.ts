import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EXECUTE_CODE_TOOL } from '@/lib/e2b/execution-tool-names';
import { getE2BExecutor, pauseE2BSession } from '@/lib/e2b/runtime';
import type { E2BExecutor } from '@/lib/e2b/types';

type RuntimeModule = typeof import('@/lib/e2b/runtime');
type GateModule = typeof import('@/lib/e2b/gate');
type CodeExecutionPolicyModule = typeof import('@/lib/server/code-execution-policy');

vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn(),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/e2b/gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bCutoverEnabled: () => true,
  e2bExecutionEnabled: () => true,
  e2bProvisioningReady: () => true,
}));
vi.mock('@/lib/server/code-execution-policy', async (importOriginal) => ({
  ...(await importOriginal<CodeExecutionPolicyModule>()),
  resolveCloudCodeExecutionPolicy: async () => ({ allowed: true }),
}));

import { executeOfferedToolCall } from './tool-loop';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

// No operator switch is defined here; the store read is kept off the stubbed network.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));

function fakeExecutor(): E2BExecutor & {
  dispose: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
} {
  return {
    runCode: vi.fn(async () => ({ ok: true, outputs: [{ kind: 'stream', data: '2\n' }] })),
    writeFile: vi.fn(async () => ({ ok: true, outputs: [] })),
    createFolder: vi.fn(async () => ({ ok: true, outputs: [] })),
    pause: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
  } as never;
}

function runCode(conversationId: string | null) {
  return executeOfferedToolCall({
    call: {
      id: 'call-1',
      qualifiedName: EXECUTE_CODE_TOOL,
      args: { language: 'python', code: '1+1' },
    },
    offeredTools: new Set([EXECUTE_CODE_TOOL]),
    mcpTools: [],
    userId: 'user-1',
    organizationId: null,
    conversationId,
    model: 'fixture-model',
    requestId: 'request-1',
    planTier: 'premium',
    surface: 'web',
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
  });
}

beforeEach(() => {
  vi.mocked(getE2BExecutor).mockReset();
  vi.mocked(pauseE2BSession).mockClear();
});

describe('a code run with no conversation', () => {
  it('provisions its sandbox under a scope owned by the caller and this run', async () => {
    const executor = fakeExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(executor);

    await runCode(null);

    expect(getE2BExecutor).toHaveBeenCalledTimes(1);
    const [scope] = vi.mocked(getE2BExecutor).mock.calls[0]!;
    expect(scope).toMatchObject({
      tenantId: 'managed-cloud',
      userId: 'user-1',
      resource: { kind: 'chat_run', id: 'request-1' },
    });
    expect(scope).not.toHaveProperty('conversationId');
  });

  it('ends the sandbox when the run is done instead of pausing it for a later turn', async () => {
    const executor = fakeExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(executor);

    await runCode(null);

    expect(executor.dispose).toHaveBeenCalledTimes(1);
    expect(executor.pause).not.toHaveBeenCalled();
    expect(pauseE2BSession).not.toHaveBeenCalled();
  });

  it('keeps a conversation sandbox paused for the next turn', async () => {
    const executor = fakeExecutor();
    vi.mocked(getE2BExecutor).mockResolvedValue(executor);

    await runCode('conversation-1');

    const [scope] = vi.mocked(getE2BExecutor).mock.calls[0]!;
    expect(scope).toMatchObject({ userId: 'user-1', conversationId: 'conversation-1' });
    expect(scope).not.toHaveProperty('resource');
    expect(executor.pause).toHaveBeenCalledTimes(1);
    expect(executor.dispose).not.toHaveBeenCalled();
  });
});

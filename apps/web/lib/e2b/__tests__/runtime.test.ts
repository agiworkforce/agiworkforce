import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getPlanMaxSandboxes, getPlanSandboxTtlMs } from '@agiworkforce/types';
import { parseGitLsFilesStage } from '@/features/security-scan/server/selection';

type LoggerModule = typeof import('@/lib/logger');
type GateModule = typeof import('../gate');
type ComputeMeteringModule = typeof import('../compute-metering');
type EffectiveSubscriptionServiceModule =
  typeof import('@/lib/services/effective-subscription-service');
type ProviderAdapterServiceModule = typeof import('@/lib/services/provider-adapter-service');
type SessionStoreModule = typeof import('../session-store');
type ProviderProxyAccessCacheModule = typeof import('../provider-proxy-access-cache');

type ScanModule0 = typeof import('../templates');

process.env['CSRF_SECRET'] ||= 'a'.repeat(40);
process.env['NEXT_PUBLIC_APP_URL'] ||= 'https://app.agiworkforce.test';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('../gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bExecutionEnabled: vi.fn(() => true),
}));

const templateComputeShape = vi.fn(async (_templateId: unknown) => ({
  vcpuCount: null as number | null,
  memoryGib: null as number | null,
}));
vi.mock('../templates', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    templateComputeShape: (templateId: unknown) => templateComputeShape(templateId),
  };
});

const meterSandboxComputeInterval = vi.fn(async (_interval: unknown) => 0);
const sandboxComputeIsPriceable = vi.fn(() => true);
const getSandboxComputeMicrousdPerSecond = vi.fn((_shape?: unknown) => 46);
const COMPUTE_RESERVATION = {
  idempotencyKey: 'agi.e2b.compute.res-1',
  requestHash: 'hash-1',
  leaseToken: 'lease-1',
  estimatedCostMicrousd: 1_000_000,
  provider: 'e2b',
  model: 'e2b',
};
const reserveSandboxComputeInterval = vi.fn(async (input: unknown) => ({
  outcome: 'reserved' as const,
  ttlMs: (input as { ttlMs: number }).ttlMs,
  reservation: COMPUTE_RESERVATION,
}));
const releaseSandboxComputeReservation = vi.fn(async (_input: unknown) => {});
const markSandboxComputeStarted = vi.fn(async (_input: unknown) => {});
vi.mock('../compute-metering', async (importOriginal) => ({
  ...(await importOriginal<ComputeMeteringModule>()),
  markSandboxComputeStarted: (input: unknown) => markSandboxComputeStarted(input),
  meterSandboxComputeInterval: (interval: unknown) => meterSandboxComputeInterval(interval),
  sandboxComputeIsPriceable: () => sandboxComputeIsPriceable(),
  getSandboxComputeMicrousdPerSecond: (shape?: unknown) =>
    getSandboxComputeMicrousdPerSecond(shape),
  reserveSandboxComputeInterval: (input: unknown) => reserveSandboxComputeInterval(input),
  releaseSandboxComputeReservation: (input: unknown) => releaseSandboxComputeReservation(input),
}));

function entitledTo(planTier: string, entitled = true) {
  return { entitled, subscription: { plan_tier: planTier } } as unknown;
}
const resolveEntitlementBundle = vi.fn(async (_db: unknown, _userId: string) =>
  entitledTo('premium'),
);
vi.mock('@/lib/services/effective-subscription-service', async (importOriginal) => ({
  ...(await importOriginal<EffectiveSubscriptionServiceModule>()),
  resolveEntitlementBundle: (db: unknown, userId: string) => resolveEntitlementBundle(db, userId),
}));

const buildServerProviderAdapter = vi.fn((providerId: string): { config: { apiKey?: string } } => {
  throw new Error(`no managed key configured for ${providerId}`);
});
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterServiceModule>()),
  buildServerProviderAdapter: (providerId: string) => buildServerProviderAdapter(providerId),
}));

interface TestScope {
  tenantId: string;
  userId: string;
  conversationId?: string;
  resource?: { kind: 'code_session' | 'chat_run'; id: string };
  networkAccess?: 'none' | 'trusted' | 'full';
  planTier?: string;
  templateId?: string | null;
  explicitCredential?: { envVar: string; value: string } | null;
  releaseByMs?: number;
  provisionsCodeSession?: boolean;
}

function scope(conversationId: string, userId = 'user-1', planTier = 'premium'): TestScope {
  return { tenantId: 'managed-cloud', userId, conversationId, planTier };
}

function runScope(runId: string, userId = 'user-run', planTier = 'premium'): TestScope {
  return { tenantId: 'managed-cloud', userId, resource: { kind: 'chat_run', id: runId }, planTier };
}

function scopeKey(value: TestScope): string {
  const resource = value.resource
    ? `${value.resource.kind}:${value.resource.id}`
    : value.conversationId;
  return `${value.tenantId}:${value.userId}:${resource}`;
}

// These cases create the session's sandbox, so they are the provisioning call:
// every later call on a Code session only attaches to the sandbox it made.
function codeScope(
  codeSessionId: string,
  networkAccess: 'none' | 'trusted' | 'full' = 'none',
  extra: Partial<Pick<TestScope, 'templateId' | 'explicitCredential'>> = {},
): TestScope {
  return {
    tenantId: 'managed-cloud',
    userId: 'user-code',
    resource: { kind: 'code_session', id: codeSessionId },
    networkAccess,
    planTier: 'premium',
    provisionsCodeSession: true,
    ...extra,
  };
}

function attachedCodeScope(codeSessionId: string): TestScope {
  const { provisionsCodeSession: _provisions, ...attached } = codeScope(codeSessionId, 'trusted');
  return attached;
}

interface TestSession {
  sandboxId: string;
  contexts: Record<string, unknown>;
  activeSinceMs?: number;
  templateId?: string;
  extraHosts?: readonly string[];
  computeMicrousdPerSecond?: number;
  computeReservation?: typeof COMPUTE_RESERVATION;
}

const sessions = new Map<string, TestSession>();
const dnsAnswers = vi.hoisted(() => new Map<string, string[]>());
type DnsPromises = typeof import('node:dns/promises');
vi.mock('node:dns/promises', async (importOriginal) => {
  const actual = await importOriginal<DnsPromises>();
  const stub = {
    ...actual,
    resolve4: vi.fn(async (host: string) => {
      const answer = dnsAnswers.get(host);
      if (!answer) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
      return answer;
    }),
    resolve6: vi.fn(async () => {
      throw Object.assign(new Error('ENODATA'), { code: 'ENODATA' });
    }),
  };
  return { ...stub, default: stub };
});
vi.mock('../session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  CHAT_SANDBOX_NETWORK_ACCESS: 'trusted',
  getE2BSession: vi.fn(async (value: TestScope) => sessions.get(scopeKey(value)) ?? null),
  lookupE2BSession: vi.fn(async (value: TestScope) => {
    const session = sessions.get(scopeKey(value));
    return session ? { status: 'found', session } : { status: 'missing' };
  }),
  saveE2BSession: vi.fn(async (value: TestScope, session: unknown) => {
    sessions.set(scopeKey(value), session as TestSession);
  }),
  deleteE2BSession: vi.fn(async (value: TestScope) => {
    sessions.delete(scopeKey(value));
  }),
  withUserSandboxLock: vi.fn(async (_scope: TestScope, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  })),
}));

let sandboxCounter = 0;
const create = vi.fn(async () => {
  sandboxCounter += 1;
  return makeSandboxInstance(`sbx-${sandboxCounter}`);
});
const connect = vi.fn(async (sandboxId: string) => makeSandboxInstance(sandboxId));
// Killing takes the sandbox out of the listing, as the real API does, so a
// re-count after an eviction sees the slot it freed.
const staticKill = vi.fn(async (sandboxId?: string) => {
  if (sandboxId) listedSandboxes = listedSandboxes.filter((s) => s.sandboxId !== sandboxId);
  return true;
});
const staticPause = vi.fn(async () => true);
const staticGetInfo = vi.fn(async (): Promise<{ state: 'running' | 'paused' }> => ({
  state: 'running',
}));

interface ListedSandbox {
  metadata: Record<string, string>;
  sandboxId: string;
  startedAt: Date;
  state: 'running' | 'paused';
}
let listedSandboxes: ListedSandbox[] = [];
const staticList = vi.fn(
  (opts?: { query?: { metadata?: Record<string, string>; state?: string[] } }) => {
    const wanted = opts?.query?.metadata ?? {};
    const wantedStates = opts?.query?.state;
    const items = listedSandboxes.filter(
      (s) =>
        Object.entries(wanted).every(([k, v]) => s.metadata[k] === v) &&
        (!wantedStates || wantedStates.includes(s.state)),
    );
    let served = false;
    return {
      get hasNext() {
        return !served;
      },
      nextItems: vi.fn(async () => {
        if (served) return [];
        served = true;
        return items;
      }),
    };
  },
);

interface ListedProcess {
  pid: number;
  cmd: string;
  tag?: string;
}
let listedProcesses: ListedProcess[] = [];

function makeSandboxInstance(sandboxId: string) {
  return {
    sandboxId,
    createCodeContext: vi.fn(async ({ language }: { language: string }) => ({
      id: `ctx-${sandboxId}-${language}`,
      language,
      cwd: '/home/user',
    })),
    runCode: vi.fn(async (code: string) => ({
      logs: { stdout: [`ran: ${code}`], stderr: [] },
      text: undefined,
      error: undefined,
    })),
    files: { write: vi.fn(), makeDir: vi.fn() },
    commands: {
      run: vi.fn(async () => ({
        stdout: '/home/user\n',
        stderr: '',
        exitCode: 0,
      })),
      list: vi.fn(async () => listedProcesses),
      kill: vi.fn(async (pid: number) => {
        const before = listedProcesses.length;
        listedProcesses = listedProcesses.filter((process) => process.pid !== pid);
        return listedProcesses.length < before;
      }),
    },
    git: {
      clone: vi.fn(async () => ({ stdout: 'cloned', stderr: '', exitCode: 0 })),
      add: vi.fn(async () => ({ stdout: '', stderr: '', exitCode: 0 })),
      commit: vi.fn(async () => ({ stdout: 'committed', stderr: '', exitCode: 0 })),
      push: vi.fn(async () => ({ stdout: 'pushed', stderr: '', exitCode: 0 })),
    },
    updateNetwork: vi.fn(async () => undefined),
    kill: vi.fn(async () => true),
  };
}

vi.mock('@e2b/code-interpreter', () => ({
  Sandbox: {
    create,
    connect,
    kill: staticKill,
    pause: staticPause,
    getInfo: staticGetInfo,
    list: staticList,
  },
}));

const invalidateCachedProviderProxyAccess = vi.fn(async (_sessionId: string) => {});
vi.mock('../provider-proxy-access-cache', async (importOriginal) => ({
  ...(await importOriginal<ProviderProxyAccessCacheModule>()),
  invalidateCachedProviderProxyAccess: (sessionId: string) =>
    invalidateCachedProviderProxyAccess(sessionId),
}));

// Load the runtime once while the file is collected, after the env and mocks
// above exist. Imported first inside a test, its cold load counted against that
// test's timeout; on a slow runner it overran, and the abandoned call then
// consumed the next tests' one-shot mock values.
await import('../runtime');

function liveSandboxesFor(
  userId: string,
  count: number,
  state: 'running' | 'paused' = 'running',
): ListedSandbox[] {
  return Array.from({ length: count }, (_, i) => ({
    metadata: { userId, conversationId: `conv-${userId}-${i}` },
    sandboxId: `sbx-${userId}-${i}`,
    startedAt: new Date(1_000 + i * 1_000),
    state,
  }));
}

describe('getE2BExecutor, unpriced compute (GOV-5)', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
  });

  it('refuses to provision any sandbox when compute cannot be priced', async () => {
    sandboxComputeIsPriceable.mockReturnValueOnce(false);
    const { getE2BExecutor } = await import('../runtime');

    await expect(getE2BExecutor(scope('conv-unpriced', 'user-unpriced'))).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses a call with no owner scope before anything is created or reserved', async () => {
    const onUnavailable = vi.fn();
    const { getE2BExecutor } = await import('../runtime');

    await expect(
      getE2BExecutor(undefined as unknown as Parameters<typeof getE2BExecutor>[0], onUnavailable),
    ).resolves.toBeNull();
    expect(onUnavailable).toHaveBeenCalledWith('policy', undefined);
    expect(create).not.toHaveBeenCalled();
    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
  });

  it('refuses to provision when the sandbox shape resolves no rate', async () => {
    getSandboxComputeMicrousdPerSecond.mockReturnValueOnce(0);
    const { getE2BExecutor } = await import('../runtime');

    await expect(getE2BExecutor(scope('conv-unrated', 'user-unrated'))).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses an over-quota account before any sandbox second is burned', async () => {
    reserveSandboxComputeInterval.mockResolvedValueOnce({
      outcome: 'refused',
      error: { status: 402, code: 'insufficient_credits' },
    } as never);
    const causes: string[] = [];
    const { getE2BExecutor } = await import('../runtime');

    await expect(
      getE2BExecutor(scope('conv-broke', 'user-broke'), (cause) => causes.push(cause)),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    expect(causes).toEqual(['over-quota']);
  });

  it('does not call a busy Free day a limit of the account', async () => {
    const error = { status: 429, code: 'free_capacity_unavailable', freeReason: 'capacity_busy' };
    reserveSandboxComputeInterval.mockResolvedValueOnce({ outcome: 'refused', error } as never);
    const told: unknown[] = [];
    const { getE2BExecutor } = await import('../runtime');

    await expect(
      getE2BExecutor(scope('conv-busy', 'user-busy'), (...reason) => told.push(reason)),
    ).resolves.toBeNull();
    expect(told).toEqual([['provider-error', error]]);
  });

  it('releases the hold when the sandbox it was taken for never starts', async () => {
    create.mockRejectedValueOnce(new Error('no capacity'));
    const { getE2BExecutor } = await import('../runtime');

    await expect(getE2BExecutor(scope('conv-nostart', 'user-nostart'))).resolves.toBeNull();
    expect(releaseSandboxComputeReservation).toHaveBeenCalledWith(
      expect.objectContaining({ reservation: COMPUTE_RESERVATION }),
    );
  });

  it('snapshots the admitted rate onto the session it persists', async () => {
    getSandboxComputeMicrousdPerSecond.mockReturnValueOnce(92);
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor(scope('conv-snapshot-write'));

    expect(sessions.get(scopeKey(scope('conv-snapshot-write')))).toMatchObject({
      computeMicrousdPerSecond: 92,
    });
  });
});

describe('getE2BExecutor, run-scoped (no conversationId)', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('reserves compute for the run and tags the sandbox with it', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(runScope('run-1'));

    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
    expect(reserveSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-run', planTier: 'premium' }),
    );
    const opts = (create.mock.calls[0] as unknown[]).at(-1) as {
      metadata: Record<string, string>;
    };
    expect(opts.metadata).toMatchObject({ userId: 'user-run', chatRunId: 'run-1' });
    expect(sessions.get(scopeKey(runScope('run-1')))).toMatchObject({
      computeReservation: COMPUTE_RESERVATION,
    });
  });

  it('keeps two runs of one user in separate sandboxes', async () => {
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor(runScope('run-a'));
    await getE2BExecutor(runScope('run-b'));

    expect(create).toHaveBeenCalledTimes(2);
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses a run on a plan that grants no managed sandbox', async () => {
    const { getE2BExecutor } = await import('../runtime');

    await expect(
      getE2BExecutor(runScope('run-none', 'user-run', 'plan-without-sandboxes')),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('settles and kills the run sandbox when the run disposes it', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const run = runScope('run-end');
    const executor = await getE2BExecutor(run);
    const sandboxId = sessions.get(scopeKey(run))!.sandboxId;

    await executor!.dispose();

    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-run',
        sandboxId,
        reason: 'kill',
        reservation: COMPUTE_RESERVATION,
      }),
    );
    const instance = await create.mock.results[0]!.value;
    expect(instance.kill).toHaveBeenCalledTimes(1);
    expect(sessions.has(scopeKey(run))).toBe(false);
  });

  it('settles and kills the run sandbox even when its stored session cannot be read', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const run = runScope('run-store-lost');
    const executor = await getE2BExecutor(run);
    sessions.clear();

    await executor!.dispose();
    await executor!.dispose();

    expect(meterSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-run', reason: 'kill' }),
    );
    const instance = await create.mock.results[0]!.value;
    expect(instance.kill).toHaveBeenCalledTimes(1);
  });

  it('keeps a conversation sandbox for the next turn when it is disposed', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-dispose-keeps'));

    await executor!.dispose();

    expect(staticKill).not.toHaveBeenCalled();
    expect(sessions.has(scopeKey(scope('conv-dispose-keeps')))).toBe(true);
  });
});

describe('getE2BExecutor, conversation-scoped', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('creates a sandbox + context on first use and persists the session', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-1'));
    expect(create).toHaveBeenCalledTimes(1);
    expect(connect).not.toHaveBeenCalled();

    await executor!.runCode({ language: 'python', code: 'x = 1' });

    const saved = sessions.get(scopeKey(scope('conv-1')));
    expect(saved).toBeDefined();
    expect(saved!.contexts['python']).toBeDefined();
  });

  it('resumes via Sandbox.connect() instead of creating a new sandbox', async () => {
    sessions.set(scopeKey(scope('conv-2')), {
      sandboxId: 'sbx-existing',
      contexts: { python: { id: 'ctx-existing', language: 'python', cwd: '/home/user' } },
    });
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-2'));

    expect(connect).toHaveBeenCalledWith('sbx-existing', expect.any(Object));
    expect(create).not.toHaveBeenCalled();

    await executor!.runCode({ language: 'python', code: 'print(x)' });
    const instance = await connect.mock.results[0]!.value;
    expect(instance.createCodeContext).not.toHaveBeenCalled();
  });

  it('falls back to creating a fresh sandbox when resume fails', async () => {
    sessions.set(scopeKey(scope('conv-3')), { sandboxId: 'sbx-gone', contexts: {} });
    connect.mockRejectedValueOnce(new Error('sandbox not found'));

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-3'));

    expect(connect).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(executor).not.toBeNull();
  });

  it('kills the sandbox it could not reach before creating the replacement', async () => {
    sessions.set(scopeKey(scope('conv-transient')), { sandboxId: 'sbx-stranded', contexts: {} });
    connect.mockRejectedValueOnce(new Error('ECONNRESET'));

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-transient'));

    expect(executor).not.toBeNull();
    expect(staticKill).toHaveBeenCalledWith('sbx-stranded');
    expect(staticKill.mock.invocationCallOrder[0]!).toBeLessThan(
      create.mock.invocationCallOrder[0]!,
    );
    expect(sessions.get(scopeKey(scope('conv-transient')))!.sandboxId).not.toBe('sbx-stranded');
  });

  it('settles the stranded sandbox open compute interval before replacing it', async () => {
    sessions.set(scopeKey(scope('conv-transient-meter')), {
      sandboxId: 'sbx-stranded-meter',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
    });
    connect.mockRejectedValueOnce(new Error('ECONNRESET'));

    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(scope('conv-transient-meter'));

    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-stranded-meter', reason: 'kill' }),
    );
  });

  it('still replaces the sandbox when the release kill itself fails', async () => {
    sessions.set(scopeKey(scope('conv-kill-fails')), { sandboxId: 'sbx-unkillable', contexts: {} });
    connect.mockRejectedValueOnce(new Error('ECONNRESET'));
    staticKill.mockRejectedValueOnce(new Error('kill API unavailable'));

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-kill-fails'));

    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('dispose() persists the session instead of killing the sandbox', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-4'));
    await executor!.runCode({ language: 'python', code: 'x = 1' });
    await executor!.dispose();

    const instance = await create.mock.results[0]!.value;
    expect(instance.kill).not.toHaveBeenCalled();
    expect(sessions.has(scopeKey(scope('conv-4')))).toBe(true);
  });

  it('inherits the trusted chat default when the scope declares no networkAccess', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(scope('conv-net'));

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      allowInternetAccess?: boolean;
      network?: { allowOut?: string[]; denyOut?: string[] };
    };
    expect(createOptions.allowInternetAccess).toBeUndefined();
    expect(createOptions.network?.allowOut).toContain('github.com');
    expect(createOptions.network?.allowOut).toContain('registry.npmjs.org');
    expect(createOptions.network?.denyOut).toContain('0.0.0.0/0');
  });

  it('does not resume another user sandbox when the conversation id collides', async () => {
    sessions.set(scopeKey(scope('shared-conv', 'user-a')), {
      sandboxId: 'sbx-user-a',
      contexts: {},
    });

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('shared-conv', 'user-b'));

    expect(executor).not.toBeNull();
    expect(connect).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledOnce();
  });
});

describe('getE2BExecutor, managed Code session', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('isolates its mapping, metadata, egress policy, and terminal command', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-1', 'trusted'));

    expect(executor).not.toBeNull();
    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      metadata: Record<string, string>;
      network: { allowOut: string[]; denyOut: string[] };
    };
    expect(createOptions.metadata).toMatchObject({
      userId: 'user-code',
      codeSessionId: 'code-1',
    });
    expect(createOptions.metadata['conversationId']).toBeUndefined();
    expect(createOptions.network.allowOut).toContain('github.com');
    expect(createOptions.network.denyOut).toContain('0.0.0.0/0');

    const instance = await create.mock.results[0]!.value;
    expect(instance.updateNetwork).toHaveBeenCalledWith(
      expect.objectContaining({
        allowOut: expect.arrayContaining(['github.com', 'registry.npmjs.org']),
        denyOut: ['0.0.0.0/0'],
      }),
    );
    await expect(
      executor!.runCommand?.({ command: 'pwd', cwd: '/home/user' }),
    ).resolves.toMatchObject({
      ok: true,
      stdout: '/home/user\n',
      exitCode: 0,
    });
    expect(sessions.has(scopeKey(codeScope('code-1', 'trusted')))).toBe(true);
  });

  it('persists the template id on the session so a later close can resolve its vCPU cost', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(codeScope('code-template', 'trusted', { templateId: 'claude' }));

    const saved = sessions.get(scopeKey(codeScope('code-template', 'trusted')));
    expect(saved?.templateId).toBe('claude');
  });

  it('persists a code context across calls so a notebook cell can see an earlier one', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-notebook', 'trusted'));
    await executor!.runCode({ language: 'python', code: 'x = 1' });
    await executor!.runCode({ language: 'python', code: 'print(x)' });

    const instance = await create.mock.results[0]!.value;
    expect(instance.createCodeContext).toHaveBeenCalledTimes(1);
    expect(instance.runCode).toHaveBeenNthCalledWith(
      3,
      'print(x)',
      expect.objectContaining({ context: expect.objectContaining({ language: 'python' }) }),
    );
    const saved = sessions.get(scopeKey(codeScope('code-notebook', 'trusted')));
    expect(saved?.contexts['python']).toBeDefined();
  });

  it('fails closed when the requested network policy cannot be enforced', async () => {
    const broken = makeSandboxInstance('sbx-network-error');
    broken.updateNetwork.mockRejectedValueOnce(new Error('policy update failed'));
    create.mockResolvedValueOnce(broken);

    const { getE2BExecutor } = await import('../runtime');
    await expect(getE2BExecutor(codeScope('code-2', 'none'))).resolves.toBeNull();
    expect(staticPause).toHaveBeenCalledWith('sbx-network-error');
  });
});

describe('getE2BExecutor, a Code session whose sandbox is gone', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  // The sandbox holds the session's clone and its commits. An empty sandbox put
  // in its place answers every git step with "not a git repository", which read
  // as git refusing the step and kept the session asking for another try.
  it('refuses rather than creating an empty sandbox when the session has none', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const causes: string[] = [];

    const executor = await getE2BExecutor(attachedCodeScope('code-reclaimed'), (cause) =>
      causes.push(cause),
    );

    expect(executor).toBeNull();
    expect(causes).toEqual(['sandbox-ended']);
    expect(create).not.toHaveBeenCalled();
    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
    expect(sessions.has(scopeKey(attachedCodeScope('code-reclaimed')))).toBe(false);
  });

  it('refuses rather than replacing a sandbox the provider says is gone, and holds no compute', async () => {
    sessions.set(scopeKey(attachedCodeScope('code-unreachable')), {
      sandboxId: 'sbx-unreachable',
      contexts: {},
    });
    // The SDK's answer to connecting a sandbox that no longer exists.
    connect.mockRejectedValueOnce(
      Object.assign(new Error('Paused sandbox sbx-unreachable not found'), {
        name: 'SandboxNotFoundError',
      }),
    );
    const { getE2BExecutor } = await import('../runtime');
    const causes: string[] = [];

    const executor = await getE2BExecutor(attachedCodeScope('code-unreachable'), (cause) =>
      causes.push(cause),
    );

    expect(executor).toBeNull();
    expect(causes).toEqual(['sandbox-ended']);
    expect(create).not.toHaveBeenCalled();
    expect(releaseSandboxComputeReservation).toHaveBeenCalledTimes(
      reserveSandboxComputeInterval.mock.calls.length,
    );
    expect(sessions.has(scopeKey(attachedCodeScope('code-unreachable')))).toBe(false);
  });

  it('keeps the sandbox and its mapping when the connection to it only failed', async () => {
    sessions.set(scopeKey(attachedCodeScope('code-blip')), {
      sandboxId: 'sbx-blip',
      contexts: {},
    });
    connect.mockRejectedValueOnce(new Error('ECONNRESET'));
    const { getE2BExecutor } = await import('../runtime');
    const causes: string[] = [];

    const executor = await getE2BExecutor(attachedCodeScope('code-blip'), (cause) =>
      causes.push(cause),
    );

    expect(executor).toBeNull();
    expect(causes).toEqual(['provider-error']);
    expect(staticKill).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(sessions.get(scopeKey(attachedCodeScope('code-blip')))?.sandboxId).toBe('sbx-blip');
    expect(releaseSandboxComputeReservation).toHaveBeenCalledTimes(
      reserveSandboxComputeInterval.mock.calls.length,
    );
  });

  it('answers a mapping it cannot read as unavailable, not as a session whose sandbox ended', async () => {
    const { lookupE2BSession } = await import('../session-store');
    vi.mocked(lookupE2BSession).mockResolvedValueOnce({ status: 'unreadable' });
    const { getE2BExecutor } = await import('../runtime');
    const causes: string[] = [];

    const executor = await getE2BExecutor(attachedCodeScope('code-store-down'), (cause) =>
      causes.push(cause),
    );

    expect(executor).toBeNull();
    expect(causes).toEqual(['provider-error']);
    expect(create).not.toHaveBeenCalled();
    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
  });

  // Settling a spent interval re-reads the mapping. A store that fails on that
  // second read must not read as a gone sandbox: the mapping and sandbox exist.
  it('answers a mapping it cannot read again after settling a spent interval as unavailable', async () => {
    const rate = getSandboxComputeMicrousdPerSecond();
    sessions.set(scopeKey(attachedCodeScope('code-reread-down')), {
      sandboxId: 'sbx-reread-down',
      contexts: {},
      activeSinceMs: Date.now() - 290_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    });
    const { lookupE2BSession, getE2BSession } = await import('../session-store');
    const lookup = vi.mocked(lookupE2BSession);
    const get = vi.mocked(getE2BSession);
    const lookupStore = lookup.getMockImplementation()!;
    const getStore = get.getMockImplementation()!;
    // The first read answers; every read after it fails, whichever reader asks.
    let reads = 0;
    lookup.mockImplementation(async (value) =>
      ++reads > 1 ? { status: 'unreadable' } : lookupStore(value),
    );
    get.mockImplementation(async (value) => (++reads > 1 ? null : getStore(value)));
    const { getE2BExecutor } = await import('../runtime');
    const causes: string[] = [];

    let executor: Awaited<ReturnType<typeof getE2BExecutor>>;
    try {
      executor = await getE2BExecutor(attachedCodeScope('code-reread-down'), (cause) =>
        causes.push(cause),
      );
    } finally {
      lookup.mockImplementation(lookupStore);
      get.mockImplementation(getStore);
    }

    expect(executor).toBeNull();
    expect(causes).toEqual(['provider-error']);
    expect(connect).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(staticKill).not.toHaveBeenCalled();
    expect(sessions.get(scopeKey(attachedCodeScope('code-reread-down')))?.sandboxId).toBe(
      'sbx-reread-down',
    );
    expect(releaseSandboxComputeReservation).toHaveBeenCalledTimes(
      reserveSandboxComputeInterval.mock.calls.length,
    );
  });

  it('still attaches to the sandbox the session made', async () => {
    sessions.set(scopeKey(attachedCodeScope('code-live')), {
      sandboxId: 'sbx-live',
      contexts: {},
    });
    const { getE2BExecutor } = await import('../runtime');

    const executor = await getE2BExecutor(attachedCodeScope('code-live'));

    expect(executor).not.toBeNull();
    expect(connect).toHaveBeenCalledWith('sbx-live', expect.any(Object));
    expect(create).not.toHaveBeenCalled();
  });
});

describe('getE2BExecutor, harness credentials', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
    buildServerProviderAdapter.mockImplementation((providerId: string) => {
      throw new Error(`no managed key configured for ${providerId}`);
    });
  });

  it('withholds the raw managed provider key from a code-session sandbox for a harness the proxy does not cover, even when the platform has one', async () => {
    buildServerProviderAdapter.mockImplementation((providerId: string) => {
      if (providerId === 'factory') return { config: { apiKey: 'sk-managed-factory' } };
      throw new Error(`no managed key configured for ${providerId}`);
    });

    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(codeScope('code-droid', 'trusted', { templateId: 'droid' }));

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs).toBeUndefined();
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
  });

  it('withholds the raw key for opencode too, even though it is a multi-provider fallback, not a single-provider miss', async () => {
    buildServerProviderAdapter.mockImplementation((providerId: string) => {
      if (providerId === 'openai') return { config: { apiKey: 'sk-openai' } };
      throw new Error(`no managed key configured for ${providerId}`);
    });

    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(codeScope('code-opencode-danger', 'none', { templateId: 'opencode' }));

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs).toBeUndefined();
  });

  it('omits the credential entirely when no managed key resolves for the harness', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(codeScope('code-nokey', 'trusted', { templateId: 'droid' }));

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs).toBeUndefined();
  });

  it('never grants a harness key to a plan without managed sandbox entitlement', async () => {
    buildServerProviderAdapter.mockImplementation(() => ({
      config: { apiKey: 'sk-should-not-be-used' },
    }));

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor({
      tenantId: 'managed-cloud',
      userId: 'user-free',
      resource: { kind: 'code_session', id: 'code-free' },
      networkAccess: 'trusted',
      planTier: 'free',
      templateId: 'claude',
    });

    expect(executor).toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
  });

  it('lets an explicit credential on the scope win over managed resolution', async () => {
    buildServerProviderAdapter.mockImplementation(() => ({
      config: { apiKey: 'sk-managed-should-be-ignored' },
    }));

    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(
      codeScope('code-explicit', 'trusted', {
        templateId: 'claude',
        explicitCredential: { envVar: 'ANTHROPIC_API_KEY', value: 'sk-explicit' },
      }),
    );

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs).toEqual({ ANTHROPIC_API_KEY: 'sk-explicit' });
  });

  it('lists every provider opencode can auto-detect for a non-code-session (bare) scope, where the multi-provider proxy gap does not apply', async () => {
    buildServerProviderAdapter.mockImplementation((providerId: string) => {
      if (providerId === 'openai') return { config: { apiKey: 'sk-openai' } };
      throw new Error(`no managed key configured for ${providerId}`);
    });

    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      tenantId: 'managed-cloud',
      userId: 'user-code',
      conversationId: 'convo-opencode',
      networkAccess: 'trusted',
      planTier: 'premium',
      templateId: 'opencode',
    });

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs).toEqual({ OPENAI_API_KEY: 'sk-openai' });
  });

  it('carries the resolved credential into every sandbox command, including a resumed one', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(
      codeScope('code-cmd', 'trusted', {
        templateId: 'droid',
        explicitCredential: { envVar: 'FACTORY_API_KEY', value: 'sk-explicit-factory' },
      }),
    );
    await executor!.runCommand?.({ command: 'droid -p "hi"' });

    const instance = await create.mock.results[0]!.value;
    expect(instance.commands.run).toHaveBeenCalledWith(
      'droid -p "hi"',
      expect.objectContaining({ envs: { FACTORY_API_KEY: 'sk-explicit-factory' } }),
    );
  });

  it('hands a caller the NUL separators a command prints, and keeps them out of the text people read', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-nul', 'trusted'));
    const instance = await create.mock.results[0]!.value;
    const object = 'a'.repeat(40);
    instance.commands.run.mockResolvedValueOnce({
      stdout: `100644 ${object} 0\tsrc/api/users.ts\u0000100644 ${object} 0\tsrc/format.ts\u0000`,
      stderr: 'warn\u0000ing',
      exitCode: 0,
    });
    const listing = await executor!.runCommand!({ command: 'git ls-files -s -z' });
    expect(parseGitLsFilesStage(listing.stdout).map((file) => file.path)).toEqual([
      'src/api/users.ts',
      'src/format.ts',
    ]);
    expect(listing.stderr).toBe('warn\u0000ing');
    expect(listing.output).not.toContain('\u0000');

    instance.runCode.mockResolvedValueOnce({
      logs: { stdout: ['x\u0000y'], stderr: [] },
      results: [],
    });
    const ran = await executor!.runCode({ language: 'bash', code: 'printf "x\\0y"' });
    expect(ran).toMatchObject({ ok: true, output: 'xy' });
  });

  it('forwards the caller signal to the sandbox command so an abort can kill it', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-signal', 'trusted'));
    const controller = new AbortController();
    await executor!.runCommand?.({ command: 'ls', signal: controller.signal });

    const instance = await create.mock.results[0]!.value;
    expect(instance.commands.run).toHaveBeenCalledWith(
      'ls',
      expect.objectContaining({ signal: controller.signal }),
    );
  });
});

describe('getE2BExecutor, provider-proxy credential injection', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
    buildServerProviderAdapter.mockImplementation(() => ({
      config: { apiKey: 'sk-managed-should-never-reach-the-sandbox' },
    }));
  });

  it('injects the proxy base URL and a minted session token instead of the managed key', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const { verifyProviderProxyToken } = await import('../provider-proxy-token');
    await getE2BExecutor(codeScope('code-claude-proxy', 'trusted', { templateId: 'claude' }));

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs?.['ANTHROPIC_BASE_URL']).toBe(
      'https://app.agiworkforce.test/api/code/sessions/code-claude-proxy/provider-proxy',
    );
    const token = createOptions.envs?.['ANTHROPIC_API_KEY'];
    expect(token).toBeDefined();
    expect(token).not.toBe('sk-managed-should-never-reach-the-sandbox');
    expect(verifyProviderProxyToken(token!)).toMatchObject({
      sessionId: 'code-claude-proxy',
      userId: 'user-code',
      providerId: 'anthropic',
    });
  });

  it('proxies the harness even under full network access', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(
      codeScope('code-claude-full', 'full', { templateId: 'claude' }),
    );
    expect(executor).not.toBeNull();

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs?.['ANTHROPIC_API_KEY']).not.toBe(
      'sk-managed-should-never-reach-the-sandbox',
    );
  });

  it('an explicit credential still wins over the proxy', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(
      codeScope('code-claude-explicit', 'trusted', {
        templateId: 'claude',
        explicitCredential: { envVar: 'ANTHROPIC_API_KEY', value: 'sk-explicit' },
      }),
    );

    const createOptions = (create.mock.calls[0] as unknown[])[1] as {
      envs?: Record<string, string>;
    };
    expect(createOptions.envs).toEqual({ ANTHROPIC_API_KEY: 'sk-explicit' });
  });

  it('omits the credential rather than falling back to the raw key when the proxy has no base URL', async () => {
    const savedAppUrl = process.env['NEXT_PUBLIC_APP_URL'];
    delete process.env['NEXT_PUBLIC_APP_URL'];
    try {
      const { getE2BExecutor } = await import('../runtime');
      await getE2BExecutor(codeScope('code-claude-nourl', 'trusted', { templateId: 'claude' }));

      const createOptions = (create.mock.calls[0] as unknown[])[1] as {
        envs?: Record<string, string>;
      };
      expect(createOptions.envs).toBeUndefined();
    } finally {
      if (savedAppUrl === undefined) delete process.env['NEXT_PUBLIC_APP_URL'];
      else process.env['NEXT_PUBLIC_APP_URL'] = savedAppUrl;
    }
  });
});

describe('getE2BExecutor, full network interim guard', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('refuses full network when a managed credential would enter the sandbox unproxied', async () => {
    buildServerProviderAdapter.mockImplementation((providerId: string) => {
      if (providerId === 'factory') return { config: { apiKey: 'sk-managed-factory' } };
      throw new Error(`no managed key configured for ${providerId}`);
    });
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(
      codeScope('code-full-guard', 'full', { templateId: 'droid' }),
    );
    expect(executor).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('allows full network for a harness the credential proxy covers', async () => {
    buildServerProviderAdapter.mockImplementation((providerId: string) => {
      if (providerId === 'anthropic') return { config: { apiKey: 'sk-managed-anthropic' } };
      throw new Error(`no managed key configured for ${providerId}`);
    });
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(
      codeScope('code-full-proxied', 'full', { templateId: 'claude' }),
    );
    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('still allows full network for a runtime with no harness credential', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(
      codeScope('code-full-image', 'full', { templateId: 'code-interpreter-v1' }),
    );
    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('lets an explicit credential proceed under full network', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(
      codeScope('code-full-explicit', 'full', {
        templateId: 'claude',
        explicitCredential: { envVar: 'ANTHROPIC_API_KEY', value: 'sk-explicit' },
      }),
    );
    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('getE2BExecutor, egress allowlist', () => {
  beforeEach(() => {
    dnsAnswers.clear();
    dnsAnswers.set('api.example.com', ['93.184.216.34']);
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('always allows the provider-proxy host alongside the trusted preset', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(codeScope('code-proxy-host', 'trusted'));

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      network: { allowOut: string[] };
    };
    expect(createOptions.network.allowOut).toContain('app.agiworkforce.test');
  });

  it('allows exact extra hostnames on top of the trusted preset and drops a saved wildcard', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      ...codeScope('code-extra-hosts', 'trusted'),
      extraHosts: ['api.example.com', '*.internal.example.com'],
    });

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      network: { allowOut: string[] };
    };
    expect(createOptions.network.allowOut).toEqual(
      expect.arrayContaining(['api.example.com', 'github.com']),
    );
    expect(createOptions.network.allowOut).not.toContain('*.internal.example.com');
  });

  it('looks a saved host up again each time a session opens, and closes one that moved inside', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const session = { ...codeScope('code-moved-host', 'none'), extraHosts: ['api.example.com'] };
    await getE2BExecutor(session);
    dnsAnswers.set('api.example.com', ['169.254.169.254']);

    await getE2BExecutor(session);

    const instance = await connect.mock.results[0]!.value;
    expect(instance.updateNetwork).toHaveBeenCalledWith(
      expect.objectContaining({ allowOut: ['app.agiworkforce.test'] }),
    );
  });

  it('allows only the extra hosts and the proxy host under none, nothing else', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      ...codeScope('code-none-extra', 'none'),
      extraHosts: ['api.example.com'],
    });

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      network: { allowOut: string[]; denyOut: string[] };
      allowInternetAccess?: boolean;
    };
    expect(createOptions.allowInternetAccess).toBeUndefined();
    expect(createOptions.network.allowOut.sort()).toEqual(
      ['api.example.com', 'app.agiworkforce.test'].sort(),
    );
    expect(createOptions.network.denyOut).toEqual(['0.0.0.0/0']);
  });

  it('stays fully closed under none with no extra hosts configured', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(codeScope('code-none-plain', 'none'));

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      network?: { allowOut: string[] };
      allowInternetAccess?: boolean;
    };
    expect(createOptions.allowInternetAccess).toBeUndefined();
    expect(createOptions.network?.allowOut).toEqual(['app.agiworkforce.test']);
  });

  it('reads a file only when it is regular, and never past the cap', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-bounded-read'));
    const instance = (await (create.mock.results[0] as { value: Promise<unknown> }).value) as {
      files: Record<string, unknown>;
    };
    const signal = new AbortController().signal;
    const streamOf = (bytes: number) =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(bytes).fill(1));
          controller.close();
        },
      });
    instance.files['getInfo'] = vi.fn(async () => ({ type: 'file', size: 4, mode: 0o100644 }));
    instance.files['read'] = vi.fn(async () => streamOf(4));
    expect(await executor!.readFileBounded!('/a', { maxBytes: 8, signal })).toEqual({
      ok: true,
      bytes: new Uint8Array(4).fill(1),
    });
    // A FIFO's mode carries its own type bits.
    instance.files['getInfo'] = vi.fn(async () => ({ type: 'file', size: 0, mode: 0o010644 }));
    expect(await executor!.readFileBounded!('/a', { maxBytes: 8, signal })).toEqual({
      ok: false,
      reason: 'not_regular',
    });
    // The size said small; the bytes that arrive are not.
    instance.files['getInfo'] = vi.fn(async () => ({ type: 'file', size: 2, mode: 0o100644 }));
    instance.files['read'] = vi.fn(async () => streamOf(64));
    expect(await executor!.readFileBounded!('/a', { maxBytes: 8, signal })).toEqual({
      ok: false,
      reason: 'too_large',
    });
  });

  it('gives an isolated sandbox no egress at all, not even the proxy host', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({ ...codeScope('code-isolated', 'none'), isolated: true });

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      network?: { allowOut: string[] };
      allowInternetAccess?: boolean;
      envs?: Record<string, string>;
    };
    expect(createOptions.allowInternetAccess).toBe(false);
    expect(createOptions.network).toBeUndefined();
  });

  it('persists extra hosts so a later resumed call still enforces them', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      ...codeScope('code-sticky-hosts', 'trusted'),
      extraHosts: ['api.example.com'],
    });

    await getE2BExecutor(codeScope('code-sticky-hosts', 'trusted'));

    const instance = await connect.mock.results[0]!.value;
    expect(instance.updateNetwork).toHaveBeenCalledWith(
      expect.objectContaining({ allowOut: expect.arrayContaining(['api.example.com']) }),
    );
  });

  it('ignores extra hosts entirely under full network access', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      ...codeScope('code-full-extra', 'full'),
      extraHosts: ['api.example.com'],
    });

    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      allowInternetAccess?: boolean;
      network?: unknown;
    };
    expect(createOptions.allowInternetAccess).toBe(true);
    expect(createOptions.network).toBeUndefined();
  });
});

describe('getE2BExecutor, git operations', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('clones through the SDK git client with the given credential', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-git', 'trusted'));
    const result = await executor!.git!.clone({
      url: 'https://github.com/acme/widgets.git',
      path: '/home/user/project',
      depth: 1,
      username: 'x-access-token',
      password: 'installation-token',
    });

    const instance = await create.mock.results[0]!.value;
    expect(instance.git.clone).toHaveBeenCalledWith(
      'https://github.com/acme/widgets.git',
      expect.objectContaining({
        path: '/home/user/project',
        depth: 1,
        username: 'x-access-token',
        password: 'installation-token',
      }),
    );
    expect(result).toMatchObject({ ok: true, stdout: 'cloned' });
  });

  it('stages, commits and pushes through the git client', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-push', 'trusted'));

    await executor!.git!.add({ path: '/home/user/project', all: true });
    await executor!.git!.commit({ path: '/home/user/project', message: 'fix things' });
    const push = await executor!.git!.push({
      path: '/home/user/project',
      username: 'x-access-token',
      password: 'installation-token',
    });

    const instance = await create.mock.results[0]!.value;
    expect(instance.git.add).toHaveBeenCalledWith(
      '/home/user/project',
      expect.objectContaining({ all: true }),
    );
    expect(instance.git.commit).toHaveBeenCalledWith(
      '/home/user/project',
      'fix things',
      expect.any(Object),
    );
    expect(instance.git.push).toHaveBeenCalledWith(
      '/home/user/project',
      expect.objectContaining({ username: 'x-access-token', password: 'installation-token' }),
    );
    expect(push).toMatchObject({ ok: true, stdout: 'pushed' });
  });

  it('commits only the named paths, leaving the rest of the index out of the commit', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-commit-only', 'trusted'));

    const result = await executor!.git!.commit({
      path: '/home/user/project',
      message: "fix: don't trust req.query",
      only: ['src/api/users.ts'],
    });

    const instance = await create.mock.results[0]!.value;
    expect(instance.git.commit).not.toHaveBeenCalled();
    expect(instance.commands.run).toHaveBeenCalledWith(
      `'git' '-C' '/home/user/project' '--literal-pathspecs' 'commit' '-m' 'fix: don'\\''t trust req.query' '--only' '--' 'src/api/users.ts'`,
      expect.objectContaining({ envs: { GIT_TERMINAL_PROMPT: '0' } }),
    );
    expect(result.ok).toBe(true);
  });

  it('reports a failed path-limited commit as a command failure', async () => {
    const broken = makeSandboxInstance('sbx-commit-only-error');
    broken.commands.run.mockImplementation(async (...args: unknown[]) => {
      if (String(args[0]).includes("'commit'")) {
        throw Object.assign(new Error('nothing to commit'), { exitCode: 1, stderr: 'nothing' });
      }
      return { stdout: '/home/user\n', stderr: '', exitCode: 0 };
    });
    create.mockResolvedValueOnce(broken);

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-commit-only-error', 'trusted'));
    const result = await executor!.git!.commit({
      path: '/home/user/project',
      message: 'fix',
      only: ['a.ts'],
    });

    expect(result).toMatchObject({ ok: false, exitCode: 1 });
  });

  it('reports a failed clone as a normal command failure rather than throwing', async () => {
    const broken = makeSandboxInstance('sbx-git-error');
    broken.git.clone.mockRejectedValueOnce(
      Object.assign(new Error('auth failed'), { exitCode: 128, stderr: 'auth failed' }),
    );
    create.mockResolvedValueOnce(broken);

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-git-error', 'trusted'));
    const result = await executor!.git!.clone({
      url: 'https://github.com/acme/private.git',
      path: '/home/user/project',
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(128);
  });
});

describe('getE2BExecutor, per-user sandbox quota', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
    listedSandboxes = [];
  });

  it('tags a new sandbox with the userId so it is countable by the list API', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(scope('conv-q1', 'user-quota'));
    expect(create).toHaveBeenCalledTimes(1);
    const opts = (create.mock.calls[0] as unknown[])[0] as { metadata?: Record<string, string> };
    expect(opts.metadata?.['userId']).toBe('user-quota');
    expect(opts.metadata?.['conversationId']).toBe('conv-q1');
  });

  it('creates a fresh sandbox when the user is under the quota', async () => {
    listedSandboxes = liveSandboxesFor('user-under', getPlanMaxSandboxes('premium') - 1);
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-q2', 'user-under'));
    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('refuses a new sandbox (fail-closed) when the user is at the quota', async () => {
    listedSandboxes = liveSandboxesFor('user-max', getPlanMaxSandboxes('premium'));
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-q3', 'user-max'));
    expect(executor).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('frees the coldest paused slot rather than refusing the turn', async () => {
    listedSandboxes = [
      ...liveSandboxesFor('user-evict', getPlanMaxSandboxes('premium') - 2, 'running'),
      {
        metadata: { userId: 'user-evict', conversationId: 'conv-cold' },
        sandboxId: 'sbx-cold',
        startedAt: new Date(1),
        state: 'paused',
      },
      {
        metadata: { userId: 'user-evict', conversationId: 'conv-warm' },
        sandboxId: 'sbx-warm',
        startedAt: new Date(90_000),
        state: 'paused',
      },
    ];

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-new', 'user-evict'));

    expect(staticKill).toHaveBeenCalledWith('sbx-cold');
    expect(staticKill).not.toHaveBeenCalledWith('sbx-warm');
    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('never frees a slot for an isolated sandbox: it is refused instead', async () => {
    listedSandboxes = [
      ...liveSandboxesFor('user-script', getPlanMaxSandboxes('premium') - 1, 'running'),
      {
        metadata: { userId: 'user-script', codeSessionId: 'session-cold' },
        sandboxId: 'sbx-session',
        startedAt: new Date(1),
        state: 'paused',
      },
    ];
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor({
      ...runScope('script-1', 'user-script'),
      networkAccess: 'none',
      isolated: true,
      isolatedLifetimeMs: 150_000,
    });
    expect(executor).toBeNull();
    expect(staticKill).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('gives an isolated sandbox a short life that ends in a kill, not a pause', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      ...runScope('script-2'),
      networkAccess: 'none',
      isolated: true,
      isolatedLifetimeMs: 150_000,
    });
    const createOptions = (create.mock.calls[0] as unknown[])[0] as {
      timeoutMs: number;
      lifecycle: { onTimeout: string };
    };
    expect(createOptions.timeoutMs).toBeLessThanOrEqual(150_000);
    expect(createOptions.lifecycle.onTimeout).toBe('kill');
  });

  it('never frees a slot by killing the paused agent home, even when it is the coldest', async () => {
    listedSandboxes = [
      ...liveSandboxesFor('user-home', getPlanMaxSandboxes('premium') - 2, 'running'),
      {
        metadata: { userId: 'user-home', agentHome: 'agent-1' },
        sandboxId: 'sbx-home',
        startedAt: new Date(1),
        state: 'paused',
      },
      {
        metadata: { userId: 'user-home', conversationId: 'conv-warm' },
        sandboxId: 'sbx-warm',
        startedAt: new Date(90_000),
        state: 'paused',
      },
    ];

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-new', 'user-home'));

    expect(staticKill).not.toHaveBeenCalledWith('sbx-home');
    expect(staticKill).toHaveBeenCalledWith('sbx-warm');
    expect(executor).not.toBeNull();
  });

  it('never frees a slot by killing a paused Code session, whose clone exists nowhere else', async () => {
    const pausedCode = {
      metadata: { userId: 'user-code', codeSessionId: 'code-1' },
      sandboxId: 'sbx-code',
      startedAt: new Date(1),
      state: 'paused' as const,
    };
    listedSandboxes = [
      ...liveSandboxesFor('user-code', getPlanMaxSandboxes('premium') - 2, 'running'),
      pausedCode,
      {
        metadata: { userId: 'user-code', conversationId: 'conv-warm' },
        sandboxId: 'sbx-warm',
        startedAt: new Date(90_000),
        state: 'paused',
      },
    ];

    const { getE2BExecutor } = await import('../runtime');
    expect(await getE2BExecutor(scope('conv-new', 'user-code'))).not.toBeNull();
    expect(staticKill.mock.calls).toEqual([['sbx-warm']]);

    staticKill.mockClear();
    listedSandboxes = [
      ...liveSandboxesFor('user-code', getPlanMaxSandboxes('premium') - 1, 'running'),
      pausedCode,
    ];
    const causes: string[] = [];
    expect(
      await getE2BExecutor(scope('conv-newer', 'user-code'), (cause) => causes.push(cause)),
    ).toBeNull();
    expect(causes).toEqual(['no-capacity']);
    expect(staticKill).not.toHaveBeenCalled();
  });

  it('still refuses when every slot is held by a running sandbox', async () => {
    listedSandboxes = liveSandboxesFor('user-busy', getPlanMaxSandboxes('premium'), 'running');

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-busy', 'user-busy'));

    expect(staticKill).not.toHaveBeenCalled();
    expect(executor).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('counts only the requesting user, not other users, toward the quota', async () => {
    listedSandboxes = liveSandboxesFor('other-user', 20);
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-q4', 'fresh-user'));
    expect(executor).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('fails CLOSED when the quota list check throws', async () => {
    staticList.mockImplementationOnce(() => {
      throw new Error('list API unavailable');
    });
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-q5', 'user-listerr'));
    expect(executor).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('scales the sandbox ceiling with the plan', async () => {
    const { getE2BExecutor } = await import('../runtime');

    listedSandboxes = liveSandboxesFor('user-premium', getPlanMaxSandboxes('premium'));
    expect(await getE2BExecutor(scope('conv-b', 'user-premium', 'premium'))).toBeNull();

    listedSandboxes = liveSandboxesFor('user-max15', getPlanMaxSandboxes('premium'));
    expect(await getE2BExecutor(scope('conv-m', 'user-max15', 'ultra'))).not.toBeNull();
  });

  it('holds a lapsed paid plan to the Free sandbox ceiling and lifetime', async () => {
    resolveEntitlementBundle.mockResolvedValue(entitledTo('ultra', false));
    const lapsedScope = {
      tenantId: 'managed-cloud',
      userId: 'user-lapsed',
      conversationId: 'conv-lapsed',
    };
    const { getE2BExecutor } = await import('../runtime');

    listedSandboxes = liveSandboxesFor('user-lapsed', getPlanMaxSandboxes('free') - 1);
    expect(await getE2BExecutor(lapsedScope)).not.toBeNull();
    const opts = (create.mock.calls[0] as unknown[])[0] as { timeoutMs?: number };
    expect(opts.timeoutMs).toBe(getPlanSandboxTtlMs('free'));

    listedSandboxes = liveSandboxesFor('user-lapsed', getPlanMaxSandboxes('free'));
    expect(await getE2BExecutor({ ...lapsedScope, conversationId: 'conv-lapsed-2' })).toBeNull();
    resolveEntitlementBundle.mockResolvedValue(entitledTo('premium'));
  });

  it('gives an organization seat member the team plan ceiling and lifetime, not the free plan', async () => {
    resolveEntitlementBundle.mockResolvedValue(entitledTo('team'));
    const seatScope = {
      tenantId: 'managed-cloud',
      userId: 'user-seat',
      conversationId: 'conv-seat',
    };
    const { getE2BExecutor } = await import('../runtime');

    listedSandboxes = liveSandboxesFor('user-seat', getPlanMaxSandboxes('team') - 1);
    const executor = await getE2BExecutor(seatScope);
    expect(executor).not.toBeNull();
    const opts = (create.mock.calls[0] as unknown[])[0] as { timeoutMs?: number };
    expect(opts.timeoutMs).toBe(getPlanSandboxTtlMs('team'));

    listedSandboxes = liveSandboxesFor('user-seat', getPlanMaxSandboxes('team'));
    expect(await getE2BExecutor({ ...seatScope, conversationId: 'conv-seat-2' })).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
    resolveEntitlementBundle.mockResolvedValue(entitledTo('premium'));
  });

  it('admits bounded Free sandboxes but refuses non-managed trust boundaries and unknown tiers', async () => {
    const { getE2BExecutor } = await import('../runtime');
    expect(await getE2BExecutor(scope('conv-free', 'user-free', 'free'))).not.toBeNull();
    const opts = (create.mock.calls[0] as unknown[])[0] as { timeoutMs?: number };
    expect(opts.timeoutMs).toBe(getPlanSandboxTtlMs('free'));
    for (const tier of ['byok', 'local-only', 'not-a-tier']) {
      expect(await getE2BExecutor(scope(`conv-${tier}`, `user-${tier}`, tier))).toBeNull();
    }
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('applies the plan sandbox lifetime to conversation-scoped sandboxes', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(scope('conv-ttl', 'user-ttl', 'max'));
    const opts = (create.mock.calls[0] as unknown[])[0] as { timeoutMs?: number };
    expect(opts.timeoutMs).toBe(getPlanSandboxTtlMs('max'));
  });

  it('holds and times out a chat turn sandbox only until the turn releases it', async () => {
    const turnLeftMs = 5 * 60_000;
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor({
      ...scope('conv-turn', 'user-turn', 'team'),
      releaseByMs: Date.now() + turnLeftMs,
    });

    const held = (reserveSandboxComputeInterval.mock.calls[0] as unknown[])[0] as {
      ttlMs: number;
    };
    expect(held.ttlMs).toBeLessThanOrEqual(turnLeftMs);
    expect(held.ttlMs).toBeGreaterThan(turnLeftMs - 5_000);
    expect(held.ttlMs).toBeLessThan(getPlanSandboxTtlMs('team'));
    const opts = (create.mock.calls[0] as unknown[])[0] as { timeoutMs?: number };
    expect(opts.timeoutMs).toBe(held.ttlMs);
  });

  it('gives a Free sandbox only the lifetime its window funded, and says so on the first run', async () => {
    const funded = 3 * 60_000;
    reserveSandboxComputeInterval.mockResolvedValueOnce({
      outcome: 'reserved',
      ttlMs: funded,
      reservation: COMPUTE_RESERVATION,
    });
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(scope('conv-funded', 'user-funded', 'free'));

    const opts = (create.mock.calls[0] as unknown[])[0] as { timeoutMs?: number };
    expect(opts.timeoutMs).toBe(funded);
    const first = await executor!.runCode({ language: 'python', code: 'x = 1' });
    const second = await executor!.runCode({ language: 'python', code: 'x = 2' });
    expect(first.output.startsWith('This run can last about 3 minutes on Free.')).toBe(true);
    expect(second.output).not.toContain('on Free.');
  });

  it('resumes an active sandbox only for what its hold still funds', async () => {
    const conversation = scope('conv-resume-cap', 'user-resume-cap');
    const rate = getSandboxComputeMicrousdPerSecond();
    sessions.set(scopeKey(conversation), {
      sandboxId: 'sbx-resume-cap',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    });
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor(conversation);

    const opts = (connect.mock.calls[0] as unknown[])[1] as { timeoutMs: number };
    expect(opts.timeoutMs).toBeLessThanOrEqual(240_000);
    expect(opts.timeoutMs).toBeGreaterThan(230_000);
    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
  });

  it('settles a resumed interval whose hold funds less than a minimum run and admits it again', async () => {
    const conversation = scope('conv-resume-spent', 'user-resume-spent');
    const rate = getSandboxComputeMicrousdPerSecond();
    sessions.set(scopeKey(conversation), {
      sandboxId: 'sbx-resume-spent',
      contexts: {},
      activeSinceMs: Date.now() - 290_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    });
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor(conversation);

    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-resume-spent', reason: 'pause' }),
    );
    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(1);
  });

  it('settles an interval a shorter caller left open and holds the sandbox until this caller releases it', async () => {
    const conversation = scope('conv-rerun-then-turn', 'user-rerun-then-turn', 'team');
    const rate = getSandboxComputeMicrousdPerSecond();
    sessions.set(scopeKey(conversation), {
      sandboxId: 'sbx-rerun-then-turn',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    });
    const turnLeftMs = 6 * 60_000;
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor({ ...conversation, releaseByMs: Date.now() + turnLeftMs });

    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-rerun-then-turn', reason: 'pause' }),
    );
    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(reserveSandboxComputeInterval.mock.invocationCallOrder[0]!).toBeLessThan(
      meterSandboxComputeInterval.mock.invocationCallOrder[0]!,
    );
    const held = (reserveSandboxComputeInterval.mock.calls[0] as unknown[])[0] as {
      ttlMs: number;
    };
    expect(held.ttlMs).toBeLessThanOrEqual(turnLeftMs);
    expect(held.ttlMs).toBeGreaterThan(turnLeftMs - 5_000);
    const opts = (connect.mock.calls[0] as unknown[])[1] as { timeoutMs: number };
    expect(opts.timeoutMs).toBe(held.ttlMs);
  });

  it('leaves an open interval on the hold that funds it when its replacement is refused', async () => {
    const conversation = scope('conv-rerun-then-refused', 'user-rerun-then-refused', 'team');
    const rate = getSandboxComputeMicrousdPerSecond();
    const openInterval = {
      sandboxId: 'sbx-rerun-then-refused',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    };
    sessions.set(scopeKey(conversation), openInterval);
    reserveSandboxComputeInterval.mockResolvedValueOnce({
      outcome: 'refused',
      error: { status: 429, code: 'rolling_five_hour_limit_reached' },
    } as never);
    const causes: string[] = [];
    const { getE2BExecutor } = await import('../runtime');

    await expect(
      getE2BExecutor({ ...conversation, releaseByMs: Date.now() + 6 * 60_000 }, (cause) =>
        causes.push(cause),
      ),
    ).resolves.toBeNull();

    expect(causes).toEqual(['over-quota']);
    expect(meterSandboxComputeInterval).not.toHaveBeenCalled();
    expect(sessions.get(scopeKey(conversation))).toEqual(openInterval);
    expect(connect).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('continues an open interval a later caller reuses, so its earlier seconds are billed', async () => {
    const conversation = scope('conv-continued', 'user-continued', 'team');
    const admittedRate = getSandboxComputeMicrousdPerSecond() * 2;
    const admittedAtMs = Date.now() - 60_000;
    sessions.set(scopeKey(conversation), {
      sandboxId: 'sbx-continued',
      contexts: {},
      activeSinceMs: admittedAtMs,
      computeMicrousdPerSecond: admittedRate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: admittedRate * 300 },
    });
    const { getE2BExecutor } = await import('../runtime');

    const executor = await getE2BExecutor(conversation);
    expect(sessions.get(scopeKey(conversation))).toMatchObject({
      activeSinceMs: admittedAtMs,
      computeMicrousdPerSecond: admittedRate,
    });
    await executor!.pause!();

    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
    expect(meterSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({
        sandboxId: 'sbx-continued',
        startedAtMs: admittedAtMs,
        snapshotMicrousdPerSecond: admittedRate,
        reason: 'pause',
      }),
    );
  });

  it('measures what a reused hold still funds from when it was admitted, however often it is reused', async () => {
    const conversation = scope('conv-reused-twice', 'user-reused-twice');
    const rate = getSandboxComputeMicrousdPerSecond();
    sessions.set(scopeKey(conversation), {
      sandboxId: 'sbx-reused-twice',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    });
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor(conversation);
    await getE2BExecutor(conversation);

    expect(connect).toHaveBeenCalledTimes(2);
    for (const call of connect.mock.calls) {
      const { timeoutMs } = (call as unknown[])[1] as { timeoutMs: number };
      expect(timeoutMs).toBeLessThanOrEqual(240_000);
      expect(timeoutMs).toBeGreaterThan(230_000);
    }
    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
  });

  it('never shortens an open interval for a caller that releases before it ends', async () => {
    const conversation = scope('conv-turn-then-rerun', 'user-turn-then-rerun', 'team');
    const rate = getSandboxComputeMicrousdPerSecond();
    sessions.set(scopeKey(conversation), {
      sandboxId: 'sbx-turn-then-rerun',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      computeMicrousdPerSecond: rate,
      computeReservation: { ...COMPUTE_RESERVATION, estimatedCostMicrousd: rate * 300 },
    });
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor({ ...conversation, releaseByMs: Date.now() + 2 * 60_000 });

    expect(reserveSandboxComputeInterval).not.toHaveBeenCalled();
    expect(meterSandboxComputeInterval).not.toHaveBeenCalled();
    const opts = (connect.mock.calls[0] as unknown[])[1] as { timeoutMs: number };
    expect(opts.timeoutMs).toBeLessThanOrEqual(240_000);
    expect(opts.timeoutMs).toBeGreaterThan(230_000);
  });

  it('runs the quota check for a run with no conversation', async () => {
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(runScope('run-quota'));
    expect(staticList).toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('pauseE2BSession / killE2BSession', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    listedSandboxes = [];
  });

  it('pauseE2BSession pauses by sandbox ID without connecting', async () => {
    sessions.set(scopeKey(scope('conv-5')), { sandboxId: 'sbx-5', contexts: {} });
    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-5'));
    expect(staticPause).toHaveBeenCalledWith('sbx-5');
    expect(connect).not.toHaveBeenCalled();
  });

  it('uses the same recovery path for the live executor pause at turn end', async () => {
    const sessionScope = scope('conv-live-pause', 'user-live-pause', 'free');
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(sessionScope);
    const sandboxId = sessions.get(scopeKey(sessionScope))?.sandboxId;
    expect(sandboxId).toBeTruthy();
    staticPause.mockRejectedValueOnce(new Error('pause failed'));
    staticPause.mockRejectedValueOnce(new Error('pause retry failed'));

    await executor!.pause!();

    expect(staticGetInfo).toHaveBeenCalledWith(sandboxId);
    expect(staticKill).toHaveBeenCalledWith(sandboxId);
    expect(sessions.has(scopeKey(sessionScope))).toBe(false);
  });

  it('meters the open compute interval when a sandbox is paused', async () => {
    sessions.set(scopeKey(scope('conv-meter')), {
      sandboxId: 'sbx-meter',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
      computeReservation: COMPUTE_RESERVATION,
    });
    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-meter'));
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-meter', userId: 'user-1', reason: 'pause' }),
    );
    expect(sessions.get(scopeKey(scope('conv-meter')))?.computeReservation).toBeUndefined();
  });

  it('reserves and meters a new active interval when a paused Free sandbox resumes', async () => {
    const sessionScope = scope('conv-resume', 'user-resume', 'free');
    const { getE2BExecutor } = await import('../runtime');
    const first = await getE2BExecutor(sessionScope);
    expect(first).not.toBeNull();
    await first!.pause!();
    expect(sessions.get(scopeKey(sessionScope))?.computeReservation).toBeUndefined();

    const second = await getE2BExecutor(sessionScope);
    expect(second).not.toBeNull();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(2);
    await second!.pause!();
    expect(meterSandboxComputeInterval).toHaveBeenCalledTimes(2);
    expect(sessions.get(scopeKey(sessionScope))?.computeReservation).toBeUndefined();
  });

  it('keeps a settled interval closed when the executor is disposed after its pause', async () => {
    const sessionScope = scope('conv-pause-dispose', 'user-pause-dispose', 'free');
    const { getE2BExecutor } = await import('../runtime');
    const first = await getE2BExecutor(sessionScope);
    expect(first).not.toBeNull();
    await first!.pause!();
    await first!.dispose();
    await first!.dispose();

    const stored = sessions.get(scopeKey(sessionScope));
    expect(stored?.computeReservation).toBeUndefined();
    expect(stored?.activeSinceMs).toBeUndefined();

    const second = await getE2BExecutor(sessionScope);
    expect(second).not.toBeNull();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(2);
  });

  it('does not restore the mapping of a sandbox released by the pause fallback on dispose', async () => {
    const sessionScope = scope('conv-release-dispose', 'user-release-dispose', 'free');
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(sessionScope);
    staticPause.mockRejectedValueOnce(new Error('pause failed'));
    staticPause.mockRejectedValueOnce(new Error('pause retry failed'));

    await executor!.pause!();
    await executor!.dispose();

    expect(sessions.has(scopeKey(sessionScope))).toBe(false);
  });

  it('does not reuse a settled hold from a previously stored paused session', async () => {
    const sessionScope = scope('conv-legacy', 'user-legacy', 'free');
    sessions.set(scopeKey(sessionScope), {
      sandboxId: 'sbx-legacy',
      contexts: {},
      computeReservation: COMPUTE_RESERVATION,
    });
    const { getE2BExecutor } = await import('../runtime');
    await getE2BExecutor(sessionScope);

    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith('sbx-legacy', expect.any(Object));
  });

  it('releases a fresh resume hold before reserving a replacement sandbox', async () => {
    const sessionScope = scope('conv-resume-failed', 'user-resume-failed', 'free');
    sessions.set(scopeKey(sessionScope), { sandboxId: 'sbx-unreachable', contexts: {} });
    connect.mockRejectedValueOnce(new Error('sandbox expired'));

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(sessionScope);

    expect(executor).not.toBeNull();
    expect(releaseSandboxComputeReservation).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'sandbox_resume_failed' }),
    );
    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(2);
  });

  it('settles a pause that succeeded despite a provider response error', async () => {
    sessions.set(scopeKey(scope('conv-paused')), {
      sandboxId: 'sbx-paused',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
    });
    staticPause.mockRejectedValueOnce(new Error('response lost'));
    staticGetInfo.mockResolvedValueOnce({ state: 'paused' });

    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-paused'));

    expect(staticGetInfo).toHaveBeenCalledWith('sbx-paused');
    expect(staticPause).toHaveBeenCalledTimes(1);
    expect(staticKill).not.toHaveBeenCalled();
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-paused', reason: 'pause' }),
    );
    expect(sessions.get(scopeKey(scope('conv-paused')))?.activeSinceMs).toBeUndefined();
  });

  it('retries a failed pause once while preserving the sandbox session', async () => {
    sessions.set(scopeKey(scope('conv-retry')), {
      sandboxId: 'sbx-retry',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
    });
    staticPause.mockRejectedValueOnce(new Error('temporary pause failure'));

    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-retry'));

    expect(staticPause).toHaveBeenCalledTimes(2);
    expect(staticKill).not.toHaveBeenCalled();
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-retry', reason: 'pause' }),
    );
    expect(sessions.get(scopeKey(scope('conv-retry')))?.activeSinceMs).toBeUndefined();
  });

  it('releases a sandbox after repeated pause failure so it cannot hold the only Free slot', async () => {
    sessions.set(scopeKey(scope('conv-release')), {
      sandboxId: 'sbx-release',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
    });
    staticPause.mockRejectedValueOnce(new Error('pause failed'));
    staticPause.mockRejectedValueOnce(new Error('pause retry failed'));

    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-release'));

    expect(staticKill).toHaveBeenCalledWith('sbx-release');
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-release', reason: 'kill' }),
    );
    expect(sessions.has(scopeKey(scope('conv-release')))).toBe(false);
  });

  it('keeps a Code session sandbox after repeated pause failure and bills only what it ran', async () => {
    const sessionScope = attachedCodeScope('code-pause');
    sessions.set(scopeKey(sessionScope), {
      sandboxId: 'sbx-code-pause',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
    });
    staticPause.mockRejectedValueOnce(new Error('pause failed'));
    staticPause.mockRejectedValueOnce(new Error('pause retry failed'));

    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(sessionScope);

    expect(staticKill).not.toHaveBeenCalled();
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-code-pause', reason: 'pause' }),
    );
    expect(sessions.get(scopeKey(sessionScope))).toEqual({
      sandboxId: 'sbx-code-pause',
      contexts: {},
    });
  });

  it('keeps the interval and mapping when neither pause nor kill can be confirmed', async () => {
    const original = {
      sandboxId: 'sbx-uncertain',
      contexts: {},
      activeSinceMs: Date.now() - 120_000,
    };
    sessions.set(scopeKey(scope('conv-uncertain')), original);
    staticPause.mockRejectedValueOnce(new Error('pause failed'));
    staticPause.mockRejectedValueOnce(new Error('pause retry failed'));
    staticKill.mockRejectedValueOnce(new Error('kill failed'));

    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-uncertain'));

    expect(meterSandboxComputeInterval).not.toHaveBeenCalled();
    expect(sessions.get(scopeKey(scope('conv-uncertain')))).toEqual(original);
  });

  it('does not meter a session with no open interval', async () => {
    sessions.set(scopeKey(scope('conv-nometer')), { sandboxId: 'sbx-nometer', contexts: {} });
    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-nometer'));
    expect(meterSandboxComputeInterval).not.toHaveBeenCalled();
  });

  it('pauseE2BSession is a no-op when there is no session', async () => {
    const { pauseE2BSession } = await import('../runtime');
    await pauseE2BSession(scope('conv-missing'));
    expect(staticPause).not.toHaveBeenCalled();
  });

  it('killE2BSession kills by sandbox ID and clears the mapping', async () => {
    sessions.set(scopeKey(scope('conv-6', 'user-a')), {
      sandboxId: 'sbx-user-a',
      contexts: {},
    });
    sessions.set(scopeKey(scope('conv-6', 'user-b')), {
      sandboxId: 'sbx-user-b',
      contexts: {},
    });
    const { killE2BSession } = await import('../runtime');
    await killE2BSession(scope('conv-6', 'user-b'));
    expect(staticKill).toHaveBeenCalledWith('sbx-user-b');
    expect(sessions.has(scopeKey(scope('conv-6', 'user-b')))).toBe(false);
    expect(sessions.has(scopeKey(scope('conv-6', 'user-a')))).toBe(true);
  });

  it('meters with the sandbox shape resolved from the sandbox session, not the caller scope', async () => {
    templateComputeShape.mockResolvedValueOnce({ vcpuCount: 4, memoryGib: 8 });
    sessions.set(scopeKey(scope('conv-vcpu')), {
      sandboxId: 'sbx-vcpu',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      templateId: 'claude',
    });

    const { killE2BSession } = await import('../runtime');
    await killE2BSession(scope('conv-vcpu'));

    expect(templateComputeShape).toHaveBeenCalledWith('claude');
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-vcpu', vcpuCount: 4, memoryGib: 8 }),
    );
  });

  it('settles from the rate the sandbox was admitted at', async () => {
    sessions.set(scopeKey(scope('conv-snapshot')), {
      sandboxId: 'sbx-snapshot',
      contexts: {},
      activeSinceMs: Date.now() - 60_000,
      templateId: 'claude',
      computeMicrousdPerSecond: 92,
    });

    const { killE2BSession } = await import('../runtime');
    await killE2BSession(scope('conv-snapshot'));

    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxId: 'sbx-snapshot', snapshotMicrousdPerSecond: 92 }),
    );
  });
});

describe('getE2BExecutor, notebook cell outputs', () => {
  beforeEach(() => {
    sessions.clear();
    vi.clearAllMocks();
    sandboxCounter = 0;
  });

  it('initializes figure provenance once in the same Python context without changing user code', async () => {
    const instance = makeSandboxInstance('sbx-figure-provenance');
    create.mockResolvedValueOnce(instance);
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(codeScope('code-figure-provenance', 'trusted'));
    await executor!.runCode({ language: 'python', code: 'print("first")' });
    await executor!.runCode({ language: 'python', code: 'print("second")' });
    expect(instance.runCode).toHaveBeenCalledTimes(3);
    const bootstrap = instance.runCode.mock.calls[0]?.[0];
    expect(bootstrap).toContain('FigureCanvasBase.print_figure = print_figure');
    expect(bootstrap).not.toContain('print("first")');
    const calls = instance.runCode.mock.calls as unknown[][];
    expect(calls[1]?.[0]).toBe('print("first")');
    expect(calls[2]?.[0]).toBe('print("second")');
    expect(calls[0]?.[1]).toEqual(calls[1]?.[1]);
    expect(calls[1]?.[1]).toEqual(calls[2]?.[1]);
  });

  it('orders stream, image, html and text results the way the sandbox produced them', async () => {
    const instance = makeSandboxInstance('sbx-outputs');
    instance.runCode.mockResolvedValueOnce({
      logs: { stdout: [], stderr: [] },
      text: undefined,
      error: undefined,
    });
    instance.runCode.mockResolvedValueOnce({
      logs: { stdout: ['hello\n'], stderr: [] },
      text: undefined,
      error: undefined,
      results: [{ png: 'ZmFrZS1wbmc=' }, { html: '<table></table>' }, { text: 'plain result' }],
    } as unknown as Awaited<ReturnType<typeof instance.runCode>>);
    create.mockResolvedValueOnce(instance);

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(runScope('run-output'));
    const result = await executor!.runCode({ language: 'python', code: 'go()' });

    expect(result.outputs).toEqual([
      { kind: 'stream', data: 'hello\n' },
      { kind: 'image', data: 'ZmFrZS1wbmc=' },
      { kind: 'html', data: '<table></table>' },
      { kind: 'stream', data: 'plain result' },
    ]);
    expect(result.pngResults).toEqual(['ZmFrZS1wbmc=']);
  });

  it('appends the traceback as the final error output and marks the cell failed', async () => {
    const instance = makeSandboxInstance('sbx-error');
    instance.runCode.mockResolvedValueOnce({
      logs: { stdout: [], stderr: [] },
      text: undefined,
      error: undefined,
    });
    instance.runCode.mockResolvedValueOnce({
      logs: { stdout: [], stderr: [] },
      text: undefined,
      error: { name: 'NameError', value: 'x is not defined', traceback: 'Traceback...' },
      results: [],
    } as unknown as Awaited<ReturnType<typeof instance.runCode>>);
    create.mockResolvedValueOnce(instance);

    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(runScope('run-output'));
    const result = await executor!.runCode({ language: 'python', code: 'print(x)' });

    expect(result.ok).toBe(false);
    expect(result.outputs).toEqual([
      { kind: 'error', data: 'NameError: x is not defined\nTraceback...' },
    ]);
  });

  it('decodes base64 content into bytes before writing to the sandbox', async () => {
    const instance = makeSandboxInstance('sbx-write');
    create.mockResolvedValueOnce(instance);
    const { getE2BExecutor } = await import('../runtime');
    const executor = await getE2BExecutor(runScope('run-output'));
    const content = Buffer.from('hello').toString('base64');

    await executor!.writeFile({ path: '/home/user/hi.txt', content, encoding: 'base64' });

    expect(instance.files.write).toHaveBeenCalledTimes(1);
    const [writtenPath, writtenData] = instance.files.write.mock.calls[0] as [string, ArrayBuffer];
    expect(writtenPath).toBe('/home/user/hi.txt');
    expect(Buffer.from(writtenData).toString('utf8')).toBe('hello');
  });
});

describe('stopping a Code session without taking its workspace away', () => {
  const CODE_SCOPE = codeScope('session-stop');

  beforeEach(() => {
    sessions.clear();
    listedProcesses = [];
    vi.clearAllMocks();
  });

  function withSandbox(sandboxId = 'sbx-stop'): void {
    sessions.set(scopeKey(CODE_SCOPE), { sandboxId, contexts: {} });
  }

  it('kills the shell and browser the turn had running', async () => {
    withSandbox();
    listedProcesses = [
      { pid: 11, cmd: 'pnpm test' },
      { pid: 12, cmd: 'chromium --headless' },
    ];
    const { terminateE2BSessionProcesses } = await import('../runtime');

    const result = await terminateE2BSessionProcesses(CODE_SCOPE as never);

    expect(result).toEqual({ sandboxId: 'sbx-stop', killed: 2, survived: 0 });
    expect(staticKill).not.toHaveBeenCalled();
  });

  it('leaves the process the template itself started alone', async () => {
    withSandbox();
    listedProcesses = [
      { pid: 1, cmd: '/usr/bin/envd', tag: 'start_cmd' },
      { pid: 21, cmd: 'git push origin agi/fix' },
    ];
    const { terminateE2BSessionProcesses } = await import('../runtime');

    const result = await terminateE2BSessionProcesses(CODE_SCOPE as never);

    expect(result.killed).toBe(1);
    expect(listedProcesses.map((process) => process.pid)).toEqual([1]);
  });

  it('reports nothing killed when the session has no sandbox', async () => {
    const { terminateE2BSessionProcesses } = await import('../runtime');

    await expect(terminateE2BSessionProcesses(CODE_SCOPE as never)).resolves.toEqual({
      sandboxId: null,
      killed: 0,
      survived: 0,
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it('revokes the minted credential by ending the processes that hold it and dropping the gate', async () => {
    withSandbox();
    listedProcesses = [{ pid: 31, cmd: 'claude --print' }];
    const { revokeE2BSessionCredentials } = await import('../runtime');

    const result = await revokeE2BSessionCredentials(CODE_SCOPE as never);

    expect(result).toEqual({
      sandboxId: 'sbx-stop',
      killed: 1,
      survived: 0,
      gateCacheCleared: true,
    });
    expect(invalidateCachedProviderProxyAccess).toHaveBeenCalledWith('session-stop');
  });

  it('keeps the sandbox mapping so the partial work stays reachable', async () => {
    withSandbox();
    listedProcesses = [{ pid: 41, cmd: 'pytest' }];
    const { revokeE2BSessionCredentials } = await import('../runtime');

    await revokeE2BSessionCredentials(CODE_SCOPE as never);

    expect(sessions.get(scopeKey(CODE_SCOPE))?.sandboxId).toBe('sbx-stop');
  });
});

describe('getE2BExecutor, one hold per admitted sandbox lifetime', () => {
  beforeEach(() => {
    sessions.clear();
    listedSandboxes = [];
    vi.clearAllMocks();
  });

  it('holds the lifetime once for a sandbox every later turn resumes', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const conversation = scope('conv-resume', 'user-resume');

    await getE2BExecutor(conversation);
    await getE2BExecutor(conversation);
    await getE2BExecutor(conversation);

    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(sessions.get(scopeKey(conversation))?.computeReservation).toEqual(COMPUTE_RESERVATION);
  });

  it('settles the one hold the sandbox was admitted under when it is torn down', async () => {
    const { getE2BExecutor, killE2BSession } = await import('../runtime');
    const conversation = scope('conv-settle', 'user-settle');

    await getE2BExecutor(conversation);
    await getE2BExecutor(conversation);
    await killE2BSession(conversation as never);

    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(meterSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(meterSandboxComputeInterval).toHaveBeenCalledWith(
      expect.objectContaining({ reservation: COMPUTE_RESERVATION }),
    );
  });

  it('admits a replacement sandbox on its own hold when the old one is gone', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const conversation = scope('conv-replace', 'user-replace');

    await getE2BExecutor(conversation);
    connect.mockRejectedValueOnce(new Error('sandbox is gone'));
    await getE2BExecutor(conversation);

    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(2);
    expect(meterSandboxComputeInterval).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('refuses a replacement sandbox the account cannot pay for', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const conversation = scope('conv-replace-broke', 'user-replace-broke');
    const causes: string[] = [];

    await getE2BExecutor(conversation);
    connect.mockRejectedValueOnce(new Error('sandbox is gone'));
    reserveSandboxComputeInterval.mockResolvedValueOnce({
      outcome: 'refused',
      error: { status: 402, code: 'insufficient_credits' },
    } as never);

    await expect(getE2BExecutor(conversation, (cause) => causes.push(cause))).resolves.toBeNull();

    expect(create).toHaveBeenCalledTimes(1);
    expect(causes).toEqual(['over-quota']);
  });

  it('gives two conversations two holds', async () => {
    const { getE2BExecutor } = await import('../runtime');

    await getE2BExecutor(scope('conv-first', 'user-both'));
    await getE2BExecutor(scope('conv-second', 'user-both'));

    expect(reserveSandboxComputeInterval).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('marks the hold started once, when the sandbox it admitted is handed back', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const conversation = scope('conv-started', 'user-started');

    await expect(getE2BExecutor(conversation)).resolves.not.toBeNull();
    await getE2BExecutor(conversation);

    expect(markSandboxComputeStarted).toHaveBeenCalledTimes(1);
    expect(markSandboxComputeStarted).toHaveBeenCalledWith({
      userId: 'user-started',
      reservation: COMPUTE_RESERVATION,
    });
  });

  it('kills, not pauses, an isolated sandbox whose start cannot be recorded', async () => {
    const { getE2BExecutor } = await import('../runtime');
    markSandboxComputeStarted.mockRejectedValueOnce(new Error('ledger down'));
    await expect(
      getE2BExecutor({
        ...runScope('script-unrecorded', 'user-script-unrecorded'),
        networkAccess: 'none',
        isolated: true,
        isolatedLifetimeMs: 150_000,
      } as never),
    ).resolves.toBeNull();
    expect(staticKill).toHaveBeenCalledWith('sbx-' + sandboxCounter);
    expect(staticPause).not.toHaveBeenCalled();
  });

  it('refuses the executor, pauses the sandbox and releases its hold when the start cannot be recorded', async () => {
    const { getE2BExecutor } = await import('../runtime');
    const conversation = scope('conv-unrecorded', 'user-unrecorded');
    const causes: string[] = [];
    markSandboxComputeStarted.mockRejectedValueOnce(new Error('ledger down'));

    await expect(getE2BExecutor(conversation, (cause) => causes.push(cause))).resolves.toBeNull();

    expect(create).toHaveBeenCalledTimes(1);
    expect(staticPause).toHaveBeenCalledWith('sbx-' + sandboxCounter);
    expect(releaseSandboxComputeReservation).toHaveBeenCalledWith({
      userId: 'user-unrecorded',
      reservation: COMPUTE_RESERVATION,
      reason: 'sandbox_start_unrecorded',
    });
    expect(causes).toEqual(['provider-error']);
    expect(sessions.has(scopeKey(conversation))).toBe(false);
  });
});

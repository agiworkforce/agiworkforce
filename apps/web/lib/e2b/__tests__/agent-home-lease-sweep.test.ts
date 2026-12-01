import { NextRequest } from 'next/server';
import { AGENT_COMPUTER_CONTROL_LEASE_MS } from '@agiworkforce/cloud-contracts';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type KeyValueModule = typeof import('@/lib/server/key-value');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type AgentContinuationModule = typeof import('@/lib/agents/agent-continuation');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const mocks = vi.hoisted(() => ({
  sleep: vi.fn(),
  start: vi.fn(),
  query: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

let store: KeyValueStore | null = null;
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => store,
}));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  sleepAgentHome: mocks.sleep,
}));
vi.mock('@/lib/agents/agent-continuation', async (importOriginal) => ({
  ...(await importOriginal<AgentContinuationModule>()),
  startAgentContinuation: mocks.start,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: mocks.query }),
}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: (_db: unknown, scope: unknown) => ({ scope }),
}));

const { markContinuationOwed, readAgentHomeControl, renewControlLease, setAgentHomeControl } =
  await import('../agent-home-control');
const { releaseLapsedComputerControl } = await import('../agent-home-lease-sweep');

const USER = 'user-1';
const AGENT = '0190a000-0000-7000-8000-0000000000a1';
const ORG = '0190a000-0000-7000-8000-0000000000b1';
const T0 = 1_000_000;
const cron = () => new NextRequest('https://agiworkforce.test/api/cron/reclaim-sandboxes');

async function takeOver(nowMs = T0): Promise<void> {
  await markContinuationOwed(USER, AGENT, nowMs);
  await setAgentHomeControl(USER, AGENT, 'person', nowMs);
}

beforeEach(() => {
  vi.clearAllMocks();
  store = createMemoryKeyValueStore();
  mocks.sleep.mockResolvedValue(true);
  mocks.start.mockResolvedValue({ started: true, runId: 'run-1' });
  mocks.query.mockResolvedValue([{ organization_id: ORG }]);
});

describe('the control lease sweep', () => {
  it('returns control the person stopped renewing and starts one continuation', async () => {
    await takeOver();
    const later = T0 + AGENT_COMPUTER_CONTROL_LEASE_MS + 1;

    const report = await releaseLapsedComputerControl(cron(), later);

    expect(report).toMatchObject({ inspected: 1, returned: 1, resumed: 1, failed: 0 });
    const read = await readAgentHomeControl(USER, AGENT);
    expect(read.ok && read.control.holder).toBe('agent');
    expect(mocks.sleep).toHaveBeenCalledWith({ userId: USER, agentId: AGENT });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.start.mock.calls[0]![0]).toMatchObject({
      agentId: AGENT,
      scope: { userId: USER, organizationId: ORG },
    });
  });

  it('starts the continuation once however many sweeps run', async () => {
    await takeOver();
    const later = T0 + AGENT_COMPUTER_CONTROL_LEASE_MS + 1;
    await Promise.all([
      releaseLapsedComputerControl(cron(), later),
      releaseLapsedComputerControl(cron(), later),
    ]);
    await releaseLapsedComputerControl(cron(), later + 10);
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });

  it('leaves control alone while the lease is held, and a wake keeps it held', async () => {
    await takeOver();
    const beforeLapse = T0 + AGENT_COMPUTER_CONTROL_LEASE_MS - 1;
    expect(await releaseLapsedComputerControl(cron(), beforeLapse)).toMatchObject({
      retained: 1,
      returned: 0,
    });

    // A wake renews the lease a full window from now.
    expect(await renewControlLease(USER, AGENT, beforeLapse)).toBe(true);
    const pastTheOldLapse = T0 + AGENT_COMPUTER_CONTROL_LEASE_MS + 1;
    expect(await releaseLapsedComputerControl(cron(), pastTheOldLapse)).toMatchObject({
      retained: 1,
      returned: 0,
    });
    expect(mocks.start).not.toHaveBeenCalled();
    const read = await readAgentHomeControl(USER, AGENT);
    expect(read.ok && read.control.holder).toBe('person');

    const afterRenewedLapse = beforeLapse + AGENT_COMPUTER_CONTROL_LEASE_MS + 1;
    expect(await releaseLapsedComputerControl(cron(), afterRenewedLapse)).toMatchObject({
      returned: 1,
      resumed: 1,
    });
  });

  it('does not renew a lease for control the agent holds', async () => {
    expect(await renewControlLease(USER, AGENT, T0)).toBe(false);
    await takeOver();
    await setAgentHomeControl(USER, AGENT, 'agent', T0 + 5);
    expect(await renewControlLease(USER, AGENT, T0 + 10)).toBe(false);
    const read = await readAgentHomeControl(USER, AGENT);
    expect(read.ok && read.control.holder).toBe('agent');
  });

  it('starts nothing when nothing was taken over', async () => {
    const report = await releaseLapsedComputerControl(
      cron(),
      T0 + 10 * AGENT_COMPUTER_CONTROL_LEASE_MS,
    );
    expect(report.inspected).toBe(0);
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it('retries a continuation whose turn could not be started, once the return has had its window', async () => {
    await takeOver();
    await setAgentHomeControl(USER, AGENT, 'agent', T0 + 1);
    mocks.start.mockResolvedValue({ started: false, reason: 'unavailable' });

    // Too soon: the return that left it owed may still be retried by the person.
    expect(await releaseLapsedComputerControl(cron(), T0 + 1_000)).toMatchObject({ retained: 1 });
    expect(mocks.start).not.toHaveBeenCalled();

    const later = T0 + AGENT_COMPUTER_CONTROL_LEASE_MS + 1;
    await releaseLapsedComputerControl(cron(), later);
    expect(mocks.start).toHaveBeenCalledTimes(1);

    mocks.start.mockResolvedValue({ started: true, runId: 'run-2' });
    await releaseLapsedComputerControl(cron(), later + 1);
    expect(mocks.start).toHaveBeenCalledTimes(2);
    await releaseLapsedComputerControl(cron(), later + 2);
    expect(mocks.start).toHaveBeenCalledTimes(2);
  });

  it('keeps going when one agent fails', async () => {
    await takeOver();
    await markContinuationOwed('user-2', AGENT, T0);
    await setAgentHomeControl('user-2', AGENT, 'person', T0);
    mocks.start.mockRejectedValueOnce(new Error('boom'));
    const report = await releaseLapsedComputerControl(
      cron(),
      T0 + AGENT_COMPUTER_CONTROL_LEASE_MS + 1,
    );
    expect(report.inspected).toBe(2);
    expect(report.failed).toBe(1);
    expect(report.resumed).toBe(1);
  });
});

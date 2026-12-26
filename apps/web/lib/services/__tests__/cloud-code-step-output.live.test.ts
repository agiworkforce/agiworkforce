// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { SLOT_REGISTRY } from '@agiworkforce/types';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type RuntimeModule = typeof import('@/lib/e2b/runtime');
type LoopModule = typeof import('../cloud-code-agent-loop');
type LedgerModule = typeof import('../managed-usage-request-service');
type NoticeModule = typeof import('../agent-notification-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/feature-flags/capability-gate', () => ({
  assertCapabilityAvailable: vi.fn(),
  readKillSwitchGate: vi.fn(),
}));
vi.mock('@/lib/services/provider-adapter-service', () => ({
  buildServerProviderAdapter: vi.fn(() => ({ stream: vi.fn() })),
  buildProtocolRouteAdapter: vi.fn(),
  getProtocolRouteHarness: vi.fn(),
  hasServerProviderKey: vi.fn(),
  listAvailableManagedProviderIds: vi.fn(),
  resolveProviderFromModel: vi.fn(),
  resolveServerProviderCredentials: vi.fn(),
  toGenericUpstreamError: vi.fn(),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn(async () => ({ pause: vi.fn(), dispose: vi.fn() })),
}));
vi.mock('../agent-notification-service', async (importOriginal) => ({
  ...(await importOriginal<NoticeModule>()),
  notifyCloudCodeTurnEvent: vi.fn(),
}));
vi.mock('../cloud-code-agent-loop', async (importOriginal) => ({
  ...(await importOriginal<LoopModule>()),
  runCloudCodeAgentTurn: vi.fn(),
}));
vi.mock('../managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<LedgerModule>()),
  reserveManagedUsageRequest: vi.fn(async () => ({ userId: 'u' })),
  markManagedUsageProviderStarted: vi.fn(),
  finalizeManagedUsageRequest: vi.fn(),
}));

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const { runCloudCodeAgentTurn } = await import('../cloud-code-agent-loop');
const { createObservedProviderUsage } = await import('../managed-usage-accounting-service');
const { executePersistedAgentTurn } = await import('../cloud-code-agent-service');

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

async function inRolledBackTransaction(work: (tx: DatabaseAdapter) => Promise<void>) {
  await database!
    .transaction(async (tx) => {
      await work(tx);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

describe.runIf(live)('a Code turn whose tool printed what a column refuses', () => {
  it.each([
    ['more bytes than the column takes', `\u20ac${'a'.repeat(150_000)}`],
    ['NUL characters and an unpaired surrogate', 'a\u0000b\ud800c'],
  ])('stores the step and finishes after %s', async (_name, output) => {
    await inRolledBackTransaction(async (tx) => {
      const userId = randomUUID();
      const [session] = await tx.query<{ id: string }>(
        `insert into cloud_code_sessions (user_id, request_id, title, state)
         values ($1, $2, 'Read the changelog', 'ready') returning id`,
        [userId, randomUUID()],
      );
      const [turn] = await tx.query<{ id: string }>(
        `insert into cloud_code_agent_turns (session_id, user_id, goal, idempotency_key, state)
         values ($1, $2, 'read it', $3, 'running') returning id`,
        [session!.id, userId, randomUUID()],
      );
      vi.mocked(runCloudCodeAgentTurn).mockImplementation(async (input) => {
        await input.onEvent?.({
          type: 'tool-end',
          stepIndex: 1,
          toolName: 'read_file',
          toolArgs: { path: 'CHANGELOG.md', note: 'x\u0000y' },
          output,
          isError: false,
        });
        return {
          stopReason: 'done',
          stepsUsed: 1,
          usage: createObservedProviderUsage(),
          finalMessage: output,
          messages: [],
        };
      });

      const outcome = await executePersistedAgentTurn({
        db: tx,
        owner: { userId, organizationId: null },
        session: {
          networkAccess: 'none',
          runtimeId: null,
          workspacePath: '/home/user',
          repositoryUrl: null,
        },
        sessionId: session!.id,
        turnId: turn!.id,
        goal: 'read it',
        model: SLOT_REGISTRY.coding_balanced.modelId,
        provider: SLOT_REGISTRY.coding_balanced.provider,
        planTier: 'premium',
        idempotencyKey: randomUUID(),
        signal: new AbortController().signal,
      });

      expect(outcome.stopReason).toBe('done');
      const [step] = await tx.query<{ output: string; tool_args: Record<string, unknown> }>(
        'select output, tool_args from cloud_code_agent_steps where turn_id = $1',
        [turn!.id],
      );
      expect(step?.output).toBe(outcome.steps[0]?.output);
      expect(step?.output.length).toBeGreaterThan(0);
      expect(step?.tool_args).toEqual({ path: 'CHANGELOG.md', note: 'xy' });
      const [stored] = await tx.query<{ state: string }>(
        'select state from cloud_code_agent_turns where id = $1',
        [turn!.id],
      );
      expect(stored?.state).toBe('completed');
    });
  });
});

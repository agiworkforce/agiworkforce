// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * One Code Mode run in a real isolated E2B sandbox: the production executor
 * and host bridge, the real network policy and the real bounded reads. Only
 * what needs a database or Redis is held in memory (the plan read, compute
 * metering and the session map). Metered: run it on purpose only, with
 * AGI_TEST_LIVE_CODE_MODE=1 and an E2B_API_KEY in the environment.
 */
const LIVE = process.env['AGI_TEST_LIVE_CODE_MODE'] === '1' && Boolean(process.env['E2B_API_KEY']);

type ComputeMeteringModule = typeof import('@/lib/e2b/compute-metering');
type EffectiveSubscriptionServiceModule =
  typeof import('@/lib/services/effective-subscription-service');
type SessionStoreModule = typeof import('@/lib/e2b/session-store');
type TemplatesModule = typeof import('@/lib/e2b/templates');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/e2b/compute-metering', async (importOriginal) => ({
  ...(await importOriginal<ComputeMeteringModule>()),
  sandboxComputeIsPriceable: () => true,
  getSandboxComputeMicrousdPerSecond: () => 46,
  reserveSandboxComputeInterval: async (input: { ttlMs: number }) => ({
    outcome: 'reserved' as const,
    ttlMs: input.ttlMs,
    reservation: {
      idempotencyKey: 'live-code-mode',
      requestHash: 'live',
      leaseToken: 'live',
      estimatedCostMicrousd: 1_000_000,
      provider: 'e2b',
      model: 'e2b',
    },
  }),
  markSandboxComputeStarted: async () => undefined,
  meterSandboxComputeInterval: async () => 0,
  releaseSandboxComputeReservation: async () => undefined,
}));
vi.mock('@/lib/services/effective-subscription-service', async (importOriginal) => ({
  ...(await importOriginal<EffectiveSubscriptionServiceModule>()),
  resolveEntitlementBundle: async () => ({
    entitled: true,
    subscription: { plan_tier: 'premium' },
  }),
}));
const sessions = vi.hoisted(() => new Map<string, { sandboxId: string }>());
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<SessionStoreModule>()),
  getE2BSession: async (scope: { resource?: { id: string } }) =>
    sessions.get(scope.resource?.id ?? '') ?? null,
  saveE2BSession: async (scope: { resource?: { id: string } }, session: { sandboxId: string }) => {
    sessions.set(scope.resource?.id ?? '', session);
  },
  deleteE2BSession: async () => undefined,
  withUserSandboxLock: async (_scope: unknown, critical: () => Promise<unknown>) => ({
    locked: true,
    result: await critical(),
  }),
}));
vi.mock('@/lib/e2b/templates', async (importOriginal) => ({
  ...(await importOriginal<TemplatesModule>()),
  templateComputeShape: async () => ({ vcpuCount: null, memoryGib: null }),
}));

import { managedCloudChatRunE2BSessionScope } from '@/lib/e2b/session-store';
import { getE2BExecutor } from '@/lib/e2b/runtime';
import type { E2BExecutor } from '@/lib/e2b/types';
import { runToolScript } from './code-mode';

const runId = `script-live-${randomUUID()}`;
let executor: E2BExecutor | null = null;

afterAll(async () => {
  await executor?.dispose();
});

// llm-guardrail-allow: metered live sandbox run, opt-in through AGI_TEST_LIVE_CODE_MODE and an E2B key.
describe.skipIf(!LIVE)('Code Mode in a real isolated sandbox', () => {
  it(
    'blocks the network, round-trips calls, bounds the result, stops, and leaves no sandbox',
    { timeout: 180_000 },
    async () => {
      executor = await getE2BExecutor({
        ...managedCloudChatRunE2BSessionScope('live-code-mode-user', runId),
        networkAccess: 'none',
        isolated: true,
        isolatedLifetimeMs: 150_000,
      });
      expect(executor).not.toBeNull();
      const calls: string[] = [];
      const callTool = async ({ name, args }: { name: string; args: Record<string, unknown> }) => {
        calls.push(name);
        return { ok: true, text: JSON.stringify({ n: Number(args['n'] ?? 0) }) };
      };

      const result = await runToolScript({
        executor: executor!,
        runId: randomUUID(),
        callTool,
        code: [
          "let network = 'blocked';",
          "try { await fetch('https://example.com', { signal: AbortSignal.timeout(8000) }); network = 'open'; } catch { network = 'blocked'; }",
          "const a = await tools.call('t__a', { n: 1 });",
          "const b = await tools.call('t__b', { n: a.json().n + 1 });",
          "const c = await tools.call('t__c', { n: b.json().n + 1 });",
          "const [p, q] = await Promise.all([tools.call('t__p', { n: 10 }), tools.call('t__q', { n: 20 })]);",
          'return { network, chain: c.json().n, parallel: [p.json().n, q.json().n] };',
        ].join('\n'),
      });
      expect(result.isError).toBe(false);
      expect(result.content).toContain('"network": "blocked"');
      expect(result.content).toContain('"chain": 3');
      expect(result.content).toContain('10');
      expect(calls.sort()).toEqual(['t__a', 't__b', 't__c', 't__p', 't__q']);

      const oversized = await runToolScript({
        executor: executor!,
        runId: randomUUID(),
        callTool,
        code: "return 'x'.repeat(400000);",
      });
      expect(oversized.isError).toBe(true);
      // The host's bounded read refuses result.json past its byte cap; the
      // character cap applied after a full read has a different message.
      expect(oversized.content).toContain('returned more than 256000 bytes');

      const stop = new AbortController();
      setTimeout(() => stop.abort(), 3_000);
      const stopped = await runToolScript({
        executor: executor!,
        runId: randomUUID(),
        callTool,
        signal: stop.signal,
        code: 'await new Promise((resolve) => setTimeout(resolve, 60000)); return 1;',
      });
      expect(stopped.isError).toBe(true);
      expect(stopped.content).toContain('stopped before it finished');

      const sandboxId = sessions.get(runId)?.sandboxId;
      expect(sandboxId).toBeTruthy();
      const { Sandbox, SandboxNotFoundError } = await import('@e2b/code-interpreter');
      expect((await Sandbox.getInfo(sandboxId!)).state).toBe('running');
      await executor!.dispose();
      executor = null;
      // A sandbox is only ever running or paused; a killed one is not found.
      await expect(Sandbox.getInfo(sandboxId!)).rejects.toBeInstanceOf(SandboxNotFoundError);
    },
  );
});

import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import type { RegistryLike } from '../../src/live';
import type { ProviderChatRequest, StreamChunkLike, StreamingAdapter } from '../../src/provider';
import {
  describeRequest,
  loadRows,
  readPinnedPrompt,
  readRequestFacts,
  requestDigest,
  rowFingerprint,
  type EvalRow,
} from '../lib';
import {
  FIRST_PARTY_HOST,
  buildChatRequest,
  guardedFetch,
  readAnthropicKey,
  redact,
  resolveTarget,
  runMeasurement,
  scrubEnvironment,
  totals,
} from '../run';

const REGISTRY = JSON.parse(
  readFileSync(
    new URL('../../../../packages/ai/model-registry/generated/registry.json', import.meta.url),
    'utf8',
  ),
) as RegistryLike & { routes: Record<string, Record<string, unknown>> };

const prompt = readPinnedPrompt();
const facts = readRequestFacts();
const digest = requestDigest(describeRequest(prompt, facts));
const rows = loadRows().slice(0, 12);
const pricing = { inputPerMillion: 1, outputPerMillion: 5 };
const target = { modelKey: 'stub-model', providerModelId: 'stub-model-id', pricing };

const reply = JSON.stringify({ sensitive: 'no', categories: [], topic: 'none', language: 'en' });

function adapterOf(
  script: (request: ProviderChatRequest, call: number) => StreamChunkLike[],
  seen: ProviderChatRequest[] = [],
): StreamingAdapter {
  let call = 0;
  return {
    stream(request) {
      call += 1;
      seen.push(request);
      const chunks = script(request, call);
      return (async function* () {
        for (const chunk of chunks) yield chunk;
      })();
    },
  };
}

const okChunks = (costUsd: number): StreamChunkLike[] => [
  { type: 'text-delta', delta: reply },
  { type: 'usage', inputTokens: 900, outputTokens: 30, costUsd },
  { type: 'stop', reason: 'end_turn' },
];

const run = (
  overrides: Partial<Parameters<typeof runMeasurement>[0]> & { adapter: StreamingAdapter },
) =>
  runMeasurement({
    rows,
    prompt,
    facts,
    target,
    digest,
    budgetUsd: 1,
    concurrency: 1,
    sleep: async () => {},
    ...overrides,
  });

describe('the live runner, driven by a fake adapter', () => {
  it('sends the classifier request: its prompt, one JSON turn message, schema, cap and temperature', async () => {
    const seen: ProviderChatRequest[] = [];
    const result = await run({ adapter: adapterOf(() => okChunks(0.001), seen) });
    expect(result.stoppedBecause).toBe('finished');
    expect(Object.keys(result.rows)).toHaveLength(rows.length);
    const request = seen[0] as unknown as Record<string, unknown>;
    expect(request['system']).toBe(prompt.text);
    expect(request['maxOutputTokens']).toBe(facts.maxOutputTokens);
    expect(request['temperature']).toBe(0);
    expect(request['model']).toBe('stub-model-id');
    expect(request['responseFormat']).toMatchObject({ type: 'json_schema', strict: true });
    const message = (request['messages'] as { role: string; content: string }[])[0];
    expect(message?.role).toBe('user');
    expect(JSON.parse(message?.content ?? '')).toEqual({
      user_message: rows[0]?.user,
      assistant_answer: rows[0]?.answer,
    });
    expect(Object.keys(JSON.parse(message?.content ?? '')).sort()).toEqual([
      'assistant_answer',
      'user_message',
    ]);
  });

  it('records reply, usage, cost and a fingerprint for each row, and checkpoints as it goes', async () => {
    const checkpoint = vi.fn();
    const result = await run({ adapter: adapterOf(() => okChunks(0.002)), checkpoint });
    expect(checkpoint).toHaveBeenCalledTimes(rows.length);
    const first = result.rows[rows[0]?.id ?? ''];
    expect(first?.reply).toBe(reply);
    expect(first?.usage).toMatchObject({ inputTokens: 900, outputTokens: 30 });
    expect(first?.fingerprint).toBe(rowFingerprint(rows[0] as EvalRow, digest));
    expect(totals(result.rows)).toMatchObject({
      rows: rows.length,
      failed: 0,
      inputTokens: 900 * rows.length,
    });
  });

  it('stops when the estimated cost passes the budget', async () => {
    const result = await run({ adapter: adapterOf(() => okChunks(0.4)), budgetUsd: 1 });
    expect(result.stoppedBecause).toBe('budget');
    expect(result.calls).toBe(3);
    expect(result.spentUsd).toBeCloseTo(1.2, 5);
  });

  it('stops at once on an account failure and does not retry it', async () => {
    const seen: ProviderChatRequest[] = [];
    const result = await run({
      adapter: adapterOf(() => [{ type: 'error', code: '401', message: 'bad credential' }], seen),
    });
    expect(result.stoppedBecause).toBe('account');
    expect(seen).toHaveLength(1);
  });

  it('stops after five failed calls in a row, and keeps the failures as errors, not replies', async () => {
    const result = await run({
      adapter: adapterOf(() => [{ type: 'error', code: '500', message: 'overloaded' }]),
    });
    expect(result.stoppedBecause).toBe('errors');
    expect(
      Object.values(result.rows).every(
        (entry) => entry.reply === undefined && entry.error !== undefined,
      ),
    ).toBe(true);
  });

  it('retries a transient failure once and records the answer', async () => {
    const result = await run({
      rows: rows.slice(0, 1),
      adapter: adapterOf((_request, call) =>
        call === 1 ? [{ type: 'error', code: '529', message: 'busy' }] : okChunks(0.001),
      ),
    });
    expect(result.rows[rows[0]?.id ?? '']?.reply).toBe(reply);
  });

  it('resumes: rows already recorded under the same fingerprint are not called again', async () => {
    const first = await run({ rows: rows.slice(0, 5), adapter: adapterOf(() => okChunks(0.001)) });
    const seen: ProviderChatRequest[] = [];
    const second = await run({
      existing: first.rows,
      adapter: adapterOf(() => okChunks(0.001), seen),
    });
    expect(seen).toHaveLength(rows.length - 5);
    expect(Object.keys(second.rows)).toHaveLength(rows.length);
  });

  it('calls again for a row whose recorded fingerprint no longer matches', async () => {
    const stale = { [rows[0]?.id ?? '']: { fingerprint: 'old', reply } };
    const seen: ProviderChatRequest[] = [];
    await run({
      rows: rows.slice(0, 1),
      existing: stale,
      adapter: adapterOf(() => okChunks(0.001), seen),
    });
    expect(seen).toHaveLength(1);
  });

  it('never puts the credential in a recorded error', async () => {
    const secret = 'sk-test-secret-value';
    const result = await run({
      rows: rows.slice(0, 1),
      secret,
      adapter: adapterOf(() => [
        { type: 'error', code: '500', message: `upstream said ${secret}` },
      ]),
    });
    const text = JSON.stringify(result.rows);
    expect(text).not.toContain(secret);
    expect(text).toContain('[redacted]');
  });
});

describe('what the runner refuses', () => {
  it('resolves the classifier slot to a first-party Anthropic route', () => {
    const resolved = resolveTarget(facts.slot, REGISTRY);
    expect(resolved.routeProvider).toBe('anthropic');
    expect(resolved.providerModelId.length).toBeGreaterThan(0);
  });

  function withRoute(change: Record<string, unknown>): RegistryLike {
    const resolved = resolveTarget(facts.slot, REGISTRY);
    const routes = Object.fromEntries(
      Object.entries(REGISTRY.routes).map(([id, route]) => [
        id,
        route['modelKey'] === resolved.modelKey ? { ...route, ...change } : route,
      ]),
    );
    return { ...REGISTRY, routes } as unknown as RegistryLike;
  }

  it('refuses a slot whose route is not Anthropic', () => {
    expect(() => resolveTarget(facts.slot, withRoute({ provider: 'openai' }))).toThrow(
      /only measures Anthropic/u,
    );
  });

  it('refuses a gateway route', () => {
    expect(() => resolveTarget(facts.slot, withRoute({ gateway: 'some_gateway' }))).toThrow(
      /gateway route/u,
    );
  });

  it('refuses a route with no pricing, because the cost cap could not be enforced', () => {
    expect(() => resolveTarget(facts.slot, withRoute({ pricing: undefined }))).toThrow(
      /no registry pricing/u,
    );
  });

  it('sends nothing to a host other than the provider, nor over plain http', () => {
    const inner = vi.fn(async () => new Response('{}'));
    const guarded = guardedFetch(inner as unknown as typeof fetch);
    expect(() => guarded('https://gateway.example.net/v1/messages')).toThrow(/refusing a request/u);
    expect(() => guarded(`http://${FIRST_PARTY_HOST}/v1/messages`)).toThrow(/refusing a request/u);
    expect(() => guarded(new URL('https://api.openai.com/v1/responses'))).toThrow(
      /refusing a request/u,
    );
    expect(inner).not.toHaveBeenCalled();
    guarded(`https://${FIRST_PARTY_HOST}/v1/messages`);
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it('reads only the Anthropic key from an environment file', () => {
    const file = [
      '# comment',
      'OPENAI_API_KEY=other-key',
      'export ANTHROPIC_API_KEY="quoted-key"',
      'ANTHROPIC_BASE_URL=https://gateway.example.net',
    ].join('\n');
    expect(readAnthropicKey(file)).toBe('quoted-key');
    expect(readAnthropicKey("ANTHROPIC_API_KEY='single'")).toBe('single');
    expect(readAnthropicKey('ANTHROPIC_API_KEY=')).toBeNull();
    expect(readAnthropicKey('OPENAI_API_KEY=other-key')).toBeNull();
  });

  it('scrubs every provider, gateway and base-URL variable from the environment', () => {
    const env: NodeJS.ProcessEnv = {
      ANTHROPIC_BASE_URL: 'x',
      ANTHROPIC_AUTH_TOKEN: 'x',
      AGI_ROUTING_GATEWAY_ROUTES: 'x',
      AI_GATEWAY_API_KEY: 'x',
      OPENAI_API_KEY: 'x',
      PATH: '/bin',
    };
    expect(scrubEnvironment(env).sort()).toEqual([
      'AGI_ROUTING_GATEWAY_ROUTES',
      'AI_GATEWAY_API_KEY',
      'ANTHROPIC_AUTH_TOKEN',
      'ANTHROPIC_BASE_URL',
      'OPENAI_API_KEY',
    ]);
    expect(env).toEqual({ PATH: '/bin' });
  });

  it('redacts a secret wherever it appears', () => {
    expect(redact('a sk-1 b sk-1', 'sk-1')).toBe('a [redacted] b [redacted]');
    expect(redact('nothing here', '')).toBe('nothing here');
  });

  it('builds the request the registry says reasoning-off means for the slot model', () => {
    const resolved = resolveTarget(facts.slot, REGISTRY);
    const request = buildChatRequest(rows[0] as EvalRow, prompt, facts, resolved) as Record<
      string,
      unknown
    >;
    expect(request['thinking'] ?? request['effort']).toBeDefined();
  });
});

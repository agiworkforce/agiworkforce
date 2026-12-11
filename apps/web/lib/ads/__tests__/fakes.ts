import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { vi } from 'vitest';

export const USER_ID = 'user_ads_test';
export const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
export const ANSWER_ID = '22222222-2222-4222-8222-222222222222';
export const QUESTION_ID = '33333333-3333-4333-8333-333333333333';
export const DECISION_ID = '44444444-4444-4444-8444-444444444444';
export const CREATIVE_ID = '55555555-5555-4555-8555-555555555555';
/** The provider key the tests give both the answer and the topic check, so they match. */
export const SERVED_PROVIDER = 'provider-a';

type Handler = (sql: string, params: unknown[]) => unknown[] | Promise<unknown[]>;

export interface FakeDb extends DatabaseAdapter {
  calls: Array<{ sql: string; params: unknown[] }>;
  /** The statements that matched, in order, by the label of the route that served them. */
  served: string[];
}

/**
 * A database double that serves each statement from the first route whose
 * pattern matches its text. A statement no route matches fails the test, so a
 * query nobody expected cannot pass silently.
 */
export function fakeDb(routes: ReadonlyArray<readonly [RegExp, unknown[] | Handler]>): FakeDb {
  const calls: FakeDb['calls'] = [];
  const served: string[] = [];
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [pattern, result] of routes) {
      if (pattern.test(sql)) {
        served.push(pattern.source);
        return (typeof result === 'function' ? await result(sql, params) : result) as never;
      }
    }
    throw new Error(`fakeDb: no route for statement: ${sql.replace(/\s+/g, ' ').slice(0, 140)}`);
  });
  return {
    query,
    execute: vi.fn(async () => ({ rowCount: 0 })),
    transaction: vi.fn(async () => {
      throw new Error('fakeDb: nested transactions are refused, as on the real scoped handle');
    }),
    calls,
    served,
  } as unknown as FakeDb;
}

export function allowedFacts(overrides: Record<string, unknown> = {}) {
  return {
    surface: 'web',
    plan_tier: 'free',
    task_type: 'general',
    zero_data_retention_only: false,
    no_training_only: false,
    served_provider: SERVED_PROVIDER,
    workspace_turn: false,
    temporary_chat: false,
    work_mode: false,
    agent_turn: false,
    cloud_host: false,
    research_mode: false,
    cloud_run: false,
    tool_used: false,
    sources_cited: false,
    google_user_data: false,
    untrusted_context: false,
    attachments_present: false,
    large_file_turn: false,
    project_sources_present: false,
    health_space: false,
    memory_in_context: false,
    memory_cited: false,
    past_chats_cited: false,
    sensitive_context: false,
    ...overrides,
  };
}

export function pathRows(overrides: { answer?: Record<string, unknown>; ageMs?: number } = {}) {
  return [
    {
      id: ANSWER_ID,
      role: 'assistant',
      age_ms: overrides.ageMs ?? 5_000,
      fact_message_id: ANSWER_ID,
      chain_broken: false,
      ...allowedFacts(overrides.answer),
    },
    {
      id: QUESTION_ID,
      role: 'user',
      age_ms: 9_000,
      fact_message_id: null,
      chain_broken: false,
      ...allowedFacts(),
    },
  ];
}

/** The four ads switches as the flag store holds them, serving `on` to everyone. */
export function openAdsDefinitions(patch: Record<string, Record<string, unknown>> = {}) {
  return ['ads.serving', 'ads.surface', 'ads.region', 'ads.provider.house'].map((key) => ({
    key,
    description: 'test',
    killSwitch: false,
    variants: ['on', 'off'],
    defaultVariant: 'on',
    rules: [],
    expiresAt: null,
    version: 1,
    archivedAt: null,
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    ...patch[key],
  }));
}

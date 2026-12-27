import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');
type AdapterModule = typeof import('@/lib/services/provider-adapter-service');
type LeaseModule = typeof import('@/lib/services/background-usage-lease');

const mocks = vi.hoisted(() => ({ admit: vi.fn(), stream: vi.fn(), reserve: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<AdmissionModule>()),
  admitManagedCloudRoute: mocks.admit,
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<AdapterModule>()),
  buildServerProviderAdapter: () => ({ stream: mocks.stream }),
}));
vi.mock('@/lib/services/background-usage-lease', async (importOriginal) => ({
  ...(await importOriginal<LeaseModule>()),
  reserveBackgroundUsage: mocks.reserve,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  generateMemorySummary,
  memorySummaryFingerprint,
  parseMemorySummary,
} from '../memory-summary-service';

describe('parseMemorySummary', () => {
  it('reads the two sections the model writes, dropping bullets and markdown', () => {
    const summary = parseMemorySummary(
      [
        'ABOUT:',
        '- You lead the mobile team at a fintech company.',
        '* You are migrating the app to **React Native**.',
        '',
        'PREFERENCES:',
        '1. You prefer short answers with code first.',
      ].join('\n'),
    );

    expect(summary).toEqual({
      about: [
        'You lead the mobile team at a fintech company.',
        'You are migrating the app to React Native.',
      ],
      preferences: ['You prefer short answers with code first.'],
    });
  });

  it('ignores preamble, repeats and anything past the cap', () => {
    const lines = Array.from({ length: 9 }, (_, index) => `You like item ${index}.`);
    const summary = parseMemorySummary(
      ['Here is the summary.', 'PREFERENCES', ...lines, 'You like item 0.'].join('\n'),
    );

    expect(summary.about).toEqual([]);
    expect(summary.preferences).toHaveLength(6);
    expect(summary.preferences[0]).toBe('You like item 0.');
  });
});

describe('memorySummaryFingerprint', () => {
  const memories = [
    { id: 'b', content: 'x', updatedAt: '2026-10-19T01:00:00Z' },
    { id: 'a', content: 'y', updatedAt: '2026-10-19T02:00:00Z' },
  ];

  it('does not depend on the order the memories were read in', () => {
    expect(memorySummaryFingerprint(memories, null)).toBe(
      memorySummaryFingerprint([...memories].reverse(), null),
    );
  });

  it('changes when a memory changes or the workspace differs', () => {
    const base = memorySummaryFingerprint(memories, null);
    expect(
      memorySummaryFingerprint(
        [{ ...memories[0]!, updatedAt: '2026-10-19T03:00:00Z' }, memories[1]!],
        null,
      ),
    ).not.toBe(base);
    expect(memorySummaryFingerprint(memories, 'org-1')).not.toBe(base);
  });
});

describe('generateMemorySummary after a busy provider', () => {
  const memories = [{ id: 'a', content: 'Works in Austin', updatedAt: '2026-10-19T01:00:00Z' }];
  const input = {
    db: {} as DatabaseAdapter,
    userId: 'user-1',
    organizationId: null,
    planTier: 'premium',
    memories,
    fingerprint: memorySummaryFingerprint(memories, null),
  };

  // As the ledger answers: a key that was released or finished is only ever replayed.
  const closedKeys = new Set<string>();
  const busy = async function* () {
    yield { type: 'error', code: '503', message: 'busy', retryable: true };
  };
  const written = async function* () {
    yield { type: 'text-delta', delta: 'ABOUT:\nYou work in Austin.\nPREFERENCES:\n' };
    yield { type: 'stop', reason: 'end_turn' };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    closedKeys.clear();
    mocks.stream.mockReset();
    mocks.admit.mockResolvedValue({
      status: 'admitted',
      dispatchProvider: 'openai',
      route: {
        routeId: 'openai/utility',
        modelKey: 'utility',
        provider: 'openai',
        providerModelId: 'utility',
      },
    });
    mocks.reserve.mockImplementation(async ({ idempotencyKey }: { idempotencyKey: string }) => {
      if (closedKeys.has(idempotencyKey)) throw new Error('idempotency_replay');
      const close = async () => void closedKeys.add(idempotencyKey);
      return { providerStarted: async () => undefined, completed: close, failed: close };
    });
  });
  afterEach(() => void vi.useRealTimers());

  async function write() {
    const pending = generateMemorySummary(input).catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    return pending;
  }

  it('asks once more by itself when the provider is busy for a moment', async () => {
    mocks.stream.mockImplementationOnce(busy).mockImplementation(written);

    expect(await write()).toMatchObject({ summary: { about: ['You work in Austin.'] } });
    expect(mocks.stream).toHaveBeenCalledTimes(2);
  });

  it('reaches the provider again when the person presses the button after a failure', async () => {
    mocks.stream.mockImplementation(busy);
    expect(await write()).toBeInstanceOf(Error);

    mocks.stream.mockReset();
    mocks.stream.mockImplementation(written);
    expect(await write()).toMatchObject({ summary: { about: ['You work in Austin.'] } });
    expect(mocks.stream).toHaveBeenCalledOnce();
  });
});

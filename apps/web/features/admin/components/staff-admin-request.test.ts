import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));

import { sendWithStepUp } from './staff-admin-request';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) } as Response);
});

describe('sendWithStepUp', () => {
  it('sends the same extra headers on the replay as on the first try, plus the proof', async () => {
    const withStepUp = vi.fn(
      async (
        send: (headers: Record<string, string>) => Promise<Response>,
        _resourceId?: string | null,
      ) => {
        await send({});
        return send({ 'x-step-up-token': 'proof' });
      },
    );

    await sendWithStepUp(
      withStepUp,
      '/api/admin/billing-refunds',
      'POST',
      { action: 'refund' },
      'ch_1',
      'failed',
      { 'Idempotency-Key': 'agi.refund.admin.key-1' },
    );

    const [first, replay] = fetchMock.mock.calls.map(([, init]) => init as RequestInit);
    expect(first?.headers).toMatchObject({ 'Idempotency-Key': 'agi.refund.admin.key-1' });
    expect(replay?.headers).toMatchObject({
      'Idempotency-Key': 'agi.refund.admin.key-1',
      'x-step-up-token': 'proof',
      'x-csrf-token': 'csrf-token',
    });
    expect(withStepUp.mock.calls[0]?.[1]).toBe('ch_1');
  });

  it.each(['PUT', 'PATCH'] as const)('sends a %s with a body', async (method) => {
    const withStepUp = vi.fn(async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({}),
    );

    await sendWithStepUp(withStepUp, '/x', method, { a: 1 }, 'id', 'failed');

    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method, body: '{"a":1}' });
  });

  it('throws the server message when the write is refused', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({
        error: { message: 'This amount is above your limit. It needs the CEO.' },
      }),
    } as Response);
    const withStepUp = vi.fn(async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({}),
    );

    await expect(
      sendWithStepUp(withStepUp, '/x', 'POST', {}, 'id', 'The refund was not issued.'),
    ).rejects.toThrow('above your limit');
  });
});

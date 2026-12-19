import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const TURN_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = 'user-1';
const ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const mocks = vi.hoisted(() => ({
  readPersistedAssistantTurn: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: vi.fn(), execute: vi.fn() },
    userId: USER_ID,
    organizationId: ORGANIZATION_ID,
  })),
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
  getCorsHeaders: vi.fn(() => ({})),
  getSecurityHeaders: vi.fn(() => ({})),
}));
vi.mock('../../../../lib/assistant-turn-persistence', () => ({
  readPersistedAssistantTurn: mocks.readPersistedAssistantTurn,
}));

const { POST } = await import('./route');

function request(body: unknown, turnId = TURN_ID): NextRequest {
  return new NextRequest(
    `https://agiworkforce.com/api/llm/v1/chat/completions/runs/${turnId}/resume/stream`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
}

const context = (turnId = TURN_ID) => ({ params: Promise.resolve({ runId: turnId }) });

async function readBody(response: Response): Promise<string> {
  return await response.text();
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /runs/[runId]/resume/stream', () => {
  it('replays only the characters the cursor has not covered', async () => {
    mocks.readPersistedAssistantTurn.mockResolvedValue({
      content: 'The first half. The second half.',
      model: 'model-under-test',
      truncated: false,
      truncationReason: null,
      finishReason: null,
      streamError: null,
    });

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 9, characters: 16 } }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('X-AGI-Stream-Resume')).toBe('turn-cursor');
    const body = await readBody(response as Response);
    expect(body).toContain('"content":"The second half."');
    expect(body).not.toContain('The first half.');
    expect(body).toContain('"finish_reason":"stop"');
    expect(body).toContain('"sequence":10');
  });

  it('sends nothing but a finish frame when the client already has the whole turn', async () => {
    mocks.readPersistedAssistantTurn.mockResolvedValue({
      content: 'all of it',
      model: 'model-under-test',
      truncated: true,
      truncationReason: 'stream_cancelled',
      finishReason: null,
      streamError: null,
    });

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 3, characters: 99 } }),
      context(),
    );

    const body = await readBody(response as Response);
    expect(body).not.toContain('"content"');
    // The reader went away with no Stop stored: a dropped connection, never a Stop.
    expect(body).toContain('"finish_reason":"error"');
    expect(body).not.toContain('"finish_reason":"stopped"');
    expect(body).not.toContain('x_stream_error');
    expect(response.headers.get('X-AGI-Stream-Truncation')).toBe('stream_cancelled');
    expect(response.headers.get('X-AGI-Stream-Resume-Characters')).toBe('0');
  });

  function finishFrame(body: string): Record<string, unknown> {
    const frame = body
      .split('\n\n')
      .map((block) => block.replace(/^data: /, ''))
      .filter((data) => data && data !== '[DONE]')
      .map((data) => JSON.parse(data) as { choices: Array<Record<string, unknown>> })
      .at(-1);
    return frame?.choices[0] ?? {};
  }

  it('sends the failure a partial answer was stored with on the finish frame', async () => {
    const streamError = {
      message: 'The provider is overloaded right now. Try again in a moment.',
      code: 'provider_overloaded',
      retryable: true,
    };
    mocks.readPersistedAssistantTurn.mockResolvedValue({
      content: 'The first half. The second half.',
      model: 'model-under-test',
      truncated: true,
      truncationReason: 'stream_failed',
      finishReason: null,
      streamError,
    });

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 4, characters: 16 } }),
      context(),
    );

    const body = await readBody(response as Response);
    expect(body).toContain('"content":"The second half."');
    expect(finishFrame(body)).toMatchObject({
      delta: { x_stream_error: streamError },
      finish_reason: 'error',
    });
    expect(response.headers.get('X-AGI-Stream-Truncation')).toBe('stream_failed');
  });

  it('keeps a turn stopped from another tab a Stop, even with a failure key left on the row', async () => {
    mocks.readPersistedAssistantTurn.mockResolvedValue({
      content: 'half an answer',
      model: 'model-under-test',
      truncated: true,
      truncationReason: 'stream_cancelled',
      finishReason: 'stopped',
      streamError: { message: 'An earlier attempt failed.', code: 'provider_error' },
    });

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 2, characters: 14 } }),
      context(),
    );

    const body = await readBody(response as Response);
    expect(finishFrame(body)).toMatchObject({ delta: {}, finish_reason: 'stopped' });
    expect(body).not.toContain('x_stream_error');
  });

  it('ends a failed turn as failed even when a stop arrived after the error', async () => {
    mocks.readPersistedAssistantTurn.mockResolvedValue({
      content: 'half an answer',
      model: 'model-under-test',
      truncated: true,
      truncationReason: 'stream_failed',
      finishReason: 'stop',
      streamError: { message: 'The provider went away.', code: 'provider_error' },
    });

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 2, characters: 14 } }),
      context(),
    );

    expect(finishFrame(await readBody(response as Response))).toMatchObject({
      delta: { x_stream_error: { code: 'provider_error' } },
      finish_reason: 'error',
    });
  });

  it('sends the finish a complete turn was stored with', async () => {
    mocks.readPersistedAssistantTurn.mockResolvedValue({
      content: 'a long answer that ran out of room',
      model: 'model-under-test',
      truncated: false,
      truncationReason: null,
      finishReason: 'max_tokens',
      streamError: null,
    });

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 2, characters: 99 } }),
      context(),
    );

    expect(finishFrame(await readBody(response as Response))).toMatchObject({
      finish_reason: 'max_tokens',
    });
  });

  it('answers 404 for a turn this reader cannot see', async () => {
    mocks.readPersistedAssistantTurn.mockResolvedValue(null);

    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: 0, characters: 0 } }),
      context(),
    );

    expect(response.status).toBe(404);
  });

  it('refuses a turn id that is not a uuid without reading anything', async () => {
    const response = await POST(request({}, 'not-a-uuid'), context('not-a-uuid'));
    expect(response.status).toBe(404);
    expect(mocks.readPersistedAssistantTurn).not.toHaveBeenCalled();
  });

  it('refuses a cursor that names a negative position', async () => {
    const response = await POST(
      request({ conversation_id: CONVERSATION_ID, cursor: { sequence: -1, characters: 0 } }),
      context(),
    );
    expect(response.status).toBe(400);
    expect(mocks.readPersistedAssistantTurn).not.toHaveBeenCalled();
  });
});

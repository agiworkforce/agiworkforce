import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  csrf: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  rateLimit: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  query: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
  scopedDb: vi.fn(),
  runMemoryCommand: vi.fn(),
  turnNote: vi.fn((..._args: unknown[]): string | null => null),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: (...a: unknown[]) => mocks.csrf(...a) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: (...a: unknown[]) => mocks.rateLimit(...a) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...a: unknown[]) => mocks.scopedDb(...a),
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/memory-commands', () => ({
  runMemoryCommand: (...a: unknown[]) => mocks.runMemoryCommand(...a),
  memoryCommandSource: () => 'web',
  memoryCommandTurnNote: (...a: unknown[]) => mocks.turnNote(...a),
}));

const { POST } = await import('./route');

function postRequest(body: unknown) {
  return new NextRequest('https://agiworkforce.com/api/memory/commands', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/memory/commands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.csrf.mockResolvedValue(null);
    mocks.rateLimit.mockResolvedValue(null);
    mocks.scopedDb.mockResolvedValue({
      db: { query: (...a: unknown[]) => mocks.query(...a) },
      userId: 'user-1',
      organizationId: null,
    });
  });

  it('returns a null command when the turn asked for nothing', async () => {
    mocks.runMemoryCommand.mockResolvedValue(null);
    const response = await POST(postRequest({ message: 'I live in Berlin' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ command: null });
  });

  it('returns the confirmation a stored remember produced', async () => {
    mocks.runMemoryCommand.mockResolvedValue({
      kind: 'remember',
      command: { kind: 'remember', subject: 'I use TypeScript', utterance: '' },
      outcome: {
        status: 'stored',
        fact: 'I use TypeScript',
        category: 'fact',
        message: 'Saved to memory: I use TypeScript',
      },
    });

    const body = await (
      await POST(postRequest({ message: 'Remember that I use TypeScript' }))
    ).json();

    expect(body.status).toBe('stored');
    expect(body.message).toBe('Saved to memory: I use TypeScript');
    expect(body.requiresConfirmation).toBeUndefined();
    expect(body.turnNote).toBeUndefined();
  });

  it("returns the server's own turn note for a client that sends it as turn input", async () => {
    mocks.runMemoryCommand.mockResolvedValue({
      kind: 'remember',
      command: { kind: 'remember', subject: 'I use TypeScript', utterance: '' },
      outcome: { status: 'stored', fact: 'I use TypeScript', category: 'fact', message: 'Saved' },
    });
    mocks.turnNote.mockReturnValueOnce('The user asked you to remember "I use TypeScript".');

    const body = await (
      await POST(postRequest({ message: 'Remember that I use TypeScript' }))
    ).json();

    expect(mocks.turnNote).toHaveBeenCalledWith('Remember that I use TypeScript', {
      kind: 'remember',
      status: 'stored',
    });
    expect(body.turnNote).toBe('The user asked you to remember "I use TypeScript".');
  });

  it('asks for confirmation before deleting anything', async () => {
    mocks.runMemoryCommand.mockResolvedValue({
      kind: 'forget',
      command: { kind: 'forget', subject: 'Berlin', utterance: '' },
      outcome: {
        status: 'confirmation_required',
        removed: [{ id: 'm1', content: 'User lives in Berlin' }],
        message: 'Forgetting this cannot be undone.',
      },
    });

    const body = await (await POST(postRequest({ message: 'Forget about Berlin' }))).json();

    expect(body.requiresConfirmation).toBe(true);
    expect(body.memories).toEqual([{ id: 'm1', content: 'User lives in Berlin' }]);
  });

  it('confirms a real deletion and names what went', async () => {
    mocks.runMemoryCommand.mockResolvedValue({
      kind: 'forget',
      command: { kind: 'forget', subject: 'Berlin', utterance: '' },
      outcome: {
        status: 'forgotten',
        removed: [{ id: 'm1', content: 'User lives in Berlin' }],
        message: 'Forgotten, and it will not come back: "User lives in Berlin"',
      },
    });

    const body = await (
      await POST(postRequest({ message: 'Forget about Berlin', confirmed: true }))
    ).json();

    expect(body.status).toBe('forgotten');
    expect(body.requiresConfirmation).toBe(false);
    expect(body.memories).toEqual([{ id: 'm1', content: 'User lives in Berlin' }]);
    expect(mocks.runMemoryCommand).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'user-1' }),
      expect.objectContaining({ confirmed: true }),
    );
  });

  it('keeps what a Health chat remembers inside Health, whatever project the client names', async () => {
    const healthSpaceId = '0190a000-0000-7000-8000-0000000000e1';
    mocks.query.mockImplementation(async (...args: unknown[]) =>
      String(args[0]).includes('space_kind') ? [{ health_space_id: healthSpaceId }] : [],
    );
    mocks.runMemoryCommand.mockResolvedValue(null);

    await POST(
      postRequest({
        message: 'Remember that I walk every morning',
        conversationId: '0190a000-0000-7000-8000-0000000000c1',
        projectId: '0190a000-0000-7000-8000-0000000000e2',
      }),
    );

    expect(mocks.runMemoryCommand).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ projectId: healthSpaceId }),
      expect.anything(),
    );
  });

  describe('which project a command applies to', () => {
    const conversationId = '0190a000-0000-7000-8000-0000000000c1';
    const chatProjectId = '0190a000-0000-7000-8000-0000000000a1';
    const clientProjectId = '0190a000-0000-7000-8000-0000000000a2';

    async function projectPassedToCommand(body: Record<string, unknown>) {
      mocks.runMemoryCommand.mockResolvedValue(null);
      await POST(postRequest({ message: 'Remember that I walk every morning', ...body }));
      return (mocks.runMemoryCommand.mock.calls[0]![1] as { projectId: string | null }).projectId;
    }

    it("uses the conversation's project, whatever project the client names", async () => {
      mocks.query.mockImplementation(async (...args: unknown[]) =>
        String(args[0]).includes('from web_conversations')
          ? [{ is_temporary: false, project_id: chatProjectId }]
          : [],
      );

      expect(await projectPassedToCommand({ conversationId, projectId: clientProjectId })).toBe(
        chatProjectId,
      );
    });

    it('keeps account scope for a conversation without a project, whatever the client names', async () => {
      mocks.query.mockImplementation(async (...args: unknown[]) =>
        String(args[0]).includes('from web_conversations')
          ? [{ is_temporary: false, project_id: null }]
          : [{ uses_global_memory: true }],
      );

      expect(
        await projectPassedToCommand({ conversationId, projectId: clientProjectId }),
      ).toBeNull();
    });

    it('takes the clients project without a conversation row only when the person owns it', async () => {
      const ownsProject =
        (conversationRow: unknown[]) =>
        async (...args: unknown[]) =>
          String(args[0]).includes('from web_conversations')
            ? conversationRow
            : String(args[0]).includes('from user_projects')
              ? [{ uses_global_memory: true }]
              : [];
      mocks.query.mockImplementation(ownsProject([]));
      expect(await projectPassedToCommand({ projectId: clientProjectId })).toBe(clientProjectId);

      vi.clearAllMocks();
      mocks.query.mockImplementation(ownsProject([]));
      expect(await projectPassedToCommand({ conversationId, projectId: clientProjectId })).toBe(
        clientProjectId,
      );

      vi.clearAllMocks();
      mocks.query.mockImplementation(async () => []);
      expect(await projectPassedToCommand({ projectId: clientProjectId })).toBeNull();
    });
  });

  it('refuses a cross-site command before reading anything', async () => {
    mocks.csrf.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));
    const response = await POST(postRequest({ message: 'Forget about Berlin', confirmed: true }));
    expect(response.status).toBe(403);
    expect(mocks.scopedDb).not.toHaveBeenCalled();
    expect(mocks.runMemoryCommand).not.toHaveBeenCalled();
  });

  it('honours the rate limit before authenticating', async () => {
    mocks.rateLimit.mockResolvedValue(NextResponse.json({ error: 'slow' }, { status: 429 }));
    const response = await POST(postRequest({ message: 'Remember that I use pnpm' }));
    expect(response.status).toBe(429);
    expect(mocks.runMemoryCommand).not.toHaveBeenCalled();
  });

  it('refuses a signed-out command as signed out without reading its body', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.scopedDb.mockRejectedValue(createError.unauthorized('Please sign in'));
    const request = new NextRequest('https://agiworkforce.com/api/memory/commands', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"not json',
    });

    const response = await POST(request);

    expect(response.status).toBe(401);
    expect(request.bodyUsed).toBe(false);
    expect(mocks.runMemoryCommand).not.toHaveBeenCalled();
  });

  it('rejects a body that is not a memory command', async () => {
    expect((await POST(postRequest({ message: '' }))).status).toBe(400);
    expect(mocks.runMemoryCommand).not.toHaveBeenCalled();
  });
});

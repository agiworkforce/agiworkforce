import { describe, expect, it, vi } from 'vitest';
import {
  AccountMemoryHttpError,
  AccountMemoryUnauthorizedError,
  createAccountMemoryClient,
  type MemoryFetch,
} from '../memory/accountMemoryClient';

const WORKSPACES = { workspaces: [], activeWorkspaceId: null, activeOrganizationId: null };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function bearerOf(call: unknown[]): string {
  return String(((call[1] as RequestInit).headers as Record<string, string>)['Authorization']);
}

describe('account memory client on a refused request', () => {
  it('asks again with the renewed credential before it calls the session lost', async () => {
    const fetchImpl = vi
      .fn<MemoryFetch>()
      .mockResolvedValueOnce(json(401, { error: { message: 'Authentication required' } }))
      .mockResolvedValueOnce(json(200, WORKSPACES));
    const confirmRejectedToken = vi.fn();
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'old-token',
      reviewRejectedToken: async () => ({ kind: 'retry', token: 'new-token' }),
      confirmRejectedToken,
      fetchImpl,
    });

    await expect(client.readScope()).resolves.toEqual({
      organizationId: null,
      workspaceName: null,
    });

    expect(fetchImpl.mock.calls.map(bearerOf)).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(confirmRejectedToken).not.toHaveBeenCalled();
  });

  it('reports the session lost only when the renewed credential is refused too', async () => {
    const fetchImpl = vi.fn<MemoryFetch>().mockImplementation(async () => json(401, {}));
    const confirmRejectedToken = vi.fn();
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'old-token',
      reviewRejectedToken: async () => ({ kind: 'retry', token: 'new-token' }),
      confirmRejectedToken,
      fetchImpl,
    });

    await expect(client.readScope()).rejects.toBeInstanceOf(AccountMemoryUnauthorizedError);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(confirmRejectedToken).toHaveBeenCalledWith('new-token');
  });

  it('does not call the session lost when the 401 cannot be confirmed', async () => {
    const fetchImpl = vi.fn<MemoryFetch>().mockImplementation(async () => json(401, {}));
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'old-token',
      reviewRejectedToken: async () => ({ kind: 'unconfirmed' }),
      fetchImpl,
    });

    const failure = await client.readScope().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AccountMemoryHttpError);
    expect(failure).not.toBeInstanceOf(AccountMemoryUnauthorizedError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('shows why the account is refused and offers sign-in, never a connection failure', async () => {
    const fetchImpl = vi.fn<MemoryFetch>().mockImplementation(async () => json(401, {}));
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'old-token',
      reviewRejectedToken: async () => ({
        kind: 'account-refused',
        message: 'This account is suspended.',
      }),
      fetchImpl,
    });

    const failure = await client.readScope().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AccountMemoryUnauthorizedError);
    expect(failure).toMatchObject({ message: 'This account is suspended.' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('keeps a plain 401 as a lost session when nothing can renew the credential', async () => {
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'old-token',
      fetchImpl: async () => json(401, {}),
    });

    await expect(client.readScope()).rejects.toBeInstanceOf(AccountMemoryUnauthorizedError);
  });

  it.each([
    [
      503,
      { error: { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable' } },
      'Service temporarily unavailable',
    ],
    [
      403,
      { error: { code: 'FORBIDDEN', message: 'This workspace is locked down.' } },
      'This workspace is locked down.',
    ],
  ])('shows a %s in the server wording and never as a lost session', async (status, body, text) => {
    const reviewRejectedToken = vi.fn();
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'old-token',
      reviewRejectedToken,
      fetchImpl: async () => json(status, body),
    });

    const failure = await client.readScope().catch((error: unknown) => error);

    expect(failure).toMatchObject({ status, message: text });
    expect(failure).not.toBeInstanceOf(AccountMemoryUnauthorizedError);
    expect(reviewRejectedToken).not.toHaveBeenCalled();
  });
});

describe('account memory command path', () => {
  it('posts a typed command and returns the parsed outcome with its turn note', async () => {
    const fetchImpl = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            command: { kind: 'remember', subject: 'I prefer tabs' },
            status: 'stored',
            message: 'Saved',
            turnNote: 'already handled',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example/',
      getAuthToken: async () => 'token',
      fetchImpl,
    });

    const outcome = await client.command({ message: 'Remember that I prefer tabs.' });

    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://agiworkforce.example/api/memory/commands');
    expect(fetchImpl.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(outcome).toMatchObject({ status: 'stored', turnNote: 'already handled' });
  });

  it('refuses an unreadable answer instead of guessing', async () => {
    const client = createAccountMemoryClient({
      baseUrl: 'https://agiworkforce.example',
      getAuthToken: async () => 'token',
      fetchImpl: async () => new Response(JSON.stringify({ nope: true }), { status: 200 }),
    });

    await expect(client.command({ message: 'Remember that x' })).rejects.toThrow('unreadable');
  });
});

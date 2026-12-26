import { describe, it, expect, vi, beforeEach } from 'vitest';

type NextServerModule = typeof import('next/server');
type EscalationEmailModule = typeof import('@/lib/support/handoff/escalation-email');

const { mockAuth, mockOptionalUser, mockNeonQuery, mockNotify, mockMailLimit, afterResponse } =
  vi.hoisted(() => ({
    mockNotify: vi.fn(async (..._args: unknown[]) => true),
    mockMailLimit: vi.fn(
      async (..._args: unknown[]): Promise<{ success: boolean; countedBySharedStore?: true }> => ({
        success: true,
        countedBySharedStore: true,
      }),
    ),
    afterResponse: [] as Array<() => unknown>,
    mockAuth: vi.fn(),
    mockOptionalUser: vi.fn(async (): Promise<{ userId: string } | null> => null),
    mockNeonQuery: vi.fn(),
  }));

const { mockNeonExecute, mockPutObject, mockStorageConfigured } = vi.hoisted(() => ({
  mockNeonExecute: vi.fn(async (..._args: unknown[]) => undefined),
  mockPutObject: vi.fn(async (..._args: unknown[]) => undefined),
  mockStorageConfigured: vi.fn(() => true),
}));

vi.mock('@/lib/server/object-storage', () => ({
  isPrivateObjectStorageConfigured: () => mockStorageConfigured(),
  putPrivateObject: (...args: unknown[]) => mockPutObject(...args),
  deletePrivateObject: vi.fn(async () => undefined),
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => unknown) => {
    afterResponse.push(task);
  },
}));

async function runAfterResponse(): Promise<void> {
  for (const task of afterResponse.splice(0)) await task();
}

vi.mock('@/lib/api-auth', () => ({
  getSuspendedAccountUser: vi.fn(async () => null),
  getOptionalAuthUser: mockOptionalUser,
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
  getClerkAuthorizedParties: vi.fn(() => []),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn().mockResolvedValue(null),
  checkRateLimit: mockMailLimit,
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: mockAuth,
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
    execute: (...args: unknown[]) => mockNeonExecute(...args),
    transaction: async (run: (tx: { execute: typeof mockNeonExecute }) => Promise<unknown>) =>
      run({ execute: mockNeonExecute }),
  })),
}));

vi.mock('@/lib/support/handoff/escalation-email', async (importOriginal) => ({
  ...(await importOriginal<EscalationEmailModule>()),
  notifyTeamOfBugReport: mockNotify,
}));

import { POST } from '../route';

function makeRequest(body: unknown) {
  return new Request('http://localhost:3000/api/mobile/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  afterResponse.splice(0);
  mockOptionalUser.mockResolvedValue(null);
  mockNeonQuery.mockResolvedValue([]);
});

describe('POST /api/mobile/feedback', () => {
  it('inserts feedback attributed to the signed-in user', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ type: 'bug', message: 'The app crashed on launch' }));

    expect(res.status).toBe(200);
    expect(mockNeonQuery).toHaveBeenCalledWith(
      expect.stringContaining('insert into public.feedback'),
      ['user-1', 'bug', 'The app crashed on launch', expect.stringContaining('"type":"bug"')],
    );
  });

  it.each([
    ['an API key', `sk-proj-${'a1'.repeat(20)}`],
    ['an AWS key', 'AKIAABCDEFGHIJ123456'],
    ['a GitHub token', `ghp_${'a1B2'.repeat(9)}`],
    ['a database address with a password', 'postgres://user:hunter2secret@db.example.com:5432'],
  ])('stores and mails a report without %s it holds', async (_what, secret) => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    await POST(makeRequest({ type: 'bug', message: `my key ${secret} fails` }));
    await runAfterResponse();

    const params = mockNeonQuery.mock.calls.flatMap(([, values]) => values as unknown[]);
    expect(params).toContainEqual(expect.stringMatching(/^my key .+ fails$/));
    expect(JSON.stringify(params)).not.toContain(secret);
    expect(JSON.stringify(mockNotify.mock.calls)).not.toContain(secret);
  });

  it('accepts anonymous feedback with a null user_id when not signed in', async () => {
    mockOptionalUser.mockResolvedValue(null);

    const res = await POST(makeRequest({ type: 'general', message: 'Love the app!' }));

    expect(res.status).toBe(200);
    expect(mockNeonQuery).toHaveBeenCalledWith(expect.any(String), [
      null,
      'general',
      'Love the app!',
      expect.any(String),
    ]);
  });

  it('400s on an invalid feedback type', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ type: 'not-a-real-type', message: 'hello' }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('400s on an empty message', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ type: 'bug', message: '   ' }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('400s on a message over 2000 characters', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ type: 'bug', message: 'x'.repeat(2001) }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  describe('the build and device the feedback came from', () => {
    const CLIENT = {
      appVersion: '0.0.1',
      appBuild: '42',
      platform: 'ios',
      osVersion: '26.1',
      deviceClass: 'phone',
      appMode: 'cloud',
    };

    function storedMetadata(): Record<string, unknown> {
      const params = mockNeonQuery.mock.calls[0]?.[1] as unknown[];
      return JSON.parse(String(params[3])) as Record<string, unknown>;
    }

    it('keeps app version and build, platform and OS version, device class and app mode', async () => {
      mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

      const res = await POST(makeRequest({ type: 'bug', message: 'It froze', client: CLIENT }));

      expect(res.status).toBe(200);
      expect(storedMetadata()).toEqual({ type: 'bug', source: 'mobile', client: CLIENT });
    });

    it('drops a client description carrying anything beyond those fields and keeps the feedback', async () => {
      const res = await POST(
        makeRequest({
          type: 'bug',
          message: 'It froze',
          client: { ...CLIENT, deviceName: "Sam's iPhone" },
        }),
      );

      expect(res.status).toBe(200);
      expect(storedMetadata()).toEqual({ type: 'bug', source: 'mobile' });
    });
  });

  describe('telling the support team', () => {
    it('emails the team about a signed-in bug report once it is stored', async () => {
      mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

      await POST(
        makeRequest({
          type: 'bug',
          message: 'It froze',
          client: {
            appVersion: '0.0.1',
            appBuild: '42',
            platform: 'ios',
            osVersion: '26.1',
            deviceClass: 'phone',
            appMode: 'cloud',
          },
        }),
      );
      await runAfterResponse();

      expect(mockNeonQuery).toHaveBeenCalledTimes(1);
      expect(mockMailLimit).toHaveBeenCalledWith(
        expect.anything(),
        'bug-report-email',
        'user:user-1',
      );
      expect(mockMailLimit).toHaveBeenCalledWith(
        expect.anything(),
        'bug-report-email-global',
        'bug-report-email:all-reporters',
      );
      expect(mockNotify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          source: 'mobile',
          message: 'It froze',
          appVersion: '0.0.1',
        }),
      );
    });

    it('emails nobody about a signed-out report, other feedback or a refusal appeal', async () => {
      await POST(makeRequest({ type: 'bug', message: 'It froze' }));

      mockOptionalUser.mockResolvedValue({ userId: 'user-1' });
      await POST(makeRequest({ type: 'feature', message: 'Add folders' }));
      await POST(
        makeRequest({
          type: 'bug',
          message: 'Wrong refusal',
          context: { kind: 'safety_refusal', messageId: 'message-1' },
        }),
      );
      await runAfterResponse();

      expect(mockNeonQuery).toHaveBeenCalledTimes(3);
      expect(mockNotify).not.toHaveBeenCalled();
    });

    it('answers once the report is stored, without waiting for the email', async () => {
      mockOptionalUser.mockResolvedValue({ userId: 'user-1' });
      mockNotify.mockImplementationOnce(() => new Promise<boolean>(() => undefined));

      const res = await POST(makeRequest({ type: 'bug', message: 'It froze' }));

      expect(res.status).toBe(200);
      expect(mockNeonQuery).toHaveBeenCalledTimes(1);
      expect(afterResponse).toHaveLength(1);
    });

    it('keeps the report and skips the email when the mail ceiling refuses it', async () => {
      mockOptionalUser.mockResolvedValue({ userId: 'user-1' });
      mockMailLimit.mockResolvedValueOnce({ success: false });

      const res = await POST(makeRequest({ type: 'bug', message: 'It froze' }));
      await runAfterResponse();

      expect(res.status).toBe(200);
      expect(mockNeonQuery).toHaveBeenCalledTimes(1);
      expect(mockNotify).not.toHaveBeenCalled();
    });

    it.each([
      ['refuses it', async () => ({ success: false })],
      ['passes it without the shared store counting it', async () => ({ success: true })],
      [
        'throws',
        async () => {
          throw new Error('limiter down');
        },
      ],
    ])(
      'keeps the report and skips the email when the ceiling shared by every reporter %s',
      async (_case, sharedBucket) => {
        mockOptionalUser.mockResolvedValue({ userId: 'user-1' });
        mockMailLimit
          .mockResolvedValueOnce({ success: true, countedBySharedStore: true })
          .mockImplementationOnce(sharedBucket);

        const res = await POST(makeRequest({ type: 'bug', message: 'It froze' }));
        await runAfterResponse();

        expect(res.status).toBe(200);
        expect(mockNeonQuery).toHaveBeenCalledTimes(1);
        expect(mockMailLimit).toHaveBeenCalledTimes(2);
        expect(mockNotify).not.toHaveBeenCalled();
      },
    );

    it('emails nobody when the report could not be stored', async () => {
      mockOptionalUser.mockResolvedValue({ userId: 'user-1' });
      mockNeonQuery.mockRejectedValueOnce(new Error('database down'));

      const res = await POST(makeRequest({ type: 'bug', message: 'It froze' }));
      await runAfterResponse();

      expect(res.status).toBe(500);
      expect(mockNotify).not.toHaveBeenCalled();
    });
  });
});

describe('POST /api/mobile/feedback with a screenshot, device model and conversation', () => {
  const CONVERSATION_ID = '01a26f76-53ca-7000-91e4-dc96a868fb07';
  const PNG = `data:image/png;base64,${Buffer.from('fixture-png').toString('base64')}`;
  const CLIENT = {
    appVersion: '0.0.1',
    appBuild: '2',
    platform: 'ios',
    osVersion: '27.2',
    deviceClass: 'phone',
    appMode: 'cloud',
  };

  function insertedMetadata(): Record<string, unknown> {
    const insert = [...mockNeonQuery.mock.calls, ...mockNeonExecute.mock.calls].find(([sql]) =>
      String(sql).includes('insert into public.feedback ('),
    );
    const params = insert?.[1] as unknown[];
    return JSON.parse(String(params[3])) as Record<string, unknown>;
  }

  it('keeps the device model the app reports', async () => {
    const res = await POST(
      makeRequest({
        type: 'general',
        message: 'Fine',
        client: { ...CLIENT, deviceModel: 'iPhone Air' },
      }),
    );

    expect(res.status).toBe(200);
    expect(insertedMetadata()['client']).toEqual({ ...CLIENT, deviceModel: 'iPhone Air' });
  });

  it('stores a reference to a conversation the person owns and chose to include, never its content', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });
    mockNeonQuery.mockImplementation(async (sql: string) =>
      String(sql).includes('from web_conversations') ? [{ '?column?': 1 }] : [],
    );

    const res = await POST(
      makeRequest({
        type: 'general',
        message: 'The answer looked wrong',
        conversation: { id: CONVERSATION_ID, include: true },
      }),
    );

    expect(res.status).toBe(200);
    expect(mockNeonQuery).toHaveBeenCalledWith(expect.stringContaining('from web_conversations'), [
      CONVERSATION_ID,
      'user-1',
    ]);
    expect(insertedMetadata()).toEqual({
      type: 'general',
      source: 'mobile',
      conversation_id: CONVERSATION_ID,
    });
  });

  it("drops the conversation reference when the conversation is not the sender's", async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(
      makeRequest({
        type: 'general',
        message: 'Hm',
        conversation: { id: CONVERSATION_ID, include: true },
      }),
    );

    expect(res.status).toBe(200);
    expect(insertedMetadata()).not.toHaveProperty('conversation_id');
  });

  it('refuses a conversation that was not explicitly included', async () => {
    const res = await POST(
      makeRequest({
        type: 'general',
        message: 'Hm',
        conversation: { id: CONVERSATION_ID, include: false },
      }),
    );

    expect(res.status).toBe(400);
  });

  it('stores an attached screenshot privately and records only its key', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(
      makeRequest({ type: 'general', message: 'See picture', screenshot: { data_url: PNG } }),
    );

    expect(res.status).toBe(200);
    expect(mockPutObject).toHaveBeenCalledWith(
      expect.objectContaining({
        contentType: 'image/png',
        key: expect.stringMatching(/^feedback\/user-1\//),
      }),
    );
    expect(insertedMetadata()['screenshot_key']).toMatch(/^feedback\/user-1\/.+\.png$/);
    expect(JSON.stringify(insertedMetadata())).not.toContain('base64');
  });

  it('refuses a screenshot that is not a PNG, JPEG or WebP image', async () => {
    const res = await POST(
      makeRequest({
        type: 'general',
        message: 'See',
        screenshot: { data_url: 'data:text/plain;base64,aGk=' },
      }),
    );

    expect(res.status).toBe(400);
    expect(mockPutObject).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

type ObjectStorageModule = typeof import('@/lib/server/object-storage');
type HostingModule = typeof import('@/lib/server/hosting');
type NextServerModule = typeof import('next/server');
type EscalationEmailModule = typeof import('@/lib/support/handoff/escalation-email');

interface FakeDb {
  query: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  transaction: ReturnType<typeof vi.fn>;
}

const feedbackRouteMocks = vi.hoisted(() => {
  const query = vi.fn();
  const execute = vi.fn();
  const ownerDb: FakeDb = {
    query,
    execute,
    transaction: vi.fn(async (run: (tx: FakeDb) => unknown) => run(ownerDb)),
  };
  const scopedDb: FakeDb = {
    query,
    execute,
    transaction: vi.fn(async (run: (tx: FakeDb) => unknown) => run(scopedDb)),
  };
  return {
    auth: vi.fn(),
    optionalUser: vi.fn(),
    query,
    execute,
    ownerDb,
    scopedDb,
    claimScope: vi.fn((..._args: unknown[]) => scopedDb),
    storageConfigured: vi.fn(() => true),
    putPrivateObject: vi.fn(async ({ key }: { key: string }) => ({ key })),
    deletePrivateObject: vi.fn(async (_key: string) => undefined),
    notifyTeamOfBugReport: vi.fn(async (..._args: unknown[]) => true),
    checkRateLimit: vi.fn(
      async (..._args: unknown[]): Promise<{ success: boolean; countedBySharedStore?: true }> => ({
        success: true,
        countedBySharedStore: true,
      }),
    ),
    afterResponse: [] as Array<() => unknown>,
  };
});

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => unknown) => {
    feedbackRouteMocks.afterResponse.push(task);
  },
}));

async function runAfterResponse(): Promise<void> {
  for (const task of feedbackRouteMocks.afterResponse.splice(0)) await task();
}

vi.mock('@/lib/support/handoff/escalation-email', async (importOriginal) => ({
  ...(await importOriginal<EscalationEmailModule>()),
  notifyTeamOfBugReport: feedbackRouteMocks.notifyTeamOfBugReport,
}));

vi.mock('@/lib/server/hosting', async (importOriginal) => ({
  ...(await importOriginal<HostingModule>()),
  releaseSha: () => 'server-release-sha',
  deployEnvironment: () => 'production',
}));

vi.mock('@/lib/api-auth', () => ({
  getSuspendedAccountUser: vi.fn(async () => null),
  getOptionalAuthUser: feedbackRouteMocks.optionalUser,
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
  getClerkAuthorizedParties: vi.fn(() => []),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn().mockResolvedValue(null),
  checkRateLimit: feedbackRouteMocks.checkRateLimit,
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: feedbackRouteMocks.auth,
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => feedbackRouteMocks.ownerDb),
}));

vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: feedbackRouteMocks.claimScope,
}));

vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<ObjectStorageModule>()),
  isPrivateObjectStorageConfigured: feedbackRouteMocks.storageConfigured,
  putPrivateObject: feedbackRouteMocks.putPrivateObject,
  deletePrivateObject: feedbackRouteMocks.deletePrivateObject,
}));

const { queueReportAnalysis } = vi.hoisted(() => ({
  queueReportAnalysis: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('@/lib/improvement/intake', () => ({ queueReportAnalysis }));

import { DELETE, POST } from './route';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import {
  CHROME_RESPONSE_RATING_MESSAGE,
  feedbackReportBody,
  MOBILE_RESPONSE_RATING_MESSAGE,
  responseRatingFeedbackBody,
  RESPONSE_RATING_COMMENT_MAX_CHARS,
  RESPONSE_RATING_MESSAGE_MAX_CHARS,
  WEB_RESPONSE_RATING_MESSAGE,
} from '@agiworkforce/cloud-contracts';

const STORED_ID = '00000000-0000-4000-8000-000000000001';

/** Answers an insert with the row it made, as the database does. */
async function answerInsert(sql: string): Promise<unknown[]> {
  return /^\s*insert into public\.feedback\s/.test(sql) ? [{ id: STORED_ID }] : [];
}

/** Every statement that reached the database, whichever way it was sent, in order. */
function statements(): Array<[string, unknown[]]> {
  return [feedbackRouteMocks.query, feedbackRouteMocks.execute]
    .flatMap((mock) =>
      mock.mock.calls.map((call, index) => ({
        call: call as [string, unknown[]],
        order: mock.mock.invocationCallOrder[index] as number,
      })),
    )
    .sort((a, b) => a.order - b.order)
    .map(({ call }) => call);
}

function insertedParams(): unknown[] {
  const insert = statements().find(([sql]) => /^\s*insert into public\.feedback\s/.test(sql));
  if (!insert) throw new Error('No report was stored');
  return insert[1];
}

function request(body: unknown) {
  return new Request('http://localhost:3000/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

interface StoredFeedback {
  user_id: string | null;
  subject: string;
  message: string;
  metadata: Record<string, unknown>;
}

function storedRating(
  userId: string,
  messageId: string,
  rating: 'up' | 'down',
  extra: Record<string, unknown> = {},
): StoredFeedback {
  return {
    user_id: userId,
    subject: `Response rated ${rating}`,
    message: 'An answer in web chat. The answer text is not attached.',
    metadata: { feedback_context: 'response_rating', message_id: messageId, rating, ...extra },
  };
}

function feedbackTable(rows: StoredFeedback[] = []): StoredFeedback[] {
  const run = async (sql: string, params: unknown[] = []): Promise<number> => {
    if (sql.includes('pg_advisory_xact_lock')) return 1;
    if (/^\s*delete from public\.feedback\b/.test(sql)) {
      expect(sql).toMatch(/\buser_id = \$1\b/);
      expect(sql).toContain("metadata->>'feedback_context' = 'response_rating'");
      expect(sql).toMatch(/metadata->>'message_id' = \$2\b/);
      const kept = rows.filter(
        (row) =>
          row.user_id !== params[0] ||
          row.metadata['feedback_context'] !== 'response_rating' ||
          row.metadata['message_id'] !== params[1],
      );
      const removed = rows.length - kept.length;
      rows.splice(0, rows.length, ...kept);
      return removed;
    }
    if (/^\s*insert into public\.feedback\s/.test(sql)) {
      rows.push({
        user_id: params[0] as string | null,
        subject: String(params[1]),
        message: String(params[2]),
        metadata: JSON.parse(String(params[3])) as Record<string, unknown>,
      });
      return 1;
    }
    throw new Error(`unexpected statement: ${sql}`);
  };
  feedbackRouteMocks.execute.mockImplementation(run);
  feedbackRouteMocks.query.mockImplementation(async (sql: string, params?: unknown[]) => {
    await run(sql, params);
    return answerInsert(sql);
  });
  return rows;
}

function rateLimitKeys(): unknown[] {
  return vi.mocked(withRateLimit).mock.calls.map(([, key]) => key);
}

describe('POST /api/feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
    feedbackRouteMocks.query.mockImplementation(answerInsert);
  });

  it('stores web composer feedback with bounded diagnostic metadata', async () => {
    const response = await POST(
      request({
        subject: 'Something is broken · Web chat',
        message: 'The artifact did not refresh.',
        metadata: {
          source: 'web',
          platform: 'web',
          version: '1.2.3',
          user_agent: 'test browser',
          page_path: '/chat/conversation-7',
          conversation_id: 'conversation-7',
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(feedbackRouteMocks.query).toHaveBeenCalledWith(
      expect.stringContaining('insert into public.feedback'),
      [
        'user-web',
        'Something is broken · Web chat',
        'The artifact did not refresh.',
        expect.stringContaining('"source":"web"'),
        null,
        null,
      ],
    );
    expect(insertedParams()[3]).toContain('"conversation_id":"conversation-7"');
  });

  it("stores a signed-in caller's feedback through a connection scoped to that caller", async () => {
    await POST(
      request({
        subject: 'Something is broken · Web chat',
        message: 'The artifact did not refresh.',
        metadata: { source: 'web', platform: 'web', version: '1.2.3', user_agent: 'test' },
      }),
    );

    expect(feedbackRouteMocks.claimScope).toHaveBeenCalledWith(feedbackRouteMocks.ownerDb, {
      userId: 'user-web',
      organizationId: null,
    });
    expect(feedbackRouteMocks.query).toHaveBeenCalledTimes(1);
  });

  it('stores signed-out feedback without a user id on the owner connection', async () => {
    feedbackRouteMocks.optionalUser.mockResolvedValue(null);

    const response = await POST(
      request({
        subject: 'Desktop report',
        message: 'Something happened.',
        metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
      }),
    );

    expect(response.status).toBe(200);
    expect(feedbackRouteMocks.claimScope).not.toHaveBeenCalled();
    expect(insertedParams()[0]).toBeNull();
  });

  it('counts general feedback against the feedback limit', async () => {
    await POST(
      request({
        subject: 'Desktop report',
        message: 'Something happened.',
        metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
      }),
    );

    expect(vi.mocked(withRateLimit)).toHaveBeenCalledWith(expect.anything(), 'mobile-feedback');
  });

  it('accepts feedback from the Chrome extension under its own source', async () => {
    const response = await POST(
      request({
        subject: 'Something is broken · Chrome',
        message: 'The side panel did not answer.',
        metadata: { source: 'chrome', platform: 'chrome', version: '1.0.0', user_agent: 'test' },
      }),
    );

    expect(response.status).toBe(200);
    expect(String(insertedParams()[3])).toContain('"source":"chrome"');
  });

  it('keeps existing desktop payloads backward compatible', async () => {
    const response = await POST(
      request({
        subject: 'Desktop report',
        message: 'Something happened.',
        user_id: 'untrusted-client-id',
        metadata: {
          platform: 'macos',
          version: '1.0.0',
          user_agent: 'AGI Desktop',
        },
      }),
    );

    expect(response.status).toBe(200);
    const metadata = String(insertedParams()[3]);
    expect(metadata).toContain('"source":"desktop"');
    expect(metadata).toContain('"claimed_user_id":"untrusted-client-id"');
  });

  it('stores a safety-refusal report with identifiers but no transcript fields', async () => {
    const response = await POST(
      request({
        subject: 'Incorrect safety refusal · Web chat',
        message: 'This was a benign defensive-security request.',
        metadata: {
          source: 'web',
          platform: 'web',
          version: '1.2.3',
          user_agent: 'test browser',
          page_path: '/chat/conversation-9',
          conversation_id: 'conversation-9',
          feedback_context: 'safety_refusal',
          message_id: 'assistant-4',
          finish_reason: 'refusal',
        },
      }),
    );

    expect(response.status).toBe(200);
    const metadata = String(insertedParams()[3]);
    expect(metadata).toContain('"feedback_context":"safety_refusal"');
    expect(metadata).toContain('"message_id":"assistant-4"');
    expect(metadata).toContain('"finish_reason":"refusal"');
    expect(metadata).not.toContain('defensive-security request');
  });

  it('rejects a safety-refusal report without the bounded refusal identifiers', async () => {
    const response = await POST(
      request({
        subject: 'Incorrect safety refusal · Web chat',
        message: 'Please review this refusal.',
        metadata: {
          source: 'web',
          platform: 'web',
          version: '1.2.3',
          user_agent: 'test browser',
          feedback_context: 'safety_refusal',
        },
      }),
    );

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it.each([
    ['an AWS key', 'AKIAABCDEFGHIJ123456'],
    ['a GitHub token', `ghp_${'a1B2'.repeat(9)}`],
    ['a database address with a password', 'postgres://user:password@db.example.com:5432'],
  ])('stores a report without %s it holds', async (_what, secret) => {
    const response = await POST(
      request({
        subject: `Key ${secret} fails`,
        message: `My key ${secret} fails`,
        metadata: { platform: 'web', version: '1.0.0', user_agent: 'test browser' },
        logs: `ERROR ${secret} rejected`,
      }),
    );
    expect(response.status).toBe(200);
    const stored = JSON.stringify(feedbackRouteMocks.query.mock.calls[0]?.[1]);
    expect(stored).toMatch(/My key .+ fails/);
    expect(stored).not.toContain(secret);
  });

  it('redacts secrets out of the free text and the attached logs before the insert', async () => {
    const apiKey = `sk-${'A'.repeat(40)}`;
    const response = await POST(
      request({
        subject: `Auth broken with ${apiKey}`,
        message: `I pasted my key ${apiKey} into the composer and it failed.`,
        metadata: {
          source: 'desktop',
          platform: 'macos',
          version: '1.0.0',
          user_agent: 'AGI Desktop',
        },
        logs: `ERROR request rejected Authorization: Bearer ${'b'.repeat(30)} key=${apiKey}`,
      }),
    );

    expect(response.status).toBe(200);
    const [, storedSubject, storedMessage, storedMetadata] = insertedParams() as [
      string | null,
      string,
      string,
      string,
    ];

    expect(storedSubject).not.toContain(apiKey);
    expect(storedSubject).toContain('[redacted:api-key]');
    expect(storedMessage).not.toContain(apiKey);
    expect(storedMessage).toContain('[redacted:api-key]');
    expect(storedMessage).toContain('into the composer and it failed.');

    expect(storedMetadata).not.toContain(apiKey);
    expect(storedMetadata).not.toContain('b'.repeat(30));
    expect(storedMetadata).toContain('[redacted:api-key]');
    expect(storedMetadata).toContain('[redacted:bearer-token]');
  });

  it('checks the feedback ceiling before it reads the body', async () => {
    vi.mocked(withRateLimit).mockResolvedValueOnce(new Response(null, { status: 429 }) as never);
    const flood = request({
      subject: 'Desktop report',
      message: 'Something happened.',
      metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
    }) as unknown as Request;
    const readBody = vi.spyOn(flood, 'json');

    const response = await POST(flood as never);

    expect(response.status).toBe(429);
    expect(rateLimitKeys()).toEqual(['feedback']);
    expect(readBody).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it('counts a report against the report ceiling once it is past the feedback ceiling', async () => {
    await POST(
      request({
        subject: 'Desktop report',
        message: 'Something happened.',
        metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
      }),
    );

    expect(rateLimitKeys()).toEqual(['feedback', 'mobile-feedback']);
  });

  it('stores nothing when a report is over the report ceiling', async () => {
    vi.mocked(withRateLimit)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(new Response(null, { status: 429 }) as never);

    const response = await POST(
      request({
        subject: 'Desktop report',
        message: 'Something happened.',
        metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
        screenshot: { data_url: `data:image/png;base64,${Buffer.from('png').toString('base64')}` },
      }),
    );

    expect(response.status).toBe(429);
    expect(feedbackRouteMocks.putPrivateObject).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  describe('a screenshot whose report was not stored', () => {
    const withScreenshot = () =>
      request({
        subject: 'Desktop report',
        message: 'Something happened.',
        metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
        screenshot: { data_url: `data:image/png;base64,${Buffer.from('png').toString('base64')}` },
      });

    it('keeps the screenshot when the report is stored', async () => {
      const response = await POST(withScreenshot());

      expect(response.status).toBe(200);
      expect(feedbackRouteMocks.putPrivateObject).toHaveBeenCalledTimes(1);
      expect(feedbackRouteMocks.deletePrivateObject).not.toHaveBeenCalled();
    });

    it('confirms the screenshot was stored', async () => {
      const response = await POST(withScreenshot());

      await expect(response.json()).resolves.toEqual({
        success: true,
        id: STORED_ID,
        screenshot_stored: true,
      });
    });

    it('tells the sender the screenshot was not stored when private storage is unavailable', async () => {
      feedbackRouteMocks.storageConfigured.mockReturnValueOnce(false);

      const response = await POST(withScreenshot());

      expect(response.status).toBe(200);
      expect(feedbackRouteMocks.putPrivateObject).not.toHaveBeenCalled();
      expect(feedbackRouteMocks.query).toHaveBeenCalledTimes(1);
      await expect(response.json()).resolves.toEqual({
        success: true,
        id: STORED_ID,
        screenshot_stored: false,
      });
    });

    it('says nothing about a screenshot when none was sent', async () => {
      const response = await POST(
        request({
          subject: 'Desktop report',
          message: 'Something happened.',
          metadata: { platform: 'macos', version: '1.0.0', user_agent: 'AGI Desktop' },
        }),
      );

      await expect(response.json()).resolves.toEqual({ success: true, id: STORED_ID });
    });

    beforeEach(() => {
      feedbackRouteMocks.execute.mockReset();
      feedbackRouteMocks.execute.mockResolvedValue(1);
    });

    const failStatement = (...fragments: string[]) => {
      const refuse = (sql: string) => {
        if (fragments.some((fragment) => sql.includes(fragment))) {
          throw new Error('connection refused');
        }
      };
      feedbackRouteMocks.execute.mockImplementation(async (sql: string) => {
        refuse(sql);
        return 1;
      });
      feedbackRouteMocks.query.mockImplementation(async (sql: string) => {
        refuse(sql);
        return answerInsert(sql);
      });
    };
    const INSERT_REPORT = 'insert into public.feedback\n';

    it('writes the cleanup record before the upload and clears it with the report', async () => {
      const response = await POST(withScreenshot());

      expect(response.status).toBe(200);
      const uploaded = feedbackRouteMocks.putPrivateObject.mock.calls[0]?.[0]?.key;
      const [recordSql, recordParams] = feedbackRouteMocks.execute.mock.calls[0] as [
        string,
        unknown[],
      ];
      expect(recordSql).toContain('insert into public.feedback_screenshot_cleanups');
      expect(recordParams).toEqual([uploaded, 'user-web']);
      expect(feedbackRouteMocks.execute.mock.invocationCallOrder[0]).toBeLessThan(
        feedbackRouteMocks.putPrivateObject.mock.invocationCallOrder[0] as number,
      );
      expect(feedbackRouteMocks.scopedDb.transaction).toHaveBeenCalledTimes(1);
      const [, [insertSql], [clearSql, clearParams]] = statements() as [
        unknown,
        [string],
        [string, unknown[]],
      ];
      expect(insertSql).toContain(INSERT_REPORT);
      expect(clearSql).toContain('delete from public.feedback_screenshot_cleanups');
      expect(clearParams).toEqual([uploaded]);
    });

    it('records a signed-out screenshot with no owner on the owner connection', async () => {
      feedbackRouteMocks.optionalUser.mockResolvedValue(null);

      await POST(withScreenshot());

      expect(feedbackRouteMocks.claimScope).not.toHaveBeenCalled();
      expect(feedbackRouteMocks.ownerDb.transaction).toHaveBeenCalledTimes(1);
      expect(feedbackRouteMocks.execute.mock.calls[0]?.[1]).toEqual([
        expect.stringMatching(/^feedback\/anonymous\//u),
        null,
      ]);
    });

    it('deletes the uploaded screenshot and its record when the insert fails', async () => {
      failStatement(INSERT_REPORT);

      const response = await POST(withScreenshot());

      expect(response.status).toBeGreaterThanOrEqual(500);
      const uploaded = feedbackRouteMocks.putPrivateObject.mock.calls[0]?.[0]?.key;
      expect(uploaded).toMatch(/^feedback\/user-web\/\d+_.+\.png$/u);
      expect(feedbackRouteMocks.deletePrivateObject).toHaveBeenCalledWith(uploaded);
      const [lastSql, lastParams] = feedbackRouteMocks.execute.mock.calls.at(-1) as [
        string,
        unknown[],
      ];
      expect(lastSql).toContain('delete from public.feedback_screenshot_cleanups');
      expect(lastParams).toEqual([uploaded]);
    });

    it('uploads nothing when the database cannot be reached', async () => {
      const { getNeonDb } = await import('@/lib/server/neon-db');
      vi.mocked(getNeonDb).mockImplementationOnce(() => {
        throw new Error('database is not configured');
      });

      const response = await POST(withScreenshot());

      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(feedbackRouteMocks.putPrivateObject).not.toHaveBeenCalled();
      expect(feedbackRouteMocks.deletePrivateObject).not.toHaveBeenCalled();
    });

    it('leaves the cleanup record for the sweep when the delete also fails', async () => {
      failStatement(INSERT_REPORT);
      feedbackRouteMocks.deletePrivateObject.mockRejectedValueOnce(new Error('storage down'));

      const response = await POST(withScreenshot());

      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ objectKey: expect.stringMatching(/^feedback\//u) }),
        expect.stringContaining('Failed to discard the screenshot'),
      );
      expect(
        feedbackRouteMocks.execute.mock.calls.some(([sql]) =>
          String(sql).includes('delete from public.feedback_screenshot_cleanups'),
        ),
      ).toBe(false);
    });

    it('still reports the failed submission when the record cannot be cleared after the delete', async () => {
      failStatement(INSERT_REPORT, 'delete from public.feedback_screenshot_cleanups');

      const response = await POST(withScreenshot());

      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(feedbackRouteMocks.deletePrivateObject).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ objectKey: expect.stringMatching(/^feedback\//u) }),
        expect.stringContaining('the sweep clears it'),
      );
    });

    it('loses the picture and not the report when private storage does not take it', async () => {
      feedbackRouteMocks.putPrivateObject.mockRejectedValueOnce(new Error('storage down'));

      const response = await POST(withScreenshot());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        success: true,
        id: STORED_ID,
        screenshot_stored: false,
      });
      expect(feedbackRouteMocks.deletePrivateObject).toHaveBeenCalledTimes(1);
      expect(String(insertedParams()[3])).not.toContain('screenshot_key');
      expect(
        statements().some(([sql]) =>
          sql.includes('delete from public.feedback_screenshot_cleanups'),
        ),
      ).toBe(true);
    });

    it('drops the screenshot, not the report, when its cleanup record cannot be written', async () => {
      failStatement('insert into public.feedback_screenshot_cleanups');

      const response = await POST(withScreenshot());

      expect(response.status).toBe(200);
      expect(feedbackRouteMocks.putPrivateObject).not.toHaveBeenCalled();
      await expect(response.json()).resolves.toEqual({
        success: true,
        id: STORED_ID,
        screenshot_stored: false,
      });
      expect(feedbackRouteMocks.query).toHaveBeenCalledWith(
        expect.stringContaining(INSERT_REPORT),
        expect.any(Array),
      );
    });
  });
});

describe('a report sent again', () => {
  const report = (extra: Record<string, unknown> = {}, metadata: Record<string, unknown> = {}) =>
    request({
      report_id: 'browser-report-000001',
      subject: 'Something is broken · Web chat',
      message: 'The answer never finished.',
      metadata: {
        source: 'web',
        type: 'bug',
        platform: 'web',
        version: '1.2.3',
        user_agent: 'test browser',
        ...metadata,
      },
      ...extra,
    });

  const alreadyStored = (hasScreenshot: boolean) =>
    feedbackRouteMocks.query.mockImplementation(async (sql: string) =>
      sql.includes('client_report_id = $2')
        ? [{ id: 'first-row', has_screenshot: hasScreenshot }]
        : [],
    );

  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.afterResponse.splice(0);
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
    feedbackRouteMocks.query.mockImplementation(answerInsert);
    feedbackRouteMocks.execute.mockResolvedValue(1);
  });

  it('answers for the first row, mails nobody again and queues nothing', async () => {
    alreadyStored(false);

    const response = await POST(report());
    await runAfterResponse();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true, id: 'first-row' });
    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
    expect(queueReportAnalysis).not.toHaveBeenCalled();
  });

  it('throws the second copy of the picture away and says what the first row holds', async () => {
    alreadyStored(true);

    const response = await POST(
      report({
        screenshot: { data_url: `data:image/png;base64,${Buffer.from('png').toString('base64')}` },
      }),
    );

    await expect(response.json()).resolves.toEqual({
      success: true,
      id: 'first-row',
      screenshot_stored: true,
    });
    const uploaded = feedbackRouteMocks.putPrivateObject.mock.calls[0]?.[0]?.key;
    expect(feedbackRouteMocks.deletePrivateObject).toHaveBeenCalledWith(uploaded);
  });

  it('refuses an id that is not one', async () => {
    const response = await POST(report({ report_id: 'short' }));
    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it('keeps the time it was written, never one ahead of now and none past two weeks', async () => {
    const stored = async (occurredAt: unknown) => {
      feedbackRouteMocks.query.mockClear();
      const response = await POST(report({ occurred_at: occurredAt }));
      expect(response.status).toBe(200);
      return insertedParams()[5];
    };
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
    const DAY = 24 * 60 * 60_000;

    const yesterday = ago(DAY);
    expect(await stored(yesterday)).toBe(yesterday);
    expect(await stored(ago(15 * DAY))).toBeNull();
    expect(await stored(ago(-60 * 60_000))).toBeNull();
    expect(await stored('last tuesday')).toBeNull();
    expect(await stored(1_700_000_000_000)).toBeNull();
    const clockAhead = Date.parse(String(await stored(ago(-60_000))));
    expect(clockAhead).toBeLessThanOrEqual(Date.now());
  });

  it('stores what the client says about itself and drops a description it cannot read', async () => {
    const stored = async (client: unknown) => {
      feedbackRouteMocks.query.mockClear();
      await POST(report({}, { client }));
      return (JSON.parse(String(insertedParams()[3])) as Record<string, unknown>)['client'];
    };
    expect(
      await stored({
        appVersion: '0.9.1',
        os: 'macos',
        arch: null,
        component: 'settings.billing',
        owner: 'Sam',
      }),
    ).toEqual({ appVersion: '0.9.1', os: 'macos', component: 'settings.billing' });
    expect(await stored({ appVersion: { nested: true } })).toBeUndefined();
    expect(await stored('macos')).toBeUndefined();
  });

  it('takes the shared body from the mobile app', async () => {
    const response = await POST(
      request(
        feedbackReportBody({
          reportId: '01a26f76-53ca-7000-91e4-dc96a868fb07',
          occurredAt: new Date().toISOString(),
          source: 'mobile',
          type: 'bug',
          subject: 'Bug report',
          message: 'It froze',
          platform: 'ios',
          version: '0.0.1',
          userAgent: 'AGI/0.0.1 iOS',
          client: { appVersion: '0.0.1', appBuild: '42', os: 'ios', osVersion: '27.2' },
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(insertedParams()[4]).toBe('01a26f76-53ca-7000-91e4-dc96a868fb07');
    expect(JSON.parse(String(insertedParams()[3]))).toMatchObject({
      source: 'mobile',
      type: 'bug',
      client: { appBuild: '42', os: 'ios' },
    });
  });

  it('stores no character the database would refuse, wherever the report has it', async () => {
    const cutInHalf = '\ud83d';
    const response = await POST(
      report(
        {
          message: `It broke\0 here ${cutInHalf}`,
          diagnostics: {
            collectedAt: new Date().toISOString(),
            surface: 'web',
            appVersion: null,
            releaseSha: null,
            deployEnv: null,
            platform: 'test browser',
            locale: 'en-US',
            timeZone: 'UTC',
            viewport: null,
            online: true,
            pagePath: null,
            conversationId: null,
            recentEvents: [
              {
                at: new Date().toISOString(),
                kind: 'error',
                message: `${'x'.repeat(499)}\u{1f600} failed\0`,
              },
            ],
          },
        },
        { user_agent: `${'u'.repeat(499)}\u{1f600}` },
      ),
    );

    expect(response.status).toBe(200);
    const [, , message, metadata] = insertedParams().map(String);
    expect(message).toBe('It broke here \ufffd');
    expect(metadata).toContain('[truncated]');
    expect(metadata).not.toMatch(/\\u0000|\\ud[89a-f]/i);
  });

  it('cuts a long user agent and an address with a query instead of refusing the report', async () => {
    const response = await POST(
      report(
        {},
        {
          user_agent: 'x'.repeat(900),
          platform: 'p'.repeat(300),
          page_path: '/chat/conversation-7?share=secret-token#part',
        },
      ),
    );

    expect(response.status).toBe(200);
    const metadata = JSON.parse(String(insertedParams()[3])) as Record<string, string>;
    expect(metadata['user_agent']).toHaveLength(500);
    expect(metadata['platform']).toHaveLength(100);
    expect(metadata['page_path']).toBe('/chat/conversation-7');
  });

  describe('kept in a browser until it could be sent', () => {
    it('is stored for the account that wrote it', async () => {
      const response = await POST(report({ written_by: 'user-web' }));
      expect(response.status).toBe(200);
    });

    it.each([
      ['another account', { userId: 'user-other' }, 'user-web', 409],
      ['an ended session', null, 'user-web', 401],
      ['somebody signed in since a visitor wrote it', { userId: 'user-other' }, null, 409],
    ])('is not stored under %s', async (_case, session, writtenBy, status) => {
      feedbackRouteMocks.optionalUser.mockResolvedValue(session);

      const response = await POST(report({ written_by: writtenBy }));

      expect(response.status).toBe(status);
      expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
      expect(feedbackRouteMocks.putPrivateObject).not.toHaveBeenCalled();
    });

    it('is a visitor\u2019s own while nobody is signed in', async () => {
      feedbackRouteMocks.optionalUser.mockResolvedValue(null);
      const response = await POST(report({ written_by: null }));
      expect(response.status).toBe(200);
      expect(insertedParams()[0]).toBeNull();
    });
  });
});

describe('what is queued for analysis', () => {
  const metadata = { source: 'web', platform: 'web', version: '1', user_agent: 'test' };
  const send = async (extra: Record<string, unknown>) => {
    queueReportAnalysis.mockClear();
    const response = await POST(
      request({ subject: 's', message: 'm', metadata: { ...metadata, ...extra } }),
    );
    expect(response.status).toBe(200);
    expect(queueReportAnalysis).not.toHaveBeenCalled();
    await runAfterResponse();
    return queueReportAnalysis.mock.calls;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.afterResponse.splice(0);
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
    feedbackRouteMocks.query.mockImplementation(answerInsert);
    feedbackRouteMocks.execute.mockResolvedValue(1);
  });

  it('is a report, after the answer, on the owner connection', async () => {
    expect(await send({ type: 'bug' })).toEqual([
      [feedbackRouteMocks.ownerDb, { feedbackId: STORED_ID }],
    ]);
  });

  it('is a rating only when the person wrote something', async () => {
    const rating = { feedback_context: 'response_rating', message_id: 'msg-1', rating: 'down' };
    expect(await send(rating)).toEqual([]);
    expect(await send({ ...rating, comment: 'The date is wrong.' })).toEqual([
      [feedbackRouteMocks.ownerDb, { feedbackId: STORED_ID }],
    ]);
  });

  it('is never a vote on a help article', async () => {
    expect(await send({ feedback_context: 'article_feedback', rating: 'up' })).toEqual([]);
  });

  it('never fails the report, whatever becomes of it', async () => {
    queueReportAnalysis.mockRejectedValue(new Error('no queue'));
    await POST(request({ subject: 's', message: 'm', metadata: { ...metadata, type: 'general' } }));
    await expect(runAfterResponse()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ feedbackId: STORED_ID }),
      expect.stringContaining('was not queued for analysis'),
    );
  });
});

// A rating that cannot be traced back to an answer is a number nobody can act
// on. Both fields are required or the vote is refused, not silently stored.
describe('a bug report', () => {
  const bundle = {
    collectedAt: '2026-12-04T10:00:00.000Z',
    surface: 'web',
    appVersion: null,
    releaseSha: 'client-guess',
    deployEnv: null,
    platform: 'test browser',
    locale: 'en-US',
    timeZone: 'UTC',
    viewport: { width: 1440, height: 900 },
    online: true,
    pagePath: '/chat/conversation-7?share=secret-token',
    conversationId: 'conversation-7',
    recentEvents: [
      {
        at: '2026-12-04T09:59:00.000Z',
        kind: 'request_failed',
        message: 'POST /api/chat failed with Bearer sk-live-abcdefghijklmnopqrstuvwxyz0123',
      },
    ],
  };

  const bugReport = (extra: Record<string, unknown> = {}) =>
    request({
      subject: 'Something is broken · Web chat',
      message: 'The answer never finished.',
      metadata: {
        source: 'web',
        type: 'bug',
        platform: 'web',
        version: '1.2.3',
        user_agent: 'test browser',
        page_path: '/chat/conversation-7',
        conversation_id: 'conversation-7',
      },
      ...extra,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.afterResponse.splice(0);
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
  });

  it('stores the kind and the consented diagnostics, with the server facts and no query string', async () => {
    const rows = feedbackTable();

    const response = await POST(bugReport({ diagnostics: bundle }));

    expect(response.status).toBe(200);
    const metadata = rows[0]?.metadata ?? {};
    expect(metadata['type']).toBe('bug');
    expect(metadata['server_release']).toBe('server-release-sha');
    expect(metadata['diagnostics']).toMatchObject({
      surface: 'web',
      releaseSha: 'server-release-sha',
      deployEnv: 'production',
      pagePath: '/chat/conversation-7',
      conversationId: 'conversation-7',
    });
    expect(JSON.stringify(metadata)).not.toContain('sk-live-abcdefghijklmnopqrstuvwxyz0123');
    expect(JSON.stringify(metadata)).not.toContain('secret-token');
  });

  it('keeps the report and drops a bundle that does not validate', async () => {
    const rows = feedbackTable();

    const response = await POST(bugReport({ diagnostics: { surface: 'nowhere' } }));

    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.metadata).not.toHaveProperty('diagnostics');
  });

  it('stores no diagnostics when the reporter sent none, and still names the deploy that served it', async () => {
    const rows = feedbackTable();

    await POST(bugReport());

    expect(rows[0]?.metadata).not.toHaveProperty('diagnostics');
    expect(rows[0]?.metadata['server_release']).toBe('server-release-sha');
  });

  it('emails the support team about a signed-in bug report once it is stored', async () => {
    const rows = feedbackTable();

    await POST(bugReport({ diagnostics: bundle }));
    await runAfterResponse();

    expect(rows).toHaveLength(1);
    expect(feedbackRouteMocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'bug-report-email',
      'user:user-web',
    );
    expect(feedbackRouteMocks.checkRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'bug-report-email-global',
      'bug-report-email:all-reporters',
    );
    expect(feedbackRouteMocks.notifyTeamOfBugReport).toHaveBeenCalledTimes(1);
    expect(feedbackRouteMocks.notifyTeamOfBugReport).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-web',
        source: 'web',
        appVersion: '1.2.3',
        serverRelease: 'server-release-sha',
        pagePath: '/chat/conversation-7',
        conversationId: 'conversation-7',
        screenshotAttached: false,
        diagnostics: expect.objectContaining({ releaseSha: 'server-release-sha' }),
      }),
    );
  });

  it('keeps a signed-out bug report in the inbox without emailing anyone', async () => {
    feedbackRouteMocks.optionalUser.mockResolvedValue(null);
    const rows = feedbackTable();

    const response = await POST(bugReport());
    await runAfterResponse();

    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });

  it('answers once the report is stored, without waiting for the support email', async () => {
    const rows = feedbackTable();
    feedbackRouteMocks.notifyTeamOfBugReport.mockImplementationOnce(
      () => new Promise<boolean>(() => undefined),
    );

    const response = await POST(bugReport());

    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });

  it('keeps the report and skips the email when the mail ceiling refuses it', async () => {
    const rows = feedbackTable();
    feedbackRouteMocks.checkRateLimit.mockResolvedValueOnce({ success: false });

    const response = await POST(bugReport());
    await runAfterResponse();

    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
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
      const rows = feedbackTable();
      feedbackRouteMocks.checkRateLimit
        .mockResolvedValueOnce({ success: true, countedBySharedStore: true })
        .mockImplementationOnce(sharedBucket);

      const response = await POST(bugReport());
      await runAfterResponse();

      expect(response.status).toBe(200);
      expect(rows).toHaveLength(1);
      expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
    },
  );

  it('emails nobody about feedback that is not a bug report', async () => {
    feedbackTable();

    await POST(
      request({
        subject: 'Feature request · Web chat',
        message: 'Please add folders.',
        metadata: {
          source: 'web',
          type: 'feature',
          platform: 'web',
          version: '1.2.3',
          user_agent: 'test',
        },
      }),
    );
    await runAfterResponse();

    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });

  it('emails nobody when the report could not be stored', async () => {
    feedbackRouteMocks.query.mockRejectedValueOnce(new Error('database down'));

    const response = await POST(bugReport());
    await runAfterResponse();

    expect(response.status).toBe(500);
    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });

  it('still answers success when the email could not be sent', async () => {
    feedbackTable();
    feedbackRouteMocks.notifyTeamOfBugReport.mockResolvedValueOnce(false);

    const response = await POST(bugReport());

    expect(response.status).toBe(200);
  });

  it('refuses a kind it does not know', async () => {
    feedbackTable();

    const response = await POST(
      request({
        subject: 'x',
        message: 'y',
        metadata: { type: 'complaint', platform: 'web', version: '1', user_agent: 'test' },
      }),
    );

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });
});

describe('response ratings', () => {
  it('refuses a rating with no message to attribute it to', async () => {
    const res = await POST(
      request({
        subject: 'Response rated up',
        message: 'answer text',
        metadata: {
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          feedback_context: 'response_rating',
          rating: 'up',
        },
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('refuses a rating that does not say which way it went', async () => {
    const res = await POST(
      request({
        subject: 'Response rated',
        message: 'answer text',
        metadata: {
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          feedback_context: 'response_rating',
          message_id: 'msg-1',
        },
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('rejects a verdict that is neither up nor down', async () => {
    const res = await POST(
      request({
        subject: 'Response rated sideways',
        message: 'answer text',
        metadata: {
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          feedback_context: 'response_rating',
          rating: 'sideways',
          message_id: 'msg-1',
        },
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

// ChatGPT Work reports are filed against the task, not the message. A report
// that cannot name its run is untriageable, and the run id is what makes the
// existing endpoint carry a task signal without a second table.
describe('task feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
    feedbackRouteMocks.query.mockImplementation(answerInsert);
  });

  it('stores the run the report is about', async () => {
    const response = await POST(
      request({
        subject: 'AGI Work task · Web chat',
        message: 'It skipped the second source.',
        metadata: {
          source: 'web',
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          feedback_context: 'task_feedback',
          run_id: 'run-42',
          conversation_id: 'conversation-7',
        },
      }),
    );

    expect(response.status).toBe(200);
    const [, , , storedMetadata] = insertedParams() as [string | null, string, string, string];
    expect(storedMetadata).toContain('"feedback_context":"task_feedback"');
    expect(storedMetadata).toContain('"run_id":"run-42"');
  });

  it('refuses a task report with no run to attribute it to', async () => {
    const response = await POST(
      request({
        subject: 'AGI Work task · Web chat',
        message: 'It skipped the second source.',
        metadata: {
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          feedback_context: 'task_feedback',
        },
      }),
    );

    expect(response.status).toBeGreaterThanOrEqual(400);
  });

  it('keeps the verdict a rating carried, instead of dropping it on the way in', async () => {
    const rows = feedbackTable();

    const response = await POST(
      request({
        subject: 'Response rated down',
        message: 'answer text',
        metadata: {
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          feedback_context: 'response_rating',
          rating: 'down',
          message_id: 'msg-1',
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(rows[0]?.metadata).toMatchObject({ rating: 'down' });
  });
});

function rating(metadata: Record<string, unknown>, fields: Record<string, unknown> = {}) {
  return request({
    subject: 'Response rated down',
    message: 'An answer in web chat. The answer text is not attached.',
    metadata: {
      source: 'web',
      platform: 'web',
      version: 'web',
      user_agent: 'test',
      feedback_context: 'response_rating',
      rating: 'down',
      message_id: 'msg-1',
      conversation_id: 'conversation-7',
      ...metadata,
    },
    ...fields,
  });
}

describe('thumbs-down details', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
  });

  it('keeps one rating per answer for the caller, however many pages sent one', async () => {
    const rows = feedbackTable([
      storedRating('user-web', 'msg-1', 'up'),
      storedRating('user-web', 'msg-1', 'up'),
      storedRating('user-web', 'msg-2', 'down'),
      storedRating('user-other', 'msg-1', 'down'),
    ]);

    await POST(rating({ reason: 'inaccurate', comment: 'The year it gave is wrong.' }));
    await POST(rating({ rating: 'up' }));

    const mine = rows.filter(
      (row) => row.user_id === 'user-web' && row.metadata['message_id'] === 'msg-1',
    );
    expect(mine).toHaveLength(1);
    expect(mine[0]?.metadata).toMatchObject({ rating: 'up', message_id: 'msg-1' });
    expect(mine[0]?.metadata).not.toHaveProperty('reason');
    expect(JSON.stringify(rows)).not.toContain('The year it gave is wrong.');
    expect(rows).toContainEqual(storedRating('user-web', 'msg-2', 'down'));
    expect(rows).toContainEqual(storedRating('user-other', 'msg-1', 'down'));
  });

  it('replaces the rating under a lock on the answer, on a connection scoped to the caller', async () => {
    feedbackTable();

    const response = await POST(rating({ reason: 'incomplete' }));

    expect(response.status).toBe(200);
    expect(feedbackRouteMocks.claimScope).toHaveBeenCalledWith(feedbackRouteMocks.ownerDb, {
      userId: 'user-web',
      organizationId: null,
    });
    expect(feedbackRouteMocks.scopedDb.transaction).toHaveBeenCalledTimes(1);
    expect(feedbackRouteMocks.ownerDb.transaction).not.toHaveBeenCalled();
    const sent = statements();
    expect(sent.map(([sql]) => sql.trim().split(/\s+/)[0])).toEqual(['select', 'delete', 'insert']);
    expect(sent[0]?.[0]).toContain('pg_advisory_xact_lock');
    expect(String(sent[0]?.[1][0])).toContain('user-web');
    expect(String(sent[0]?.[1][0])).toContain('msg-1');
  });

  it('refuses a signed-out rating, and writes nothing', async () => {
    feedbackRouteMocks.optionalUser.mockResolvedValue(null);
    feedbackTable();

    const response = await POST(rating({}));

    expect(response.status).toBe(401);
    expect(feedbackRouteMocks.claimScope).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it('counts a rating against the feedback ceiling only', async () => {
    feedbackTable();

    await POST(rating({ reason: 'incomplete' }));

    expect(rateLimitKeys()).toEqual(['feedback']);
  });

  it('completes the rating with the reason and the comment', async () => {
    const rows = feedbackTable();

    const response = await POST(
      rating({ reason: 'inaccurate', comment: '  The date it gave is a year off.  ' }),
    );

    expect(response.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: 'user-web',
      message: 'The date it gave is a year off.',
      metadata: {
        feedback_context: 'response_rating',
        rating: 'down',
        reason: 'inaccurate',
        message_id: 'msg-1',
      },
    });
  });

  it('stores its own note for a web rating without a comment, never the text the page sent', async () => {
    const rows = feedbackTable();

    const response = await POST(rating({}, { message: 'Paris is the capital of France.' }));

    expect(response.status).toBe(200);
    expect(rows[0]?.message).toBe(WEB_RESPONSE_RATING_MESSAGE);
    expect(JSON.stringify(rows)).not.toContain('Paris is the capital of France.');
  });

  it('stores its own note for a Chrome rating, never the answer the extension sent', async () => {
    const rows = feedbackTable();

    const response = await POST(
      rating({ source: 'chrome', platform: 'chrome' }, { message: 'Paris is the capital.' }),
    );

    expect(response.status).toBe(200);
    expect(rows[0]?.message).toBe(CHROME_RESPONSE_RATING_MESSAGE);
    expect(rows[0]?.metadata['message_source']).toBe('note');
    expect(JSON.stringify(rows)).not.toContain('Paris is the capital.');
  });

  it('stores the mobile app rating the shared builder sends, with its own note', async () => {
    const rows = feedbackTable();

    const response = await POST(
      request(
        responseRatingFeedbackBody({
          rating: 'down',
          messageId: 'msg-1',
          conversationId: 'conversation-7',
          reason: 'incomplete',
          surface: 'mobile',
          platform: 'ios',
          version: '0.0.1',
          userAgent: 'mobile',
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(rows[0]?.message).toBe(MOBILE_RESPONSE_RATING_MESSAGE);
    expect(rows[0]?.subject).toBe('Response rated down: Incomplete response');
    expect(rows[0]?.metadata).toMatchObject({
      source: 'mobile',
      feedback_context: 'response_rating',
      rating: 'down',
      reason: 'incomplete',
      message_id: 'msg-1',
      message_source: 'note',
    });
  });

  it('marks every web rating it stores with whether the message is its note or the comment', async () => {
    const rows = feedbackTable();

    await POST(rating({ rating: 'up' }, { message: 'Paris is the capital of France.' }));
    await POST(rating({ message_id: 'msg-2', reason: 'incomplete' }));
    await POST(
      rating({ message_id: 'msg-3', reason: 'other', comment: 'It named the wrong city.' }),
    );

    expect(rows.map(({ message, metadata }) => [message, metadata['message_source']])).toEqual([
      [WEB_RESPONSE_RATING_MESSAGE, 'note'],
      [WEB_RESPONSE_RATING_MESSAGE, 'note'],
      ['It named the wrong city.', 'comment'],
    ]);
  });

  it('redacts a secret pasted into the comment before it is stored', async () => {
    const apiKey = `sk-${'A'.repeat(40)}`;
    const rows = feedbackTable();

    await POST(rating({ comment: `It echoed my key ${apiKey}` }));

    expect(rows[0]?.message).not.toContain(apiKey);
    expect(rows[0]?.message).toContain('[redacted:api-key]');
  });

  it('keeps the comment out of the log when the write fails', async () => {
    feedbackRouteMocks.execute.mockRejectedValue(new Error('connection reset'));

    const response = await POST(rating({ comment: 'My phone number is 555 0100' }));

    expect(response.status).toBe(500);
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('555 0100');
  });

  it('refuses a reason on a thumbs-up', async () => {
    const response = await POST(rating({ rating: 'up', reason: 'inaccurate' }));

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it('refuses a reason it does not offer', async () => {
    const response = await POST(rating({ reason: 'too_polite' }));

    expect(response.status).toBe(400);
  });

  it('refuses a comment over the limit', async () => {
    const response = await POST(
      rating({ comment: 'x'.repeat(RESPONSE_RATING_COMMENT_MAX_CHARS + 1) }),
    );

    expect(response.status).toBe(400);
  });

  it('refuses rating details on feedback that is not a rating', async () => {
    const response = await POST(
      request({
        subject: 'General feedback · Web chat',
        message: 'Nice work.',
        metadata: {
          source: 'web',
          platform: 'web',
          version: 'web',
          user_agent: 'test',
          reason: 'other',
        },
      }),
    );

    expect(response.status).toBe(400);
  });

  it('refuses a rating that carries a screenshot, and stores nothing', async () => {
    feedbackTable();

    const response = await POST(
      rating(
        {},
        {
          screenshot: {
            data_url: `data:image/png;base64,${Buffer.from('png').toString('base64')}`,
          },
        },
      ),
    );

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.putPrivateObject).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it('refuses a rating that carries diagnostics, and stores nothing', async () => {
    feedbackTable();

    const response = await POST(rating({}, { diagnostics: { surface: 'web' } }));

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });

  it('refuses a rating that carries logs, and stores nothing', async () => {
    feedbackTable();

    const response = await POST(rating({}, { logs: 'ERROR the answer was wrong' }));

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });

  it('refuses a rating whose message is longer than a rating line', async () => {
    feedbackTable();

    const response = await POST(
      rating({}, { message: 'x'.repeat(RESPONSE_RATING_MESSAGE_MAX_CHARS + 1) }),
    );

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
    expect(feedbackRouteMocks.query).not.toHaveBeenCalled();
  });
});

describe('removing a rating', () => {
  function removal(messageId?: string) {
    const url = new URL('http://localhost:3000/api/feedback');
    if (messageId !== undefined) url.searchParams.set('message_id', messageId);
    return new Request(url, { method: 'DELETE' }) as never;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    feedbackRouteMocks.optionalUser.mockResolvedValue({ userId: 'user-web' });
  });

  it("deletes the caller's rating, reason and comment for that answer, and nothing else", async () => {
    const report: StoredFeedback = {
      user_id: 'user-web',
      subject: 'Something is broken · Web chat',
      message: 'The artifact did not refresh.',
      metadata: { source: 'web', message_id: 'msg-1' },
    };
    const rows = feedbackTable([
      {
        ...storedRating('user-web', 'msg-1', 'down', { reason: 'inaccurate' }),
        message: 'My phone number is 555 0100',
      },
      storedRating('user-web', 'msg-2', 'up'),
      storedRating('user-other', 'msg-1', 'up'),
      report,
    ]);

    const response = await DELETE(removal('msg-1'));

    expect(response.status).toBe(200);
    expect(rows).toEqual([
      storedRating('user-web', 'msg-2', 'up'),
      storedRating('user-other', 'msg-1', 'up'),
      report,
    ]);
    expect(feedbackRouteMocks.claimScope).toHaveBeenCalledWith(feedbackRouteMocks.ownerDb, {
      userId: 'user-web',
      organizationId: null,
    });
    expect(feedbackRouteMocks.scopedDb.transaction).toHaveBeenCalledTimes(1);
    expect(String(feedbackRouteMocks.execute.mock.calls[0]?.[0])).toContain(
      'pg_advisory_xact_lock',
    );
  });

  it('answers the same when there was no rating to remove', async () => {
    const rows = feedbackTable([storedRating('user-other', 'msg-1', 'up')]);

    const response = await DELETE(removal('msg-1'));

    expect(response.status).toBe(200);
    expect(rows).toEqual([storedRating('user-other', 'msg-1', 'up')]);
  });

  it('checks the feedback ceiling before it removes anything', async () => {
    vi.mocked(withRateLimit).mockResolvedValueOnce(new Response(null, { status: 429 }) as never);
    const rows = feedbackTable([storedRating('user-web', 'msg-1', 'up')]);

    const response = await DELETE(removal('msg-1'));

    expect(response.status).toBe(429);
    expect(rateLimitKeys()).toEqual(['feedback']);
    expect(rows).toHaveLength(1);
  });

  it('refuses a signed-out caller', async () => {
    feedbackRouteMocks.optionalUser.mockResolvedValue(null);
    feedbackTable();

    const response = await DELETE(removal('msg-1'));

    expect(response.status).toBe(401);
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
  });

  it('refuses a removal that does not name the answer', async () => {
    feedbackTable();

    const response = await DELETE(removal());

    expect(response.status).toBe(400);
    expect(feedbackRouteMocks.execute).not.toHaveBeenCalled();
  });

  it('says so when the rating could not be removed', async () => {
    feedbackRouteMocks.execute.mockRejectedValue(new Error('connection reset'));

    const response = await DELETE(removal('msg-1'));

    expect(response.status).toBe(500);
  });
});

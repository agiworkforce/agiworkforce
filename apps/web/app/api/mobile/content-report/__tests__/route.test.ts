import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockAuth, mockOptionalUser, mockNeonQuery } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockOptionalUser: vi.fn(async (): Promise<{ userId: string } | null> => null),
  mockNeonQuery: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/api-auth', () => ({
  getSuspendedAccountUser: vi.fn(async () => null),
  getOptionalAuthUser: mockOptionalUser,
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
  getClerkAuthorizedParties: vi.fn(() => []),
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(),
  withRateLimit: vi.fn().mockResolvedValue(null),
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
  })),
}));

const alertNewContentReport = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));
type ContentReportAlertsModule = typeof import('@/lib/server/content-report-alerts');
vi.mock('@/lib/server/content-report-alerts', async (importOriginal) => ({
  ...(await importOriginal<ContentReportAlertsModule>()),
  alertNewContentReport,
}));

import {
  CONTENT_REPORT_CATEGORIES,
  CONTENT_REPORT_NOTE_MAX_CHARS,
  CONTENT_REPORT_SUBJECT_KINDS,
} from '@agiworkforce/cloud-contracts';

import { POST } from '../route';

function makeRequest(body: unknown, path = '/api/mobile/content-report') {
  return new Request(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

const validBody = {
  reportId: 'rpt_1700000000000_abc123',
  messageId: 'msg-1',
  conversationId: 'conv-1',
  category: 'harmful',
  contentExcerpt: 'some excerpt',
  userNote: 'this is wrong',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockOptionalUser.mockResolvedValue(null);
  mockNeonQuery.mockResolvedValue([]);
});

describe('POST /api/mobile/content-report', () => {
  it('inserts a report attributed to the signed-in user', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest(validBody));

    expect(res.status).toBe(200);
    expect(mockNeonQuery).toHaveBeenCalledWith(
      expect.stringContaining('insert into public.content_reports'),
      [
        'user-1',
        'rpt_1700000000000_abc123',
        'msg-1',
        'conv-1',
        'harmful',
        'some excerpt',
        'this is wrong',
        expect.stringContaining('"source":"mobile"'),
      ],
    );
  });

  it('records a report filed through the web alias as a web report', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest(validBody, '/api/content-report'));

    expect(res.status).toBe(200);
    const params = mockNeonQuery.mock.calls[0]?.[1] as unknown[];
    expect(JSON.parse(params[7] as string)).toEqual({ source: 'web', category: 'harmful' });
  });

  it('is idempotent on the client report id (on conflict do nothing)', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    await POST(makeRequest(validBody));

    expect(mockNeonQuery).toHaveBeenCalledWith(
      expect.stringMatching(/on conflict \(client_report_id\) do nothing/i),
      expect.any(Array),
    );
  });

  it('alerts the team once for a stored report, without the reported text', async () => {
    mockNeonQuery.mockResolvedValueOnce([{ id: 'row-1' }]);
    await POST(makeRequest(validBody));

    expect(alertNewContentReport).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ query: expect.any(Function) }),
      {
        id: 'row-1',
        category: 'harmful',
        source: 'mobile',
        about: 'message',
      },
    );

    mockNeonQuery.mockResolvedValueOnce([]);
    expect((await POST(makeRequest(validBody))).status).toBe(200);
    expect(alertNewContentReport).toHaveBeenCalledTimes(1);
  });

  it('accepts an anonymous report with a null user_id when not signed in', async () => {
    mockOptionalUser.mockResolvedValue(null);

    const res = await POST(makeRequest(validBody));

    expect(res.status).toBe(200);
    expect(mockNeonQuery).toHaveBeenCalledWith(expect.any(String), [
      null,
      'rpt_1700000000000_abc123',
      'msg-1',
      'conv-1',
      'harmful',
      'some excerpt',
      'this is wrong',
      expect.any(String),
    ]);
  });

  it('defaults optional excerpt/note to empty strings', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(
      makeRequest({
        reportId: 'rpt_x',
        messageId: 'm',
        conversationId: 'c',
        category: 'other',
      }),
    );

    expect(res.status).toBe(200);
    expect(mockNeonQuery).toHaveBeenCalledWith(expect.any(String), [
      'user-1',
      'rpt_x',
      'm',
      'c',
      'other',
      '',
      '',
      expect.any(String),
    ]);
  });

  it('400s on an invalid category', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ ...validBody, category: 'spam' }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it.each(CONTENT_REPORT_CATEGORIES)(
    'accepts the shared category %s that the report dialogs offer',
    async (category) => {
      const res = await POST(makeRequest({ ...validBody, category }, '/api/content-report'));

      expect(res.status).toBe(200);
      expect(mockNeonQuery.mock.calls[0]?.[1]?.[4]).toBe(category);
    },
  );

  it('accepts a note at the shared limit and refuses one past it', async () => {
    const atLimit = await POST(
      makeRequest({ ...validBody, userNote: 'x'.repeat(CONTENT_REPORT_NOTE_MAX_CHARS) }),
    );
    expect(atLimit.status).toBe(200);

    const pastLimit = await POST(
      makeRequest({ ...validBody, userNote: 'x'.repeat(CONTENT_REPORT_NOTE_MAX_CHARS + 1) }),
    );
    expect(pastLimit.status).toBe(400);
  });

  it('400s on a missing conversationId', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ reportId: 'r', messageId: 'm', category: 'harmful' }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('records the image or video asset a report is about', async () => {
    const res = await POST(
      makeRequest({
        ...validBody,
        contentExcerpt: '',
        asset: { kind: 'image', url: 'https://cdn.example.com/generated/img-1.png' },
      }),
    );

    expect(res.status).toBe(200);
    const params = mockNeonQuery.mock.calls[0]?.[1] as unknown[];
    expect(JSON.parse(params[7] as string)).toEqual({
      source: 'mobile',
      category: 'harmful',
      asset: { kind: 'image', url: 'https://cdn.example.com/generated/img-1.png' },
    });
  });

  it('records the shared item and the sharer for a report on shared content', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(
      makeRequest({
        ...validBody,
        messageId: 'project-9',
        conversationId: 'shared:project',
        sharedItem: { kind: 'project', id: 'project-9', sharerId: 'user-2' },
      }),
    );

    expect(res.status).toBe(200);
    const params = mockNeonQuery.mock.calls[0]?.[1] as unknown[];
    expect(params.slice(0, 4)).toEqual([
      'user-1',
      validBody.reportId,
      'project-9',
      'shared:project',
    ]);
    expect(JSON.parse(params[7] as string)).toEqual({
      source: 'mobile',
      category: 'harmful',
      sharedItem: { kind: 'project', id: 'project-9', sharerId: 'user-2' },
    });
  });

  it.each([
    [{ asset: { kind: 'audio', url: 'https://x' } }],
    [{ asset: { kind: 'image', url: '' } }],
    [{ sharedItem: { kind: 'project', id: 'p' } }],
    [{ sharedItem: { kind: 'project', id: 'p', sharerId: 'u', extra: true } }],
  ])('400s on a malformed asset or shared item: %o', async (extra) => {
    const res = await POST(makeRequest({ ...validBody, ...extra }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('records the kind of content and its id as the report subject', async () => {
    const res = await POST(
      makeRequest({
        ...validBody,
        messageId: 'research-report:rep-7',
        conversationId: 'conv-1',
        subject: { kind: 'research-report', id: 'rep-7' },
      }),
    );

    expect(res.status).toBe(200);
    const params = mockNeonQuery.mock.calls[0]?.[1] as unknown[];
    expect(JSON.parse(params[7] as string)).toEqual({
      source: 'mobile',
      category: 'harmful',
      subject: { kind: 'research-report', id: 'rep-7' },
    });
  });

  it.each(CONTENT_REPORT_SUBJECT_KINDS.map((kind) => [kind]))(
    'accepts the shared subject kind %s that every app files reports with',
    async (kind) => {
      const res = await POST(makeRequest({ ...validBody, subject: { kind, id: 'subject-1' } }));

      expect(res.status).toBe(200);
    },
  );

  it('accepts a report from an older app that sends no subject', async () => {
    const res = await POST(makeRequest(validBody));

    expect(res.status).toBe(200);
    const params = mockNeonQuery.mock.calls[0]?.[1] as unknown[];
    expect(JSON.parse(params[7] as string)).not.toHaveProperty('subject');
  });

  it.each([
    [{ subject: { kind: 'podcast', id: 'x' } }],
    [{ subject: { kind: 'artifact', id: '' } }],
    [{ subject: { kind: 'artifact', id: '   ' } }],
    [{ subject: { kind: 'artifact' } }],
    [{ subject: { kind: 'artifact', id: 'a'.repeat(201) } }],
    [{ subject: { kind: 'artifact', id: 'a', extra: true } }],
    [{ subject: 'artifact:a' }],
  ])('400s on a malformed subject: %o', async (extra) => {
    const res = await POST(makeRequest({ ...validBody, ...extra }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('400s on a user note over 2000 characters', async () => {
    mockOptionalUser.mockResolvedValue({ userId: 'user-1' });

    const res = await POST(makeRequest({ ...validBody, userNote: 'x'.repeat(2001) }));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });
});

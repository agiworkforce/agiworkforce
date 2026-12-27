import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { ManagedCloudPublishedArtifactPublishResponseSchema } from '@agiworkforce/cloud-contracts';

type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CorsModule = typeof import('@/lib/cors');
type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type OrgEntitlementsModule = typeof import('@/lib/services/org-entitlements');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');

type ScanModule0 = typeof import('@/lib/server/neon-db');
type ScanModule1 = typeof import('@/lib/services/organization-policy-gate');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  txQuery: vi.fn(),
  transaction: vi.fn(),
  execute: vi.fn(async (..._args: unknown[]) => undefined),
  csrf: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  rateLimit: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  scopedDb: vi.fn(async (..._args: unknown[]) => ({
    db: {
      query: (...args: unknown[]) => mocks.query(...args),
      execute: (...args: unknown[]) => mocks.execute(...args),
      transaction: (...args: unknown[]) => mocks.transaction(...args),
    },
    userId: 'user-1',
    organizationId: null as string | null,
  })),
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  canShareArtifacts: vi.fn(async (..._args: unknown[]) => true),
  secretMode: vi.fn(
    async (
      ..._args: unknown[]
    ): Promise<{ mode: 'warn' | 'redact' | 'block'; organizationId: string | null }> => ({
      mode: 'warn',
      organizationId: null,
    }),
  ),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: (...a: unknown[]) => mocks.csrf(...a),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: (...a: unknown[]) => mocks.rateLimit(...a),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: (...a: unknown[]) => mocks.scopedDb(...a),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  return {
    ...(await importOriginal<ScanModule0>()),
    getNeonDb: () => createDatabaseAdapterFake(),
  };
});
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: (...a: unknown[]) => mocks.recordAuditEvent(...a),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  resolveSecretHandlingPolicy: (...a: unknown[]) => mocks.secretMode(...a),
}));

vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<OrgEntitlementsModule>()),
  organizationCanShareArtifacts: (...a: unknown[]) => mocks.canShareArtifacts(...a),
}));

vi.mock('@/lib/managed-compute-gate', async (importOriginal) => {
  const actual = await importOriginal<ManagedComputeGateModule>();
  return {
    ...actual,
    buildExternalSharingGateResponse: vi.fn(actual.buildExternalSharingGateResponse),
  };
});

const { POST, GET } = await import('./route');
const { buildExternalSharingGateResponse } = await import('@/lib/managed-compute-gate');

const TOKEN = 'aaaaaaaaaaaaaaaaaaaaaaaa';

function isInsert(sql: unknown): boolean {
  return String(sql).includes('insert into public.published_artifacts');
}

function insertCall(): [string, unknown[]] {
  const call = mocks.txQuery.mock.calls.find(([sql]) => isInsert(sql));
  if (!call) throw new Error('the publish route never issued the insert');
  return call as [string, unknown[]];
}

function publishRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'row-1',
    token: TOKEN,
    user_id: 'user-1',
    artifact_id: 'artifact-1',
    conversation_id: null,
    title: 'Dashboard',
    kind: 'html',
    language: null,
    content: '<h1>hi</h1>',
    created_at: '2026-08-01T00:00:00.000Z',
    updated_at: '2026-08-02T00:00:00.000Z',
    ...overrides,
  };
}

function postRequest(body: unknown) {
  return new NextRequest('https://agiworkforce.com/api/artifacts/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  artifactId: 'artifact-1',
  title: 'Dashboard',
  kind: 'html',
  content: '<h1>hi</h1>',
};

function scopedDatabase() {
  return {
    query: (...args: unknown[]) => mocks.query(...args),
    execute: (...args: unknown[]) => mocks.execute(...args),
    transaction: (...args: unknown[]) => mocks.transaction(...args),
  };
}

beforeEach(() => {
  mocks.query.mockReset();
  mocks.query.mockResolvedValue([]);
  mocks.txQuery.mockReset();
  mocks.txQuery.mockImplementation(routeVersionQueries({}));
  mocks.transaction.mockReset();
  mocks.transaction.mockImplementation(async (callback) => callback({ query: mocks.txQuery }));
});

afterEach(() => {
  expect(
    mocks.query.mock.calls.some(([sql]) => /^\s*(insert|update|delete)\b/i.test(String(sql))),
  ).toBe(false);
  expect(mocks.execute).not.toHaveBeenCalled();
});

describe('POST /api/artifacts/publish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.csrf.mockResolvedValue(null);
    mocks.rateLimit.mockResolvedValue(null);
    mocks.secretMode.mockResolvedValue({ mode: 'warn', organizationId: null });
    mocks.query.mockResolvedValue([publishRow()]);
    mocks.scopedDb.mockResolvedValue({
      db: scopedDatabase(),
      userId: 'user-1',
      organizationId: null,
    });
  });

  it('asks the workspace the published conversation is stored under, not only the selected one', async () => {
    const storedOrganizationId = '22222222-2222-4222-8222-222222222222';
    const conversationId = '44444444-4444-4444-8444-444444444444';
    mocks.query.mockImplementation(async (sql: string) =>
      String(sql).includes('web_conversations') && String(sql).includes('union all')
        ? [{ organization_id: storedOrganizationId }]
        : [publishRow()],
    );
    vi.mocked(buildExternalSharingGateResponse).mockResolvedValueOnce(
      NextResponse.json({ error: { code: 'external_sharing_disabled' } }, { status: 403 }),
    );

    const response = await POST(postRequest({ ...VALID_BODY, conversationId }));

    expect(response.status).toBe(403);
    expect(buildExternalSharingGateResponse).toHaveBeenCalledWith('user-1', expect.anything(), [
      storedOrganizationId,
    ]);
    const lookup = mocks.query.mock.calls.find(([sql]) => String(sql).includes('union all'));
    expect(lookup?.[1]).toEqual(['user-1', 'artifact-1', conversationId]);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('takes the chat of a Library file when the publisher names none', async () => {
    const artifactId = '33333333-3333-4333-8333-333333333333';
    const conversationId = '44444444-4444-4444-8444-444444444444';
    let found = true;
    const versions = routeVersionQueries({});
    mocks.txQuery.mockImplementation(async (sql: unknown, params: unknown[]) =>
      isInsert(sql) ? [publishRow({ artifact_id: artifactId })] : versions(sql, params),
    );
    mocks.query.mockImplementation(async (sql: string) => {
      if (String(sql).includes('from public.media_assets'))
        return found ? [{ id: conversationId }] : [];
      return [publishRow()];
    });
    expect((await POST(postRequest({ ...VALID_BODY, artifactId }))).status).toBe(201);
    expect(insertCall()[1]).toContain(conversationId);
    const [sql, params] = mocks.query.mock.calls.find(([text]) =>
      String(text).includes('from public.media_assets'),
    ) as [string, unknown[]];
    expect(sql).toContain('deleted_at is null');
    expect(sql).toContain('chat.organization_id is not distinct from $3::uuid');
    expect(params).toEqual([artifactId, 'user-1', null]);

    found = false;
    mocks.txQuery.mockClear();
    expect((await POST(postRequest({ ...VALID_BODY, artifactId }))).status).toBe(201);
    expect(insertCall()[1]).not.toContain(conversationId);
  });

  it('returns a public URL and the token for a valid publish', async () => {
    const response = await POST(postRequest(VALID_BODY));
    expect(response.status).toBe(201);

    const body = await response.json();
    expect(ManagedCloudPublishedArtifactPublishResponseSchema.parse(body).artifactId).toBe(
      'artifact-1',
    );
    expect(body.token).toBe(TOKEN);
    expect(body.shareUrl).toContain(`/shared-artifact/${TOKEN}`);
    expect(body.sandboxed).toBe(true);
    expect(body.version).toBe(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('redacts a secret found in the artifact content before it is stored', async () => {
    const stripeKey = `sk_live_${'a'.repeat(30)}`;
    await POST(
      postRequest({ ...VALID_BODY, content: `<script>const key='${stripeKey}'</script>` }),
    );

    const call = mocks.txQuery.mock.calls.find(([sql]) =>
      String(sql).includes('insert into public.published_artifacts'),
    );
    const params = call![1] as unknown[];
    const storedContent = String(params[7]);
    expect(storedContent).not.toContain(stripeKey);
    expect(storedContent).toContain('[REDACTED]');
  });

  it('records an audit event naming the pattern without the secret value', async () => {
    const stripeKey = `sk_live_${'a'.repeat(30)}`;
    await POST(postRequest({ ...VALID_BODY, content: `key='${stripeKey}'` }));

    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(2);
    const event = mocks.recordAuditEvent.mock.calls[0]![0] as {
      eventType: string;
      detail: Record<string, unknown>;
    };
    expect(event.eventType).toBe('secret_detected');
    expect(event.detail['status']).toBe('redacted');
    expect(JSON.stringify(event)).not.toContain(stripeKey);
  });

  it('audits clean publication using server identity without content or link credentials', async () => {
    const request = postRequest(VALID_BODY);
    await POST(request);
    expect(mocks.recordAuditEvent).toHaveBeenCalledExactlyOnceWith({
      userId: 'user-1',
      organizationId: null,
      eventType: 'share_link_updated',
      request,
      detail: {
        resourceType: 'published_artifact',
        resourceId: 'row-1',
        status: 'published',
      },
    });
    expect(mocks.secretMode).not.toHaveBeenCalled();
  });

  it('refuses the publish when the workspace policy blocks secrets', async () => {
    mocks.secretMode.mockResolvedValue({ mode: 'block', organizationId: 'org-1' });
    const stripeKey = `sk_live_${'a'.repeat(30)}`;

    const response = await POST(postRequest({ ...VALID_BODY, content: `key='${stripeKey}'` }));

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    const event = mocks.recordAuditEvent.mock.calls[0]![0] as {
      eventType: string;
      organizationId: string | null;
      outcome: string;
    };
    expect(event.eventType).toBe('dlp_content_blocked');
    expect(event.outcome).toBe('denied');
    expect(event.organizationId).toBe('org-1');
  });

  it('refuses the publish when the workspace policy cannot be read', async () => {
    mocks.secretMode.mockRejectedValue(new Error('policy store unreachable'));
    const stripeKey = `sk_live_${'a'.repeat(30)}`;

    const response = await POST(postRequest({ ...VALID_BODY, content: `key='${stripeKey}'` }));

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('redacts rather than warns, because a published link is world readable', async () => {
    const stripeKey = `sk_live_${'a'.repeat(30)}`;
    await POST(postRequest({ ...VALID_BODY, content: `key='${stripeKey}'` }));

    expect(mocks.secretMode).toHaveBeenCalled();
    const [, params] = insertCall();
    expect(String(params[7])).not.toContain(stripeKey);
    const event = mocks.recordAuditEvent.mock.calls[0]![0] as { detail: Record<string, unknown> };
    expect(event.detail['status']).toBe('redacted');
  });

  it('refuses a cross-site publish before writing anything', async () => {
    mocks.csrf.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));
    const response = await POST(postRequest(VALID_BODY));
    expect(response.status).toBe(403);
    expect(mocks.scopedDb).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('honours the rate limit before authenticating', async () => {
    mocks.rateLimit.mockResolvedValue(NextResponse.json({ error: 'slow down' }, { status: 429 }));
    const response = await POST(postRequest(VALID_BODY));
    expect(response.status).toBe(429);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects kinds that have no safe public renderer', async () => {
    for (const kind of ['pdf', 'image', 'spreadsheet', 'presentation', 'email']) {
      const response = await POST(postRequest({ ...VALID_BODY, kind }));
      expect(response.status).toBe(400);
    }
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects a body that is not JSON', async () => {
    const request = new NextRequest('https://agiworkforce.com/api/artifacts/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not json',
    });
    expect((await POST(request)).status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rejects a conversationId that is not a uuid', async () => {
    const response = await POST(postRequest({ ...VALID_BODY, conversationId: 'not-a-uuid' }));
    expect(response.status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('binds the authenticated user id into the write', async () => {
    await POST(postRequest(VALID_BODY));
    const [, params] = insertCall();
    expect(params[1]).toBe('user-1');
  });

  it('answers 403, not 500, when the conversation belongs to somebody else', async () => {
    mocks.txQuery.mockImplementation(routeVersionQueries({ ownedConversations: 0 }));

    const response = await POST(
      postRequest({ ...VALID_BODY, conversationId: '11111111-1111-4111-8111-111111111111' }),
    );

    expect(response.status).toBe(403);
    expect(mocks.txQuery.mock.calls.some(([sql]) => isInsert(sql))).toBe(false);
  });

  it('publishes when the conversation is the callers own', async () => {
    mocks.txQuery.mockImplementation(routeVersionQueries({ ownedConversations: 1 }));

    const response = await POST(
      postRequest({ ...VALID_BODY, conversationId: '11111111-1111-4111-8111-111111111111' }),
    );

    expect(response.status).toBe(201);
  });

  it('refuses a publish past the per-user cap with an actionable 409', async () => {
    const { MAX_PUBLISHED_PER_USER } = await import('@/lib/services/published-artifact-service');
    mocks.txQuery.mockImplementation(
      routeVersionQueries({ publishedCount: MAX_PUBLISHED_PER_USER }),
    );

    const response = await POST(postRequest(VALID_BODY));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: expect.stringContaining('Unpublish one') },
    });
    expect(mocks.txQuery.mock.calls.some(([sql]) => isInsert(sql))).toBe(false);
  });

  it('propagates a 401 from the auth boundary instead of publishing anonymously', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.scopedDb.mockRejectedValue(createError.unauthorized());
    const response = await POST(postRequest(VALID_BODY));
    expect(response.status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('republishes an existing page over the cap without changing its URL', async () => {
    const { MAX_PUBLISHED_PER_USER } = await import('@/lib/services/published-artifact-service');
    mocks.txQuery.mockImplementation(
      routeVersionQueries({
        publishedCount: MAX_PUBLISHED_PER_USER + 1,
        existingRows: [{ id: 'row-1', user_id: 'user-1', artifact_id: 'artifact-1' }],
      }),
    );

    const response = await POST(postRequest(VALID_BODY));

    expect(response.status).toBe(201);
    expect((await response.json()).token).toBe(TOKEN);
    expect(
      mocks.txQuery.mock.calls.some(([sql]) => String(sql).includes('as published_count')),
    ).toBe(false);
  });

  it('does not return success until the transaction commit promise resolves', async () => {
    let reachCommit!: () => void;
    const reachedCommit = new Promise<void>((resolve) => {
      reachCommit = resolve;
    });
    let finishCommit!: () => void;
    const commit = new Promise<void>((resolve) => {
      finishCommit = resolve;
    });
    mocks.transaction.mockImplementation(async (callback) => {
      const result = await callback({ query: mocks.txQuery });
      reachCommit();
      await commit;
      return result;
    });
    let settled = false;
    const response = POST(postRequest(VALID_BODY)).then((result) => {
      settled = true;
      return result;
    });
    await reachedCommit;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
    expect(
      mocks.txQuery.mock.calls.filter(([sql]) =>
        String(sql).includes('insert into public.published_artifact_versions'),
      ),
    ).toHaveLength(1);
    finishCommit();
    expect((await response).status).toBe(201);
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  }, 1_000);

  it('surfaces an uncertain commit rejection without retrying or claiming rollback', async () => {
    mocks.transaction.mockImplementation(async (callback) => {
      await callback({ query: mocks.txQuery });
      throw new Error('commit outcome unknown');
    });

    const response = await POST(postRequest(VALID_BODY));

    expect(response.status).toBe(500);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.txQuery.mock.calls.filter(([sql]) => isInsert(sql))).toHaveLength(1);
  });
});

describe('GET /api/artifacts/publish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue(null);
    mocks.scopedDb.mockResolvedValue({
      db: scopedDatabase(),
      userId: 'user-1',
      organizationId: null,
    });
  });

  it('lists the callers own published artifacts with usable links', async () => {
    mocks.query.mockResolvedValue([
      {
        token: TOKEN,
        artifact_id: 'artifact-1',
        title: 'Dashboard',
        kind: 'html',
        language: null,
        content_chars: 2048,
        created_at: '2026-08-01T00:00:00.000Z',
        updated_at: '2026-08-02T00:00:00.000Z',
      },
    ]);

    const response = await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));
    const body = await response.json();

    expect(body.artifacts).toHaveLength(1);
    expect(body.artifacts[0]).toMatchObject({
      token: TOKEN,
      title: 'Dashboard',
      contentChars: 2048,
      sandboxed: true,
    });
    expect(body.artifacts[0].shareUrl).toContain(`/shared-artifact/${TOKEN}`);
  });

  it('carries the source conversation and live version a Sites row links to', async () => {
    mocks.query.mockResolvedValue([
      {
        token: TOKEN,
        artifact_id: 'artifact-1',
        conversation_id: '11111111-1111-4111-8111-111111111111',
        title: 'Dashboard',
        kind: 'react',
        language: null,
        content_chars: 10,
        version: '3',
        visibility: 'organization',
        created_at: '2026-08-01T00:00:00.000Z',
        updated_at: '2026-08-02T00:00:00.000Z',
      },
    ]);

    const response = await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));
    const [entry] = (await response.json()).artifacts;

    expect(entry).toMatchObject({
      conversationId: '11111111-1111-4111-8111-111111111111',
      version: 3,
      visibility: 'organization',
    });
  });

  it("scopes the list to the caller, so another user's sites never appear", async () => {
    mocks.scopedDb.mockResolvedValue({
      db: scopedDatabase(),
      userId: 'user-2',
      organizationId: null,
    });
    mocks.query.mockResolvedValue([]);

    await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));

    const [sql, params] = mocks.query.mock.calls[0]!;
    expect(sql).toContain('where user_id = $1');
    expect(params).toEqual(['user-2', 201]);
  });

  it('answers 401 to a signed-out caller without reading anything', async () => {
    const { createError } = await import('@/lib/errors');
    mocks.scopedDb.mockRejectedValue(createError.unauthorized());

    const response = await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));

    expect(response.status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('never returns the published bodies', async () => {
    mocks.query.mockResolvedValue([]);
    await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));
    const [sql] = mocks.query.mock.calls[0]!;
    expect(sql).not.toMatch(/select[\s\S]*\bcontent,/);
  });

  it('returns an empty list rather than failing when nothing is published', async () => {
    mocks.query.mockResolvedValue([]);
    const response = await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));
    expect(response.status).toBe(200);
    expect((await response.json()).artifacts).toEqual([]);
  });

  it('fails instead of claiming publishing is unconfigured when the list read errors', async () => {
    mocks.query.mockRejectedValue(
      Object.assign(new Error('relation published_artifacts does not exist'), { code: '42P01' }),
    );

    const response = await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));
    expect(response.status).toBe(500);
  });
});

function versionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ver-1',
    version: 1,
    title: 'Dashboard',
    kind: 'html',
    language: null,
    content: '<h1>v1</h1>',
    created_at: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

function routeVersionQueries(handlers: {
  newest?: unknown[];
  insertedVersion?: unknown[];
  ownedConversations?: number;
  publishedCount?: number;
  existingRows?: unknown[];
}) {
  return async (sql: unknown, params: unknown[]) => {
    const text = String(sql);
    if (text.includes('insert into public.published_artifact_versions')) {
      return handlers.insertedVersion ?? [{ version: params[2] }];
    }
    if (text.includes('from public.published_artifact_versions')) return handlers.newest ?? [];
    if (isInsert(sql)) {
      return [
        publishRow({ title: params[4], kind: params[5], language: params[6], content: params[7] }),
      ];
    }
    if (text.includes('update public.published_artifacts')) {
      return [{ id: params[0], user_id: params[2], version: params[1] }];
    }
    if (text.includes("current_setting('transaction_isolation')")) {
      return [{ isolation: 'read committed' }];
    }
    if (text.includes('pg_advisory_xact_lock')) return [{ locked: true }];
    if (text.includes('from public.published_artifacts') && text.includes('for update')) {
      return handlers.existingRows ?? [];
    }
    if (text.includes('as published_count')) {
      return [{ published_count: handlers.publishedCount ?? 0 }];
    }
    if (text.includes('as owned_conversations')) {
      return [
        {
          owned_conversations: handlers.ownedConversations ?? 1,
        },
      ];
    }
    throw new Error(`Unexpected transaction query: ${text}`);
  };
}

describe('published artifact version history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.csrf.mockResolvedValue(null);
    mocks.rateLimit.mockResolvedValue(null);
    mocks.secretMode.mockResolvedValue({ mode: 'warn', organizationId: null });
    mocks.scopedDb.mockResolvedValue({
      db: scopedDatabase(),
      userId: 'user-1',
      organizationId: null,
    });
  });

  it('publishing twice records each version, chained to the one before it', async () => {
    mocks.txQuery.mockImplementation(
      routeVersionQueries({ newest: [], insertedVersion: [{ version: 1 }] }),
    );
    const first = await POST(postRequest(VALID_BODY));
    expect((await first.json()).version).toBe(1);

    mocks.txQuery.mockImplementation(
      routeVersionQueries({
        newest: [versionRow()],
        insertedVersion: [{ version: 2 }],
        existingRows: [{ id: 'row-1', user_id: 'user-1', artifact_id: 'artifact-1' }],
      }),
    );
    const second = await POST(postRequest({ ...VALID_BODY, content: '<h1>v2</h1>' }));
    expect((await second.json()).version).toBe(2);

    const [, params] = mocks.txQuery.mock.calls
      .filter(([sql]) => String(sql).includes('insert into public.published_artifact_versions'))
      .at(-1) as [string, unknown[]];
    expect(params[2]).toBe(2);
    expect(params[7]).toBe('ver-1');
  });

  it('does not append a version when the republish says the same thing', async () => {
    mocks.txQuery.mockImplementation(
      routeVersionQueries({
        newest: [versionRow({ version: 4 })],
        existingRows: [{ id: 'row-1', user_id: 'user-1', artifact_id: 'artifact-1' }],
      }),
    );
    const response = await POST(postRequest({ ...VALID_BODY, content: '<h1>v1</h1>' }));

    expect((await response.json()).version).toBe(4);
    expect(
      mocks.txQuery.mock.calls.some(([sql]) =>
        String(sql).includes('insert into public.published_artifact_versions'),
      ),
    ).toBe(false);
  });
});

describe('POST /api/artifacts/publish workspace audience', () => {
  const ORG = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.csrf.mockResolvedValue(null);
    mocks.rateLimit.mockResolvedValue(null);
    mocks.secretMode.mockResolvedValue({ mode: 'warn', organizationId: null });
    mocks.query.mockImplementation(async (sql: unknown) =>
      String(sql).includes('organization_members') ? [{ member_count: 7 }] : [publishRow()],
    );
    mocks.scopedDb.mockResolvedValue({
      db: scopedDatabase(),
      userId: 'user-1',
      organizationId: ORG,
    });
  });

  it('offers the workspace when its plan includes workspace sharing', async () => {
    mocks.canShareArtifacts.mockResolvedValue(true);

    const response = await POST(postRequest(VALID_BODY));

    expect(response.status).toBe(201);
    expect((await response.json()).workspace).toEqual({ memberCount: 7 });
    expect(mocks.canShareArtifacts).toHaveBeenCalledWith(ORG);
  });

  it('looks for the chat of a Library file in the workspace that is open', async () => {
    const artifactId = '33333333-3333-4333-8333-333333333333';
    await POST(postRequest({ ...VALID_BODY, artifactId }));

    const [, params] = mocks.query.mock.calls.find(([sql]) =>
      String(sql).includes('from public.media_assets'),
    ) as [string, unknown[]];
    expect(params).toEqual([artifactId, 'user-1', ORG]);
  });

  it('withholds the workspace option when its plan does not include workspace sharing', async () => {
    mocks.canShareArtifacts.mockResolvedValue(false);

    const response = await POST(postRequest(VALID_BODY));

    expect(response.status).toBe(201);
    expect((await response.json()).workspace).toBeNull();
    expect(
      mocks.query.mock.calls.some(([sql]) => String(sql).includes('organization_members')),
    ).toBe(false);
  });

  // UNRUN: enrichment failure must precede any publication transaction.
  it('fails its workspace read before starting the publication transaction', async () => {
    mocks.canShareArtifacts.mockResolvedValue(true);
    let transactionCompleted = false;
    mocks.transaction.mockImplementation(async (callback) => {
      const result = await callback({ query: mocks.txQuery });
      transactionCompleted = true;
      return result;
    });
    mocks.query.mockImplementation(async (sql: unknown) => {
      if (String(sql).includes('organization_members')) {
        expect(transactionCompleted).toBe(false);
        throw new Error('workspace summary unavailable');
      }
      return [];
    });

    const response = await POST(postRequest(VALID_BODY));

    expect(response.status).toBe(500);
    expect(transactionCompleted).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});

// UNRUN: owner inventory HTTP pagination fixtures.
describe('GET published artifact page validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue(null);
    mocks.scopedDb.mockResolvedValue({
      db: scopedDatabase(),
      userId: 'user-1',
      organizationId: null,
    });
    mocks.query.mockResolvedValue([]);
  });

  it.each([
    'limit=0',
    'limit=201',
    'limit=1.5',
    'limit=NaN',
    'limit=1&limit=2',
    'cursor=',
    'cursor=x&cursor=y',
  ])('rejects invalid page query before any publication read: %s', async (query) => {
    const response = await GET(
      new NextRequest(`https://agiworkforce.com/api/artifacts/publish?${query}`),
    );
    expect(response.status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('adds explicit exhaustion metadata while retaining legacy keys', async () => {
    const response = await GET(new NextRequest('https://agiworkforce.com/api/artifacts/publish'));
    expect(await response.json()).toEqual({
      artifacts: [],
      workspace: null,
      pageInfo: { nextCursor: null },
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('returns a continuation for the last displayed row and follows it without anchor lookup', async () => {
    const first = {
      ...publishRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
      content_chars: 10,
      cursor_created_at: '2026-11-07T12:34:56.123456Z',
    };
    mocks.query.mockResolvedValueOnce([
      first,
      { ...first, id: '99999999-9999-4999-8999-999999999999' },
    ]);
    const response = await GET(
      new NextRequest('https://agiworkforce.com/api/artifacts/publish?limit=1'),
    );
    const body = await response.json();
    expect(body.artifacts).toHaveLength(1);
    expect(body.artifacts[0]).not.toHaveProperty('content');
    const cursor = body.pageInfo.nextCursor;
    expect(typeof cursor).toBe('string');
    const next = await GET(
      new NextRequest(`https://agiworkforce.com/api/artifacts/publish?limit=1&cursor=${cursor}`),
    );
    expect((await next.json()).pageInfo).toEqual({ nextCursor: null });
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.query.mock.calls[1]![1]).toEqual(['user-1', 2, first.cursor_created_at, first.id]);
  });
});

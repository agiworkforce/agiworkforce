type OriginalObjectStorageModule = typeof import('@/lib/server/object-storage');
type OriginalPolicyGateModule = typeof import('@/lib/services/organization-policy-gate');
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';

const {
  mockGetClerkAuthUser,
  mockNeonQuery,
  mockGetPrivateObject,
  mockDeletePrivateObject,
  mockDeleteObject,
  mockCopyPrivateObjectIfUnchanged,
  mockPutPrivateObject,
  mockSecretHandling,
} = vi.hoisted(() => ({
  mockGetClerkAuthUser: vi.fn(),
  mockNeonQuery: vi.fn(),
  mockGetPrivateObject: vi.fn(),
  mockDeletePrivateObject: vi.fn(),
  mockDeleteObject: vi.fn(),
  mockCopyPrivateObjectIfUnchanged: vi.fn(),
  mockPutPrivateObject: vi.fn(async () => ({ key: 'sealed' })),
  mockSecretHandling: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: (...args: unknown[]) => mockNeonQuery(...args),
      execute: vi.fn().mockResolvedValue(1),
      transaction: vi.fn((fn: (db: unknown) => unknown) =>
        fn({
          query: (...args: unknown[]) => mockNeonQuery(...args),
          execute: vi.fn().mockResolvedValue(1),
        }),
      ),
    },
    userId: (await mockGetClerkAuthUser()).userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<OriginalPolicyGateModule>()),
  resolveSecretHandlingPolicy: mockSecretHandling,
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn(async () => ({ plan_tier: 'premium' })) },
}));
vi.mock('@/lib/server/object-storage', async (importOriginal) => ({
  ...(await importOriginal<OriginalObjectStorageModule>()),
  createPrivateObjectWriter: () => ({ target: 'fixture-private', put: mockPutPrivateObject }),
  createObjectCleanupPlan: () => ({
    targets: { private: 'fixture-private', 'legacy-public': 'fixture-public' },
    remove: async ({
      name,
      location,
      objectKey,
    }: {
      name: string;
      location: string;
      objectKey: string;
    }) => {
      if (name === 'private' && location === 'fixture-private')
        await mockDeletePrivateObject(objectKey);
      else if (name === 'legacy-public' && location === 'fixture-public')
        await mockDeleteObject(objectKey);
      else throw new Error('Unexpected pinned cleanup target');
    },
  }),
  copyPrivateObjectIfUnchanged: mockCopyPrivateObjectIfUnchanged,
  putPrivateObject: mockPutPrivateObject,
  getBoundedObject: vi.fn(),
  getBoundedPrivateObject: mockGetPrivateObject,
  StoredObjectTooLargeError: class StoredObjectTooLargeError extends Error {},
  deleteObject: mockDeleteObject,
  deletePrivateObject: mockDeletePrivateObject,
  isObjectStorageConfigured: () => true,
  isPrivateObjectStorageConfigured: () => true,
  objectKeyFromStorageUri: (value: string) => value,
}));

import { POST } from '@/app/api/projects/[id]/knowledge-files/route';

const PROJECT_ID = 'proj-1';
const STORAGE_URI = `knowledge-files/projects/${PROJECT_ID}/notes-1234.txt`;
const SEALED_URI = `knowledge-files/projects/${PROJECT_ID}/sealed/notes-1234.txt`;
const INSERT_SQL_FRAGMENT = 'insert into project_knowledge_files';

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function wireDatabase(): void {
  mockNeonQuery.mockImplementation(async (sql: string) => {
    const text = String(sql);
    if (
      text.includes('from user_projects') &&
      !text.includes(INSERT_SQL_FRAGMENT) &&
      !text.includes('checksum_sha256 = $2')
    ) {
      return [{ id: PROJECT_ID }];
    }
    if (text.includes('count(*)')) return [{ count: 0 }];
    if (text.includes('coalesce(sum(k.byte_count)')) return [{ total: 0 }];
    if (text.includes(INSERT_SQL_FRAGMENT)) {
      return [
        {
          id: 'file-1',
          project_id: PROJECT_ID,
          file_name: 'notes.txt',
          mime_type: 'text/plain',
          byte_count: 5,
          checksum_sha256: 'x',
          source_surface: 'web',
          added_by_user_id: 'user-abc',
          added_at: '2026-08-09T00:00:00Z',
          storage_uri: STORAGE_URI,
        },
      ];
    }
    return [];
  });
}

function post(
  bytes: Buffer,
  mimeType: string,
  fileName: string,
  etag: string | null = '"etag-1"',
): Promise<Response> {
  mockGetPrivateObject.mockResolvedValue({
    data: bytes,
    contentType: mimeType,
    ...(etag === null ? {} : { etag }),
  });
  const request = new NextRequest(`http://localhost/api/projects/${PROJECT_ID}/knowledge-files`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileName,
      mimeType,
      byteCount: bytes.byteLength,
      checksumSha256: sha256(bytes),
      sourceSurface: 'web',
      storageUri: STORAGE_URI,
    }),
  });
  return POST(request, { params: Promise.resolve({ id: PROJECT_ID }) }) as Promise<Response>;
}

function insertWasAttempted(): boolean {
  return mockNeonQuery.mock.calls.some((call) => String(call[0]).includes(INSERT_SQL_FRAGMENT));
}

describe('POST /api/projects/[id]/knowledge-files, content inspection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-abc' });
    mockDeletePrivateObject.mockResolvedValue(undefined);
    mockDeleteObject.mockResolvedValue(undefined);
    mockCopyPrivateObjectIfUnchanged.mockResolvedValue(true);
    wireDatabase();
  });

  it('registers a benign text source under the sealed key and drops the writable one', async () => {
    const res = await post(Buffer.from('hello', 'utf8'), 'text/plain', 'notes.txt');

    expect(res.status).toBe(201);
    expect(insertWasAttempted()).toBe(true);
    expect(mockPutPrivateObject).toHaveBeenCalledWith({
      key: SEALED_URI,
      data: Buffer.from('hello', 'utf8'),
      contentType: 'text/plain',
      contentLength: 5,
    });
    expect(mockCopyPrivateObjectIfUnchanged).not.toHaveBeenCalled();
    const insertCall = mockNeonQuery.mock.calls.find((call) =>
      String(call[0]).includes(INSERT_SQL_FRAGMENT),
    );
    expect(insertCall?.[1]).toContain(SEALED_URI);
    expect(insertCall?.[1]).toContain(JSON.stringify({ private: 'fixture-private' }));
    expect(insertCall?.[1]).not.toContain(STORAGE_URI);
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_URI);
  });

  it('refuses a missing entity tag with 400 and does not register it', async () => {
    const res = await post(Buffer.from('hello', 'utf8'), 'text/plain', 'notes.txt', null);
    const json = (await res.json()) as { error?: { message?: string } };

    expect(res.status).toBe(400);
    expect(json.error?.message).toMatch(/changed during its safety check/i);
    expect(insertWasAttempted()).toBe(false);
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_URI);
  });

  it('rejects an ELF executable disguised as a text source and purges the object', async () => {
    const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(64, 0x41)]);

    const res = await post(elf, 'text/plain', 'notes.txt');

    expect(res.status).toBe(400);
    const json = (await res.json()) as { error?: { message?: string } };
    expect(json.error?.message).toBe("This file failed a safety check, so it wasn't added.");
    expect(insertWasAttempted()).toBe(false);
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_URI);
  });

  it('rejects a ZIP polyglot declared as a PNG image', async () => {
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64, 0x41)]);

    const res = await post(zip, 'image/png', 'chart.png');

    expect(res.status).toBe(400);
    expect(insertWasAttempted()).toBe(false);
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_URI);
  });

  it('rejects a PDF that embeds JavaScript', async () => {
    const pdf = Buffer.from(
      '%PDF-1.7\n1 0 obj\n<< /OpenAction << /JavaScript (app.alert(1)) >>',
      'utf8',
    );

    const res = await post(pdf, 'application/pdf', 'invoice.pdf');

    expect(res.status).toBe(400);
    expect(insertWasAttempted()).toBe(false);
    expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_URI);
  });

  it.each([
    ['block', 400],
    ['redact', 201],
    ['warn', 201],
  ] as const)(
    'holds a source with a possible secret to the workspace policy: %s',
    async (mode, status) => {
      mockSecretHandling.mockResolvedValue({ mode, organizationId: 'org-1' });

      const res = await post(
        Buffer.from('value = "Xk7pQ2vLm9RtZa4YbW3CnH8sJfE6dU1gOiPy5N0qBx"\n', 'utf8'),
        'text/plain',
        'notes.txt',
      );

      expect(res.status).toBe(status);
      expect(mockSecretHandling).toHaveBeenCalledWith(expect.anything(), 'user-abc');
      expect(insertWasAttempted()).toBe(status === 201);
      expect(mockDeletePrivateObject).toHaveBeenCalledWith(STORAGE_URI);
      if (status === 400) {
        const json = (await res.json()) as { error?: { message?: string } };
        expect(json.error?.message).toMatch(
          /This looks like it has an API key or token in it, so it wasn['’]t sent\. Remove it and try again\./,
        );
        expect(mockPutPrivateObject).not.toHaveBeenCalled();
      }
    },
  );

  // Each of these holds something a detector reports and nobody would call a key.
  const digest = (name: string) => createHash('sha512').update(name).digest('base64');
  const picture =
    Buffer.from('89504e470d0a1a0a0000000d', 'hex').toString('base64') + digest('picture');
  const ORDINARY_FILES: Array<[string, string, string]> = [
    [
      'pnpm-lock.yaml',
      'text/yaml',
      `packages:\n  a@1.0.0:\n    resolution: {integrity: sha512-${digest('a')}}\n`,
    ],
    [
      'Cargo.lock',
      'text/plain',
      `[[package]]\nname = "a"\nsource = "git+https://example.com/a?rev=${digest('b')
        .replace(/[^a-zA-Z0-9]/gu, '')
        .slice(0, 41)}"\nchecksum = "${createHash('sha256').update('b').digest('hex')}"\n`,
    ],
    [
      'CHANGELOG.md',
      'text/markdown',
      '- See [the notes](https://example.com/risk-management-and-internal-control-for-every-team)\n',
    ],
    [
      'login.ts',
      'text/plain',
      "const body = { password:form.password.value };\nconst header = 'Bearer replace_me_with_your_token';\n",
    ],
    ['guide.md', 'text/markdown', `# Guide\n![chart](data:image/png;base64,${picture})\n`],
    [
      'orders.csv',
      'text/csv',
      'order,customer,total\n4111111111111111,123-45-6789,12.50\n4012888888881881,987-65-4321,8.00\n',
    ],
  ];

  it.each(ORDINARY_FILES)(
    'keeps %s in a workspace that redacts, and not in one that blocks',
    async (fileName, mimeType, text) => {
      const statuses: number[] = [];
      for (const mode of ['redact', 'block'] as const) {
        mockSecretHandling.mockResolvedValue({ mode, organizationId: 'org-1' });
        statuses.push((await post(Buffer.from(text, 'utf8'), mimeType, fileName)).status);
      }

      expect(statuses).toEqual([201, 400]);
    },
  );

  const dense = 'Ab1Cd2Ef3Gh4Ij5Kl6Mn7Op8Qr9St0Uv';
  it.each([
    ['a provider key', `key = sk-${dense}${dense}`],
    ['a provider key after an escaped line end', `print("\\nsk-${dense}${dense}")`],
    ['a test key', `sk_test_${dense}`],
    ['a chat token', `token: ${'xoxb'}-${dense}`],
    ['a package registry token', `${'npm'}_${dense}`],
    ['a code host token', `${'glpat'}-${dense}`],
    ['a signed token', `eyJ${dense}.${dense}.${dense}`],
    ['a private key', `-----BEGIN ${'PRIVATE'} KEY-----\nMIIE\n-----END ${'PRIVATE'} KEY-----`],
  ])('refuses %s in a workspace that redacts', async (_what, text) => {
    mockSecretHandling.mockResolvedValue({ mode: 'redact', organizationId: 'org-1' });

    const res = await post(Buffer.from(`${text}\n`, 'utf8'), 'text/plain', 'notes.txt');

    expect(res.status).toBe(400);
    expect(insertWasAttempted()).toBe(false);
  });

  it('refuses a source with a possible secret when the policy cannot be read', async () => {
    mockSecretHandling.mockRejectedValue(new Error('no answer'));

    const res = await post(Buffer.from(`v = "${dense}${dense}"\n`), 'text/plain', 'notes.txt');

    expect(res.status).toBe(400);
  });

  it('never leaks which detector fired', async () => {
    const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46]), Buffer.alloc(64, 0x41)]);
    const res = await post(elf, 'text/plain', 'notes.txt');
    const body = await res.text();

    expect(body).not.toMatch(/ELF/i);
    expect(body).not.toMatch(/executable/i);
    expect(body).not.toMatch(/type_confusion/);
  });
});

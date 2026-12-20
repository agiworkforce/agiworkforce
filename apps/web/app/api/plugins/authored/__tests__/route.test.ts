// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { csrfMock, rateLimitMock, userScopedDbMock, storeOwnedPluginSourceMock } = vi.hoisted(
  () => ({
    csrfMock: vi.fn(),
    rateLimitMock: vi.fn(),
    userScopedDbMock: vi.fn(),
    storeOwnedPluginSourceMock: vi.fn(),
  }),
);

const { featureGateMock, pluginPolicyMock } = vi.hoisted(() => ({
  featureGateMock: vi.fn(async (..._args: unknown[]): Promise<Response | null> => null),
  pluginPolicyMock: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: csrfMock }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: rateLimitMock }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: userScopedDbMock }));
vi.mock('@/lib/services/plugin-owned-source-service', () => ({
  storeOwnedPluginSource: storeOwnedPluginSourceMock,
  findOwnedPluginEntryByKey: async () => null,
}));
vi.mock('@/lib/managed-compute-gate', () => ({
  buildWorkspaceFeatureGateResponse: (...args: unknown[]) => featureGateMock(...args),
}));
vi.mock('@/lib/services/connector-policy-gate', () => ({
  connectableConnectorIdsForUser: vi.fn(),
  evaluateConnectorAuthorizationStart: vi.fn(),
  evaluateConnectorPolicyForUser: vi.fn(),
  evaluatePluginPolicyForUser: pluginPolicyMock,
}));

import { NextRequest, NextResponse } from 'next/server';
import { parseSkillFile } from '@/features/plugins/server/directory/skill-files';
import { hashSkillContent } from '@agiworkforce/skills';
import {
  USER_SKILL_AUTHORING_ENV_VAR,
  USER_SKILL_AUTHORING_OFF,
} from '@/lib/services/user-skill-authoring';
import { POST } from '../route';

const USER_ID = 'user-1';
const AUTHORED_URL = 'http://localhost/api/plugins/authored';
const DB = { query: vi.fn(), execute: vi.fn(), transaction: vi.fn() };

const INSTALLATION = {
  id: 'installation-1',
  entryId: 'entry-1',
  sourceId: 'source-1',
  pluginKey: 'release-notes',
  installedVersion: '0.0.0',
  enabled: true,
  enabledSkills: ['draft-release-notes'],
  customExamplePrompts: null,
  installedAt: '2026-09-07T00:00:00.000Z',
  updatedAt: '2026-09-07T00:00:00.000Z',
};

function draft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'Release notes',
    description: 'Turns a changelog into release notes',
    skills: [
      {
        name: 'draft-release-notes',
        description: 'Draft release notes from a changelog',
        body: 'Read the changelog and write the notes.',
      },
    ],
    ...overrides,
  };
}

function authoredRequest(body: unknown): NextRequest {
  return new NextRequest(AUTHORED_URL, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  featureGateMock.mockResolvedValue(null);
  process.env[USER_SKILL_AUTHORING_ENV_VAR] = '1';
  csrfMock.mockResolvedValue(null);
  rateLimitMock.mockResolvedValue(null);
  userScopedDbMock.mockResolvedValue({ db: DB, userId: USER_ID, organizationId: null });
  pluginPolicyMock.mockResolvedValue({
    allowed: true,
    code: 'ungoverned',
    reason: '',
    organizationId: null,
  });
  storeOwnedPluginSourceMock.mockResolvedValue([
    {
      entryId: 'entry-1',
      pluginKey: 'release-notes',
      name: 'Release notes',
      skills: ['draft-release-notes'],
      installation: INSTALLATION,
    },
  ]);
});

afterEach(() => {
  delete process.env[USER_SKILL_AUTHORING_ENV_VAR];
});

describe('POST /api/plugins/authored', () => {
  it('refuses a request that fails the csrf gate before touching the database', async () => {
    csrfMock.mockResolvedValue(NextResponse.json({ error: 'csrf' }, { status: 403 }));
    const response = await POST(authoredRequest(draft()));
    expect(response.status).toBe(403);
    expect(userScopedDbMock).not.toHaveBeenCalled();
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('returns the rate limiter response and writes nothing', async () => {
    rateLimitMock.mockResolvedValue(NextResponse.json({ error: 'slow down' }, { status: 429 }));
    const response = await POST(authoredRequest(draft()));
    expect(response.status).toBe(429);
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('rate limits on the same bucket the sibling install routes use', async () => {
    await POST(authoredRequest(draft()));
    expect(rateLimitMock).toHaveBeenCalledWith(
      expect.anything(),
      'plugin-installation-write',
      `user:${USER_ID}`,
    );
  });

  it.each([
    ['no name', draft({ name: '' })],
    ['no description', draft({ description: '' })],
    ['no skills', draft({ skills: [] })],
    ['an unknown field', { ...draft(), colour: 'blue' }],
    ['a skill with no body', draft({ skills: [{ name: 'a', description: 'a', body: '' }] })],
  ])('refuses a draft with %s', async (_label, body) => {
    const response = await POST(authoredRequest(body));
    expect(response.status).toBe(400);
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('refuses a name that cannot become a plugin identifier', async () => {
    const response = await POST(authoredRequest(draft({ name: '!!!' })));
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: expect.stringContaining('cannot be used as a plugin identifier') },
    });
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('refuses a skill name the slash menu could not address', async () => {
    const response = await POST(
      authoredRequest(draft({ skills: [{ name: 'Not A Slug', description: 'a', body: 'b' }] })),
    );
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: expect.stringContaining('lowercase letters, numbers and hyphens') },
    });
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('refuses two skills claiming the same name', async () => {
    const response = await POST(
      authoredRequest(
        draft({
          skills: [
            { name: 'same', description: 'first', body: 'one' },
            { name: 'same', description: 'second', body: 'two' },
          ],
        }),
      ),
    );
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: 'Each skill in a plugin needs its own name.' },
    });
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('refuses a description longer than the entries table accepts', async () => {
    const response = await POST(authoredRequest(draft({ description: 'x'.repeat(2_001) })));
    expect(response.status).toBe(422);
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('refuses with not found, and stores nothing, when skill authoring is switched off', async () => {
    process.env[USER_SKILL_AUTHORING_ENV_VAR] = USER_SKILL_AUTHORING_OFF;

    const response = await POST(authoredRequest(draft()));

    expect(response.status).toBe(404);
    expect(featureGateMock).not.toHaveBeenCalled();
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('returns the workspace skills gate refusal that plain installs do not check, and stores nothing', async () => {
    featureGateMock.mockImplementation(async (_userId, _request, feature) =>
      feature === 'skills'
        ? NextResponse.json({ error: { code: 'feature_disabled' } }, { status: 403 })
        : null,
    );

    const response = await POST(authoredRequest(draft()));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'feature_disabled' } });
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('refuses a plugin the workspace policy does not permit, and stores nothing', async () => {
    pluginPolicyMock.mockResolvedValue({
      allowed: false,
      code: 'blocked',
      reason: 'Your workspace does not allow this plugin.',
      organizationId: 'org-1',
    });

    const response = await POST(authoredRequest(draft()));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: 'PLUGIN_NOT_PERMITTED',
        message: 'Your workspace does not allow this plugin.',
      },
    });
    expect(pluginPolicyMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER_ID, pluginKey: 'release-notes' }),
    );
    expect(storeOwnedPluginSourceMock).not.toHaveBeenCalled();
  });

  it('stores the draft as an authored plugin against the caller scoped handle', async () => {
    const response = await POST(authoredRequest(draft()));
    expect(response.status).toBe(201);
    expect(storeOwnedPluginSourceMock).toHaveBeenCalledWith(DB, USER_ID, {
      kind: 'authored',
      sourceName: 'Release notes',
      plugins: [
        {
          key: 'release-notes',
          name: 'Release notes',
          description: 'Turns a changelog into release notes',
          version: '0.0.0',
          skills: [
            {
              name: 'draft-release-notes',
              path: 'skills/draft-release-notes/SKILL.md',
              content: expect.stringContaining('name: draft-release-notes'),
            },
          ],
          dependencies: [],
        },
      ],
      allowlist: [],
      installAlongside: expect.any(Function),
    });
  });

  it('writes a SKILL.md the read path can parse back', async () => {
    await POST(authoredRequest(draft()));
    const stored = storeOwnedPluginSourceMock.mock.calls[0]![2] as {
      plugins: Array<{ skills: Array<{ path: string; content: string }> }>;
    };
    const file = stored.plugins[0]!.skills[0]!;
    expect(parseSkillFile(file.path, file.content)).toEqual({
      name: 'draft-release-notes',
      description: 'Draft release notes from a changelog',
      body: 'Read the changelog and write the notes.',
      path: 'skills/draft-release-notes/SKILL.md',
      frontmatter: {
        name: 'draft-release-notes',
        description: 'Draft release notes from a changelog',
      },
      contentHash: hashSkillContent(Buffer.from(file.content, 'utf8')),
    });
  });

  it('reports a failed store as a server error, not disabled installs', async () => {
    storeOwnedPluginSourceMock.mockRejectedValue(new Error('connection terminated'));
    const response = await POST(authoredRequest(draft()));
    expect(response.status).toBe(500);
  });
});

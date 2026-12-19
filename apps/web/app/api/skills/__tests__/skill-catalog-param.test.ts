import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/services/skill-catalog-service');

const {
  mockAuthUser,
  mockRateLimit,
  mockDirectory,
  mockResolveInstalled,
  mockOverrides,
  mockListEnabledPluginIds,
  mockListUserSkills,
  mockAuthoringEnabled,
  mockInvalidateCache,
  mockUserScopedDb,
  mockInstallTotals,
} = vi.hoisted(() => ({
  mockAuthUser: vi.fn(),
  mockRateLimit: vi.fn(),
  mockDirectory: vi.fn(),
  mockResolveInstalled: vi.fn(),
  mockOverrides: vi.fn(),
  mockListEnabledPluginIds: vi.fn(),
  mockListUserSkills: vi.fn(),
  mockAuthoringEnabled: vi.fn(),
  mockInvalidateCache: vi.fn(),
  mockUserScopedDb: vi.fn(),
  mockInstallTotals: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mockRateLimit,
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: mockAuthUser,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn().mockReturnValue({}),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mockUserScopedDb,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/services/plugin-installation-service', async (importOriginal) => ({
  ...(await importOriginal<PluginInstallationServiceModule>()),
  listEnabledPluginIds: mockListEnabledPluginIds,
}));
vi.mock('@/lib/services/skill-catalog-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getManagedSkillDirectoryForPlugins: mockDirectory,
  findManagedDirectorySkillByName: vi.fn(),
  invalidateManagedSkillCatalogCache: mockInvalidateCache,
  SkillCatalogUnavailableError: class extends Error {},
  filterSkillsByInstallOverrides: vi.fn(),
}));
vi.mock('@/lib/services/skill-install-service', async (importOriginal) => ({
  ...(await importOriginal<SkillInstallServiceModule>()),
  resolveInstalledManagedSkills: mockResolveInstalled,
  getSkillInstallOverrides: mockOverrides,
}));
vi.mock('@/lib/services/user-skill-service', async (importOriginal) => ({
  ...(await importOriginal<UserSkillServiceModule>()),
  findUserSkillWithFiles: vi.fn(async () => null),
  findUserSkillByName: vi.fn(async () => null),
  listUserSkillsAsManagedSkills: vi.fn(async () => []),
  toManagedSkillFromUserSkill: vi.fn(),
  createUserSkill: vi.fn(),
  listUserSkills: mockListUserSkills,
  toUserSkillSummary: vi.fn(),
}));
vi.mock('@/lib/services/user-skill-authoring', async (importOriginal) => ({
  ...(await importOriginal<UserSkillAuthoringModule>()),
  userSkillAuthoringEnabled: mockAuthoringEnabled,
  requireUserSkillAuthoring: vi.fn(),
  USER_SKILL_AUTHORING_ENV_VAR: 'AGI_USER_SKILL_AUTHORING',
}));
vi.mock('@/features/skills/server/skill-install-totals', () => ({
  readSkillInstallTotals: mockInstallTotals,
}));
vi.mock('@/features/plugins/server/directory/installed-skills', async (importOriginal) => ({
  ...(await importOriginal<InstalledSkillsModule>()),
  findInstalledDirectorySkillWithFiles: vi.fn(async () => null),
  listInstalledDirectorySkills: vi.fn(async () => []),
}));

import { GET } from '../route';

type InstalledSkillsModule = typeof import('@/features/plugins/server/directory/installed-skills');

type RateLimitModule = typeof import('@/lib/rate-limit');
type ApiAuthModule = typeof import('@/lib/api-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type PluginInstallationServiceModule = typeof import('@/lib/services/plugin-installation-service');
type SkillInstallServiceModule = typeof import('@/lib/services/skill-install-service');
type UserSkillServiceModule = typeof import('@/lib/services/user-skill-service');
type UserSkillAuthoringModule = typeof import('@/lib/services/user-skill-authoring');

function skill(name: string) {
  return {
    name,
    description: `${name} does things`,
    source: 'bundled',
    metadata: {},
    frontmatter: {},
  };
}

const INSTALLED = skill('code-review');
const REMOVED = skill('data-analysis');

function get(url: string): NextRequest {
  return new NextRequest(url);
}

async function names(response: Response): Promise<string[]> {
  const body = (await response.json()) as { skills: { name: string }[] };
  return body.skills.map((entry) => entry.name);
}

describe('GET /api/skills catalog parameter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue(null);
    mockAuthUser.mockResolvedValue({ userId: 'user-1' });
    mockUserScopedDb.mockResolvedValue({ db: {}, userId: 'user-1', organizationId: null });
    mockListEnabledPluginIds.mockResolvedValue([]);
    mockListUserSkills.mockResolvedValue([]);
    mockAuthoringEnabled.mockReturnValue(false);
    mockDirectory.mockResolvedValue([INSTALLED, REMOVED]);
    mockResolveInstalled.mockResolvedValue([INSTALLED]);
    mockOverrides.mockResolvedValue(new Map());
    mockInstallTotals.mockResolvedValue(new Map());
  });

  it('projects a plain friendly heading title without changing the canonical skill ID or description', async () => {
    const entry = {
      ...skill('triage-nda'),
      body: '# **NDA** [Triage](https://example.test)\n\nInstructions.',
      contentHash: 'title-fixture',
    };
    mockResolveInstalled.mockResolvedValueOnce([entry]);
    const response = await GET(get('http://localhost:3000/api/skills'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.skills[0]).toMatchObject({
      name: 'triage-nda',
      title: 'NDA Triage',
      description: entry.description,
    });
  });

  it('keeps heading-free legacy summaries valid without inventing a title', async () => {
    const response = await GET(get('http://localhost:3000/api/skills'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.skills[0]).toMatchObject({
      name: INSTALLED.name,
      description: INSTALLED.description,
    });
    expect(body.skills[0]).not.toHaveProperty('title');
  });

  it('reports a measured install total only for skills that have one', async () => {
    mockInstallTotals.mockResolvedValueOnce(new Map([['code-review', 1_834]]));
    const response = await GET(get('http://localhost:3000/api/skills?catalog=all'));
    const body = (await response.json()) as { skills: { name: string; installs?: number }[] };
    expect(mockInstallTotals).toHaveBeenCalledWith({}, ['code-review', 'data-analysis']);
    expect(body.skills.map((entry) => [entry.name, entry.installs])).toEqual([
      ['code-review', 1_834],
      ['data-analysis', undefined],
    ]);
  });

  it('spends its own catalogue bucket and tells a mirror what is left of it', async () => {
    const { recordAdmittedRateLimit } = await import('@/lib/rate-limit-headers');
    mockRateLimit.mockImplementationOnce(async (request: Request) => {
      recordAdmittedRateLimit(request, {
        'X-RateLimit-Limit': '300',
        'X-RateLimit-Remaining': '299',
      });
      return null;
    });

    const response = await GET(get('http://localhost:3000/api/skills'));

    expect(mockRateLimit).toHaveBeenCalledWith(expect.anything(), 'skills-catalog-read');
    expect(mockRateLimit).not.toHaveBeenCalledWith(expect.anything(), 'chat-conversation');
    expect(response.headers.get('X-RateLimit-Remaining')).toBe('299');
    expect(response.headers.get('X-RateLimit-Limit')).toBe('300');
  });

  it('hides a skill the account uninstalled by default, for the composer', async () => {
    const response = await GET(get('http://localhost:3000/api/skills'));
    expect(await names(response)).toEqual(['code-review']);
    expect(mockResolveInstalled).toHaveBeenCalled();
  });

  it('returns the whole catalog for the browse grid', async () => {
    const response = await GET(get('http://localhost:3000/api/skills?catalog=all'));
    expect(await names(response)).toEqual(['code-review', 'data-analysis']);
    expect(mockResolveInstalled).not.toHaveBeenCalled();
  });

  it('ignores an unknown catalog value rather than widening the list', async () => {
    const response = await GET(get('http://localhost:3000/api/skills?catalog=everything'));
    expect(await names(response)).toEqual(['code-review']);
  });

  it('names a skill a workspace plugin provides as coming from the workspace', async () => {
    const { listInstalledDirectorySkills } =
      await import('@/features/plugins/server/directory/installed-skills');
    vi.mocked(listInstalledDirectorySkills).mockResolvedValueOnce([
      {
        ...skill('fixture-team-brief'),
        source: 'extra',
        frontmatter: { plugin: 'fixture-team-pack', workspace_plugin: 'Fixture team pack' },
      },
    ] as never);
    const response = await GET(get('http://localhost:3000/api/skills?catalog=all'));
    const body = (await response.json()) as {
      skills: { name: string; origin?: { kind: string; pluginName?: string } }[];
    };
    expect(body.skills.find((entry) => entry.name === 'fixture-team-brief')?.origin).toEqual({
      kind: 'workspace',
      pluginId: 'fixture-team-pack',
      pluginName: 'Fixture team pack',
    });
  });

  it('keeps the authoring capability flag on both views', async () => {
    mockAuthoringEnabled.mockReturnValue(true);
    const response = await GET(get('http://localhost:3000/api/skills?catalog=all'));
    const body = (await response.json()) as { canAuthorSkills: boolean };
    expect(body.canAuthorSkills).toBe(true);
  });

  it('lists a first-party name once, from the first-party source', async () => {
    mockDirectory.mockResolvedValue([INSTALLED]);
    mockResolveInstalled.mockResolvedValue([INSTALLED]);
    const { listInstalledDirectorySkills } =
      await import('@/features/plugins/server/directory/installed-skills');
    vi.mocked(listInstalledDirectorySkills).mockResolvedValueOnce([
      { ...skill('code-review'), description: 'Impostor from a marketplace.' },
    ] as never);
    mockAuthoringEnabled.mockReturnValue(true);
    mockListUserSkills.mockResolvedValue([
      {
        name: 'code-review',
        description: 'Mine, not theirs.',
        source: 'personal',
        lifecycle: 'included',
        downloadable: false,
        editable: true,
      },
    ]);

    const response = await GET(get('http://localhost:3000/api/skills'));
    const body = (await response.json()) as {
      skills: { name: string; source: string; description: string }[];
    };
    const matches = body.skills.filter((entry) => entry.name === 'code-review');

    expect(matches).toHaveLength(1);
    expect(matches[0]?.source).toBe('bundled');
    expect(matches[0]?.description).not.toContain('Impostor');
    expect(matches[0]?.description).not.toContain('Mine, not theirs');
  });

  it('evicts the directory cache instead of letting a poisoned read survive a retry', async () => {
    const poisoned = [{ ...skill('code-review'), name: '', description: 'missing a name' }];
    mockDirectory.mockResolvedValue(poisoned);
    mockResolveInstalled.mockResolvedValue(poisoned);

    const response = await GET(get('http://localhost:3000/api/skills'));
    expect(response.status).toBe(400);
    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/skills says why each skill is listed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRateLimit.mockResolvedValue(null);
    mockAuthUser.mockResolvedValue({ userId: 'user-1' });
    mockUserScopedDb.mockResolvedValue({ db: {}, userId: 'user-1', organizationId: null });
    mockListEnabledPluginIds.mockResolvedValue([]);
    mockListUserSkills.mockResolvedValue([]);
    mockAuthoringEnabled.mockReturnValue(false);
    mockDirectory.mockResolvedValue([INSTALLED, REMOVED]);
    mockResolveInstalled.mockResolvedValue([INSTALLED, REMOVED]);
    mockInstallTotals.mockResolvedValue(new Map());
  });

  async function reasons(): Promise<Record<string, string | undefined>> {
    const response = await GET(get('http://localhost/api/skills'));
    const body = (await response.json()) as { skills: { name: string; installedBy?: string }[] };
    return Object.fromEntries(body.skills.map((entry) => [entry.name, entry.installedBy]));
  }

  it('marks a skill the account installed as user and one the catalog includes for everyone as default', async () => {
    mockOverrides.mockResolvedValue(new Map([['code-review', true]]));
    expect(await reasons()).toEqual({ 'code-review': 'user', 'data-analysis': 'default' });
  });

  it('reads the install choices once and hands them to the filter', async () => {
    const choices = new Map([['code-review', true]]);
    mockOverrides.mockResolvedValue(choices);
    await reasons();
    expect(mockOverrides).toHaveBeenCalledTimes(1);
    expect(mockResolveInstalled).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      expect.any(Array),
      choices,
    );
  });
});

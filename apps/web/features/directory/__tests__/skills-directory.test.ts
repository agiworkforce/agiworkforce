import type { ManagedSkillSummary } from '@agiworkforce/cloud-contracts';
import { matchesDirectorySearch, sortDirectoryEntries } from '@agiworkforce/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchInstalledSkillNames,
  fetchSkillCatalog,
  fetchSkillDetail,
  fetchSkillFileContent,
  installSkill,
  isAuthoredSkill,
  skillPublisher,
  removeSkill,
  toSkillEntry,
  toSkillManageRows,
  toSkillSection,
  uninstallSkill,
} from '../services/skills-directory';

const CSRF = 'token-1';

afterEach(() => {
  vi.unstubAllGlobals();
});

function skill(patch: Partial<ManagedSkillSummary> = {}): ManagedSkillSummary {
  return {
    name: 'canvas-design',
    description: 'Create visual art',
    source: 'bundled',
    lifecycle: 'included',
    downloadable: true,
    ...patch,
  };
}

function jsonOnce(body: unknown) {
  return vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) });
}

describe('skillPublisher', () => {
  it('names the account for skills the user authored', () => {
    expect(skillPublisher('personal')).toBe('Yours');
    expect(skillPublisher('project')).toBe('Yours');
    expect(skillPublisher('workspace')).toBe('Yours');
  });

  it('names the managed layer, a plugin, and falls back to the product', () => {
    expect(skillPublisher('managed-local')).toBe('Managed');
    expect(skillPublisher('bundled')).toBe('Made by AGI');
    expect(skillPublisher('extra')).toBe('From a plugin');
  });
});

describe('skill entry editability', () => {
  it('marks only skills the account authored as editable', () => {
    expect(toSkillEntry(skill({ editable: true }), new Set()).editable).toBe(true);
    expect(toSkillEntry(skill(), new Set()).editable).toBeUndefined();
  });
});

describe('toSkillEntry', () => {
  it('renders a bundled skill under its readable name under the AGI source', () => {
    const entry = toSkillEntry(skill(), new Set(['canvas-design']));
    expect(entry).toMatchObject({
      id: 'canvas-design',
      name: 'Canvas design',
      slashName: false,
      publisher: 'Made by AGI',
      sourceId: 'agi',
      installed: true,
      facets: { lifecycle: ['included'], status: ['installed'] },
    });
  });

  it('marks a managed skill the account uninstalled', () => {
    const entry = toSkillEntry(skill(), new Set());
    expect(entry.installed).toBe(false);
    expect(entry.facets?.['status']).toEqual(['not-installed']);
  });

  it('treats an authored skill as installed without an install record', () => {
    expect(isAuthoredSkill(skill({ source: 'personal' }))).toBe(true);
    const entry = toSkillEntry(skill({ name: 'mine', source: 'personal' }), new Set());
    expect(entry.sourceId).toBe('yours');
    expect(entry.installed).toBe(true);
  });

  it('offers no install control for a draft, which can never be executed', () => {
    const entry = toSkillEntry(skill({ name: 'later', lifecycle: 'draft' }), new Set(['later']));
    expect(entry.installed).toBe(false);
    expect(entry.installable).toBe(false);
    expect(entry.statusLabel).toBe('Coming later');
  });

  it('never invents an updated date', () => {
    const entry = toSkillEntry(skill(), new Set());
    expect(entry.updatedAt).toBeUndefined();
  });
});

describe('skill title and summary', () => {
  const MODEL_FACING =
    'When the user wants to plan, design, or implement an A/B test or experiment. Use when they mention variants.';

  it('names a titled skill by its title and describes it in one line for a person', () => {
    const entry = toSkillEntry(
      skill({ name: 'ab-testing', title: 'A/B testing', description: MODEL_FACING }),
      new Set(),
    );
    expect(entry.id).toBe('ab-testing');
    expect(entry.name).toBe('A/B testing');
    expect(entry.slashName).toBe(false);
    expect(entry.description).toBe(
      'Helps you plan, design, or implement an A/B test or experiment.',
    );
    expect(entry.description).not.toMatch(/^When the user/);
  });

  it('reads a title from the slug for a skill whose text has none, and still summarises it', () => {
    const entry = toSkillEntry(
      skill({ name: 'customer-escalation', description: MODEL_FACING }),
      new Set(),
    );
    expect(entry.id).toBe('customer-escalation');
    expect(entry.name).toBe('Customer escalation');
    expect(entry.slashName).toBe(false);
    expect(entry.description).not.toMatch(/^When the user/);
  });

  it('reads the title after a double hyphen in the heading', () => {
    const entry = toSkillEntry(
      skill({ name: 'triage-nda', title: '/triage-nda -- NDA Pre-Screening' }),
      new Set(),
    );
    expect(entry.name).toBe('NDA Pre-Screening');
    expect(entry.slashName).toBe(false);
  });

  it('is found by the title, by the command name, and by the summary', () => {
    const entry = toSkillEntry(
      skill({
        name: 'review-contract',
        title: '/review-contract -- Contract Review',
        description: 'When the user wants a contract checked.',
      }),
      new Set(),
    );
    for (const query of ['contract review', 'review-contract', 'contract checked']) {
      expect(matchesDirectorySearch(entry, query), query).toBe(true);
    }
  });

  it('keeps the whole description searchable though the card shows one sentence', () => {
    const entry = toSkillEntry(
      skill({
        name: 'ab-testing',
        title: 'A/B testing',
        description:
          'Plan an experiment. Covers split tests, hypotheses and sample size. Use when the user asks for a split test.',
      }),
      new Set(),
    );
    expect(entry.description).not.toContain('sample size');
    expect(matchesDirectorySearch(entry, 'sample size')).toBe(true);
    expect(matchesDirectorySearch(entry, 'hypotheses')).toBe(true);
  });

  it('names the detail header with the title and summary too', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ files: [], file: { content: '' }, body: '' }),
      }),
    );
    const detail = await fetchSkillDetail(
      'ab-testing',
      [
        skill({
          name: 'ab-testing',
          title: 'A/B testing',
          description: 'When the user wants to plan an A/B test.',
        }),
      ],
      new Set(),
    );
    expect(detail).toMatchObject({
      id: 'ab-testing',
      name: 'A/B testing',
      description: 'Helps you plan an A/B test.',
    });
  });

  it('sorts titled and untitled skills together by the title a person reads', () => {
    const names = sortDirectoryEntries(
      [
        toSkillEntry(skill({ name: 'ticket-triage' }), new Set()),
        toSkillEntry(skill({ name: 'ab-testing', title: 'A/B testing' }), new Set()),
        toSkillEntry(skill({ name: 'customer-escalation' }), new Set()),
        toSkillEntry(
          skill({ name: 'review-contract', title: '/review-contract -- Contract Review' }),
          new Set(),
        ),
      ],
      'name',
    ).map((entry) => entry.name);
    expect(names).toEqual([
      'A/B testing',
      'Contract Review',
      'Customer escalation',
      'Ticket triage',
    ]);
  });
});

describe('toSkillSection', () => {
  const installedAll = new Set(['canvas-design', 'mine', 'later']);

  it('hides the lifecycle filter when every skill shares one lifecycle', () => {
    expect(
      toSkillSection([skill()], installedAll).filterGroups?.map((group) => group.id),
    ).not.toContain('lifecycle');
  });

  it('offers the lifecycle filter once a draft skill exists', () => {
    const section = toSkillSection(
      [skill(), skill({ name: 'later', lifecycle: 'draft' })],
      installedAll,
    );
    expect(section.filterGroups?.map((group) => group.id)).toEqual(['lifecycle', 'status']);
  });

  it('offers the status filter once both install states exist', () => {
    const section = toSkillSection([skill(), skill({ name: 'later' })], new Set(['canvas-design']));
    expect(section.filterGroups?.map((group) => group.id)).toEqual(['status']);
  });

  it('declares skills installable now that install routes exist', () => {
    expect(toSkillSection([skill()], installedAll).installable).toBe(true);
  });

  it('offers only the sorts the data supports', () => {
    expect(toSkillSection([skill()], installedAll).sortOptions).toEqual(['name']);
  });
});

describe('toSkillManageRows', () => {
  it('carries the saved date of a skill the account wrote and none for a built-in one', () => {
    const rows = toSkillManageRows(
      [
        skill({
          name: 'mine',
          source: 'personal',
          downloadable: false,
          editable: true,
          updatedAt: '2026-10-02T09:30:00.000Z',
        }),
        skill({ name: 'docx' }),
      ],
      new Set(['docx']),
    );
    expect(rows.find((row) => row.id === 'mine')?.updatedAt).toBe('2026-10-02T09:30:00.000Z');
    expect(rows.find((row) => row.id === 'docx')).not.toHaveProperty('updatedAt');
  });
});

describe('fetchSkillCatalog', () => {
  it('asks the route for the whole catalog, not the installed view', async () => {
    const fetchMock = jsonOnce({ skills: [skill(), skill({ name: 'other' })] });
    vi.stubGlobal('fetch', fetchMock);
    const catalog = await fetchSkillCatalog();
    expect(fetchMock).toHaveBeenCalledWith('/api/skills?catalog=all', { cache: 'no-store' });
    expect(catalog.map((entry) => entry.name)).toEqual(['canvas-design', 'other']);
  });

  it('reports a failed catalog rather than rendering an empty grid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(fetchSkillCatalog()).rejects.toThrow('skill catalog failed: 503');
  });

  it('rejects a response that does not match the contract', async () => {
    vi.stubGlobal('fetch', jsonOnce({ skills: [{ name: 'broken' }] }));
    await expect(fetchSkillCatalog()).rejects.toThrow('Invalid skills response');
  });
});

describe('install state requests', () => {
  it('reads the installed names', async () => {
    const fetchMock = jsonOnce({ installed: ['a', 'b'] });
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchInstalledSkillNames()).toEqual(new Set(['a', 'b']));
    expect(fetchMock).toHaveBeenCalledWith('/api/skills/installs', { cache: 'no-store' });
  });

  it('treats an unavailable install list as nothing installed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    expect(await fetchInstalledSkillNames()).toEqual(new Set());
  });

  it('posts an install with the csrf token', async () => {
    const fetchMock = jsonOnce({ installed: ['canvas-design'] });
    vi.stubGlobal('fetch', fetchMock);
    await installSkill('canvas-design', CSRF);
    expect(fetchMock).toHaveBeenCalledWith('/api/skills/installs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': CSRF },
      body: JSON.stringify({ name: 'canvas-design' }),
    });
  });

  it('deletes an authored skill through the skill route, not the install route', async () => {
    const fetchMock = jsonOnce({});
    vi.stubGlobal('fetch', fetchMock);
    await removeSkill(skill({ name: 'mine', source: 'personal' }), CSRF);
    expect(fetchMock).toHaveBeenCalledWith('/api/skills/mine', {
      method: 'DELETE',
      headers: { 'x-csrf-token': CSRF },
    });
  });

  it('removes a managed skill through the install route, which only uninstalls it', async () => {
    const fetchMock = jsonOnce({ installed: [] });
    vi.stubGlobal('fetch', fetchMock);
    await removeSkill(skill(), CSRF);
    expect(fetchMock).toHaveBeenCalledWith('/api/skills/installs/canvas-design', {
      method: 'DELETE',
      headers: { 'x-csrf-token': CSRF },
    });
  });

  it('reports a failed delete with its status rather than swallowing it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await expect(removeSkill(skill({ name: 'mine', source: 'personal' }), CSRF)).rejects.toThrow(
      /404/,
    );
  });

  it('deletes the named install with the csrf token', async () => {
    const fetchMock = jsonOnce({ installed: [] });
    vi.stubGlobal('fetch', fetchMock);
    await uninstallSkill('a/b', CSRF);
    expect(fetchMock).toHaveBeenCalledWith('/api/skills/installs/a%2Fb', {
      method: 'DELETE',
      headers: { 'x-csrf-token': CSRF },
    });
  });

  it('reports a rejected install rather than looking successful', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409 }));
    await expect(installSkill('owned', CSRF)).rejects.toThrow('skill install failed: 409');
    await expect(uninstallSkill('owned', CSRF)).rejects.toThrow('skill uninstall failed: 409');
  });
});

describe('fetchSkillFileContent', () => {
  it('encodes each path segment and returns the file text', async () => {
    const fetchMock = jsonOnce({ file: { path: 'a b/c.txt', content: 'hello' } });
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchSkillFileContent('canvas-design', 'a b/c.txt')).toBe('hello');
    expect(fetchMock).toHaveBeenCalledWith('/api/skills/canvas-design/files/a%20b/c.txt', {
      cache: 'no-store',
    });
  });

  it('reports a file the route refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 415 }));
    await expect(fetchSkillFileContent('canvas-design', 'x.png')).rejects.toThrow(
      'skill file failed: 415',
    );
  });
});

describe('fetchSkillDetail', () => {
  function stubDetail(files: { path: string }[] | null, body = '# Canvas') {
    const fetchMock = vi.fn().mockImplementation((path: string) => {
      if (path.endsWith('/files')) {
        return files === null
          ? Promise.resolve({ ok: false, status: 404 })
          : Promise.resolve({ ok: true, json: () => Promise.resolve({ files }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ body }) });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('lists the package files and loads only the entry file up front', async () => {
    stubDetail([{ path: 'SKILL.md' }, { path: 'fonts/Bold.ttf' }]);
    const detail = await fetchSkillDetail('canvas-design', [skill()], new Set(['canvas-design']));
    expect(detail?.files).toEqual([
      { path: 'SKILL.md', content: '# Canvas' },
      { path: 'fonts/Bold.ttf' },
    ]);
    expect(detail?.license).toBeUndefined();
    expect(detail?.installed).toBe(true);
    expect(typeof detail?.readFile).toBe('function');
  });

  it('names the license file when the package ships one', async () => {
    stubDetail([{ path: 'SKILL.md' }, { path: 'LICENSE.txt' }]);
    const detail = await fetchSkillDetail('canvas-design', [skill()], new Set());
    expect(detail?.license).toBe('Complete terms in LICENSE.txt');
  });

  it('falls back to a single entry file when the file route is unavailable', async () => {
    stubDetail(null);
    const detail = await fetchSkillDetail('canvas-design', [skill()], new Set());
    expect(detail?.files).toEqual([{ path: 'SKILL.md', content: '# Canvas' }]);
    expect(detail?.installed).toBe(false);
  });

  it('marks an authored skill editable', async () => {
    stubDetail([{ path: 'SKILL.md' }]);
    const detail = await fetchSkillDetail(
      'mine',
      [skill({ name: 'mine', source: 'personal', editable: true })],
      new Set(),
    );
    expect(detail?.editable).toBe(true);
    expect(detail?.installed).toBe(true);
  });

  it('returns null for a skill the catalog does not list', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchSkillDetail('missing', [skill()], new Set())).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when the body request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation((path: string) =>
          path.endsWith('/files')
            ? Promise.resolve({ ok: true, json: () => Promise.resolve({ files: [] }) })
            : Promise.resolve({ ok: false, status: 500 }),
        ),
    );
    await expect(fetchSkillDetail('canvas-design', [skill()], new Set())).rejects.toThrow(
      'skill detail failed: 500',
    );
  });
});

describe('measured skill installs', () => {
  it('carries a measured install count onto the entry and leaves it off otherwise', () => {
    expect(toSkillEntry(skill({ installs: 129_812 }), new Set()).installs).toBe(129_812);
    expect(toSkillEntry(skill(), new Set()).installs).toBeUndefined();
  });

  it('offers Most popular only when at least one skill has a measured count', () => {
    expect(toSkillSection([skill()], new Set()).sortOptions).toEqual(['name']);
    expect(
      toSkillSection([skill(), skill({ name: 'pdf', installs: 4 })], new Set()).sortOptions,
    ).toEqual(['popular', 'name']);
  });
});

import type { Skill } from '@agiworkforce/skills';
import { describe, expect, it } from 'vitest';

import { stageSkillFolder, type SandboxSeedFile } from '@/lib/e2b/skill-staging';
import { hasSkillPreflight } from '@/lib/e2b/skill-preflight';

import { findManagedSkillWithFiles, skillFolderMayEnterSandbox } from './skill-catalog-service';

function bundled(folder: string, source: Skill['source'] = 'bundled'): Skill {
  return {
    name: folder,
    description: `${folder} skill`,
    body: 'body',
    contentHash: `sha256:${'0'.repeat(64)}`,
    filePath: `/repo/.agents/skills/${folder}/SKILL.md`,
    source,
    metadata: {},
    frontmatter: {},
  };
}

describe('skillFolderMayEnterSandbox, against the real lock file', () => {
  it('lets a product skill folder into the sandbox', async () => {
    expect(await skillFolderMayEnterSandbox(bundled('spreadsheet-creation'))).toBe(true);
  });

  it('keeps a developer-only skill folder out of the sandbox', async () => {
    expect(await skillFolderMayEnterSandbox(bundled('vitest'))).toBe(false);
  });

  it('keeps out a bundled folder the lock file does not list', async () => {
    expect(await skillFolderMayEnterSandbox(bundled('not-a-listed-skill'))).toBe(false);
  });

  it('stages the real presentation-creation folder read-only at its stable path', async () => {
    const loaded = await findManagedSkillWithFiles('presentation-creation', null);
    expect(loaded).not.toBeNull();
    const queued: SandboxSeedFile[] = [];
    const note = await stageSkillFolder(loaded!, {
      codeExecutionOffered: true,
      mayEnterSandbox: await skillFolderMayEnterSandbox(loaded!.skill),
      queue: async (files) => {
        queued.push(...files);
      },
    });
    const root = '/home/user/.skills/presentation-creation';
    expect(note).toContain(`path="${root}"`);
    expect(queued.map((file) => file.path)).toContain(`${root}/scripts/deckkit.py`);
    expect(queued.every((file) => file.path.startsWith(`${root}/`))).toBe(true);
    expect(queued.every((file) => file.readOnlyRoot === root)).toBe(true);
    expect(queued.some((file) => file.path.endsWith('/SKILL.md'))).toBe(false);
  });

  it.each(['document-creation', 'pdf-creation', 'presentation-creation', 'spreadsheet-creation'])(
    'gives the %s skill a preflight the harness runs when it loads',
    async (name) => {
      const loaded = await findManagedSkillWithFiles(name, null);
      expect(loaded).not.toBeNull();
      expect(hasSkillPreflight(loaded!, await loaded!.access.listFiles(loaded!.skill))).toBe(true);
    },
  );

  it('lets the person’s own skill in, since it is not repository content', async () => {
    expect(await skillFolderMayEnterSandbox(bundled('vitest', 'personal'))).toBe(true);
  });
});

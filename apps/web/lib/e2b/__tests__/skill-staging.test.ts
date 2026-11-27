import { describe, expect, it, vi } from 'vitest';
import type { Skill, SkillFileInventoryEntry, SkillWithFileAccess } from '@agiworkforce/skills';

import {
  MAX_STAGED_SKILL_BYTES,
  MAX_STAGED_SKILL_FILES,
  stageSkillFolder,
  writeSandboxSeedFiles,
  type SandboxSeedFile,
} from '../skill-staging';
import type { E2BExecutor } from '../types';

const SKILL: Skill = {
  name: 'spreadsheet-creation',
  description: 'Build workbooks.',
  body: 'body',
  contentHash: `sha256:${'0'.repeat(64)}`,
  filePath: '/repo/.agents/skills/spreadsheet-creation/SKILL.md',
  source: 'bundled',
  metadata: {},
  frontmatter: {},
};
const DIRECTORY = '/home/user/.skills/spreadsheet-creation';
const FONT_BYTES = Uint8Array.from([0, 1, 0, 0, 0, 255]);

function loadedSkill(files: Record<string, string | Uint8Array>): SkillWithFileAccess {
  const listed: SkillFileInventoryEntry[] = Object.entries(files).map(([path, content]) => ({
    path,
    size: typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength,
  }));
  return {
    skill: SKILL,
    access: {
      listFiles: async () => listed,
      readFile: async (_skill, path) => {
        const content = files[path];
        return typeof content === 'string'
          ? { ok: true, path, content }
          : { ok: false, reason: content ? 'binary' : 'not_found' };
      },
      readFileBytes: async (_skill, path) => {
        const content = files[path];
        if (content === undefined) return { ok: false, reason: 'not_found' };
        return {
          ok: true,
          path,
          bytes: typeof content === 'string' ? new TextEncoder().encode(content) : content,
        };
      },
    },
  };
}

async function stage(
  loaded: SkillWithFileAccess,
  overrides: Partial<Parameters<typeof stageSkillFolder>[1]> = {},
) {
  const queued: SandboxSeedFile[] = [];
  const note = await stageSkillFolder(loaded, {
    codeExecutionOffered: true,
    mayEnterSandbox: true,
    queue: async (files) => {
      queued.push(...files);
    },
    ...overrides,
  });
  return { note, queued };
}

describe('stageSkillFolder', () => {
  it('copies scripts, references and binary assets to the stable skill path', async () => {
    const { note, queued } = await stage(
      loadedSkill({
        'scripts/recalc.py': 'print("ok")',
        'references/charts.md': '# Charts',
        'assets/font.ttf': FONT_BYTES,
      }),
    );
    expect(queued.map((file) => file.path)).toEqual([
      `${DIRECTORY}/scripts/recalc.py`,
      `${DIRECTORY}/references/charts.md`,
      `${DIRECTORY}/assets/font.ttf`,
    ]);
    expect(
      queued.every((file) => file.encoding === 'base64' && file.readOnlyRoot === DIRECTORY),
    ).toBe(true);
    expect(Buffer.from(queued[2]!.content, 'base64')).toEqual(Buffer.from(FONT_BYTES));
    expect(note).toContain(`path="${DIRECTORY}"`);
    expect(note).toContain('read-only');
  });

  it('holds back paths that escape, hidden files and secret-bearing files', async () => {
    const { note, queued } = await stage(
      loadedSkill({
        '../outside.py': 'x',
        'scripts/../../etc.py': 'x',
        '/abs.py': 'x',
        '.env': 'TOKEN=1',
        'config/.hidden': 'x',
        'keys/server.pem': 'x',
        'scripts/leak.py': `KEY = "${'AKIA'}IOSFODNN7EXAMPLE"`,
        'scripts/ok.py': 'print(1)',
      }),
    );
    expect(queued.map((file) => file.path)).toEqual([`${DIRECTORY}/scripts/ok.py`]);
    for (const held of ['../outside.py', '.env', 'keys/server.pem', 'scripts/leak.py']) {
      expect(note).toContain(held);
    }
  });

  it('refuses the whole folder when it holds too many files', async () => {
    const files = Object.fromEntries(
      Array.from({ length: MAX_STAGED_SKILL_FILES }, (_, index) => [`refs/${index}.md`, 'x']),
    );
    const { note, queued } = await stage(loadedSkill({ ...files, 'scripts/run.py': 'x' }));
    expect(queued).toEqual([]);
    expect(note).toContain('unavailable="true"');
  });

  it('refuses the whole folder when it is larger than the cap', async () => {
    const half = 'x'.repeat(MAX_STAGED_SKILL_BYTES / 2 + 1);
    const { note, queued } = await stage(
      loadedSkill({ 'a.md': half, 'b.md': half, 'scripts/run.py': 'x' }),
    );
    expect(queued).toEqual([]);
    expect(note).toContain('was not copied');
  });

  it('copies nothing, and so starts no sandbox, for a skill with references but no scripts', async () => {
    const { note, queued } = await stage(loadedSkill({ 'references/charts.md': '# Charts' }));
    expect(note).toBeNull();
    expect(queued).toEqual([]);
  });

  it('copies nothing for a skill that may not enter the sandbox', async () => {
    const { note, queued } = await stage(loadedSkill({ 'scripts/run.py': 'x' }), {
      mayEnterSandbox: false,
    });
    expect(note).toBeNull();
    expect(queued).toEqual([]);
  });

  it('says scripts need code execution when it is off, and copies nothing', async () => {
    const { note, queued } = await stage(loadedSkill({ 'scripts/run.py': 'x' }), {
      codeExecutionOffered: false,
    });
    expect(note).toContain('code execution is off');
    expect(queued).toEqual([]);
  });
});

describe('writeSandboxSeedFiles', () => {
  it('replaces an earlier copy, writes the files, then makes the folder read-only', async () => {
    const calls: string[] = [];
    const executor = {
      writeFile: vi.fn(async ({ path, encoding }: { path: string; encoding?: string }) => {
        calls.push(`write ${path} ${encoding}`);
        return { ok: true, output: '' };
      }),
      runCommand: vi.fn(async ({ command }: { command: string }) => {
        calls.push(command);
        return { stdout: '', stderr: '', exitCode: 0 };
      }),
    } as unknown as E2BExecutor;

    await writeSandboxSeedFiles(executor, [
      {
        path: `${DIRECTORY}/scripts/a.py`,
        content: 'eA==',
        encoding: 'base64',
        readOnlyRoot: DIRECTORY,
      },
    ]);

    expect(calls[0]).toContain(`chmod -R u+w "$d" && rm -rf "$d"`);
    expect(calls[0]).toContain(`'${DIRECTORY}'`);
    expect(calls[1]).toBe(`write ${DIRECTORY}/scripts/a.py base64`);
    expect(calls[2]).toBe(
      `find '${DIRECTORY}' -type d -exec chmod 555 {} + && find '${DIRECTORY}' -type f -exec chmod 444 {} +`,
    );
  });

  it('runs no mode change for plain seed files', async () => {
    const executor = {
      writeFile: vi.fn(async () => ({ ok: true, output: '' })),
      runCommand: vi.fn(),
    } as unknown as E2BExecutor;
    await writeSandboxSeedFiles(executor, [{ path: '/home/user/a.txt', content: 'a' }]);
    expect(executor.runCommand).not.toHaveBeenCalled();
    expect(executor.writeFile).toHaveBeenCalledWith({
      path: '/home/user/a.txt',
      content: 'a',
      encoding: 'utf8',
    });
  });
});

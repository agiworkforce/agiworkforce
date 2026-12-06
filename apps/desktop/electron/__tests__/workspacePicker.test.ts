import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceRoot, WorkspaceRootKind } from '@agiworkforce/local-runtime-contract';

const findRepositoryRoot = vi.fn<(directory: string) => Promise<string | null>>();
const stored = new Map<string, WorkspaceRoot>();
const scratch = realpathSync(mkdtempSync(path.join(tmpdir(), 'agi-workspace-picker-')));

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function folder(...parts: string[]): string {
  const directory = path.join(scratch, ...parts);
  mkdirSync(directory, { recursive: true });
  return directory;
}

class WorkspaceGrantRefused extends Error {}

vi.mock('../runtime/gitService', () => ({ findRepositoryRoot }));
vi.mock('../runtime/workspaceStore', () => ({
  WorkspaceGrantRefused,
  grantRoot: vi.fn(async (selected: string, kind?: WorkspaceRootKind) => {
    const root: WorkspaceRoot = {
      id: `root:${selected}`,
      path: selected,
      name: selected.split('/').pop() ?? selected,
      grantedAtMs: 1,
      lastOpenedAtMs: 1,
      ...(kind === 'repository' ? { gitRoot: selected } : {}),
    };
    stored.set(root.id, root);
    return root;
  }),
}));

const { grantPickedRoot } = await import('../runtime/workspacePicker');

beforeEach(() => {
  stored.clear();
  findRepositoryRoot.mockReset();
});

describe('grantPickedRoot', () => {
  it('approves a folder exactly as chosen without asking git', async () => {
    const root = await grantPickedRoot('/work/notes', 'folder');
    expect(root.path).toBe('/work/notes');
    expect(root.gitRoot).toBeUndefined();
    expect(findRepositoryRoot).not.toHaveBeenCalled();
  });

  it('approves a repository at the folder chosen when git names that same folder', async () => {
    const app = folder('app');
    findRepositoryRoot.mockResolvedValue(app);
    const root = await grantPickedRoot(app, 'repository');
    expect(findRepositoryRoot).toHaveBeenCalledWith(app);
    expect(root).toMatchObject({ path: app, gitRoot: app, name: 'app' });
  });

  it('accepts a link to the repository when git reports the folder it resolves to', async () => {
    const real = folder('linked', 'real');
    const link = path.join(scratch, 'linked', 'alias');
    symlinkSync(real, link);
    findRepositoryRoot.mockResolvedValue(real);
    const root = await grantPickedRoot(link, 'repository');
    expect(root.path).toBe(link);
    expect(stored.size).toBe(1);
  });

  it('refuses a subfolder instead of approving the repository above it', async () => {
    const app = folder('sub', 'app');
    const lib = folder('sub', 'app', 'src', 'lib');
    findRepositoryRoot.mockResolvedValue(app);
    await expect(grantPickedRoot(lib, 'repository')).rejects.toThrow(/not the top folder/);
    expect(stored.size).toBe(0);
  });

  it('refuses a repository whose git config names a different folder as its working tree', async () => {
    const chosen = folder('config', 'chosen');
    const named = folder('config', 'documents');
    findRepositoryRoot.mockResolvedValue(named);
    await expect(grantPickedRoot(chosen, 'repository')).rejects.toBeInstanceOf(
      WorkspaceGrantRefused,
    );
    expect(stored.size).toBe(0);
  });

  it('refuses a repository pick outside any git repository', async () => {
    findRepositoryRoot.mockResolvedValue(null);
    await expect(grantPickedRoot(folder('notes'), 'repository')).rejects.toBeInstanceOf(
      WorkspaceGrantRefused,
    );
    expect(stored.size).toBe(0);
  });
});

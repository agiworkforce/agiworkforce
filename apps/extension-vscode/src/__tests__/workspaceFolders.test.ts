import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Re-imported per test with the module under test, so its kept folder choice starts empty.
let vscode: typeof import('vscode') = await import('vscode');

type FolderModule = typeof import('../platform/workspaceFolders');
let getActiveWorkspaceFolder: FolderModule['getActiveWorkspaceFolder'];
let getActiveWorkspaceFolderSync: FolderModule['getActiveWorkspaceFolderSync'];
let getAllWorkspaceFolders: FolderModule['getAllWorkspaceFolders'];
let getWorkspaceDisplayName: FolderModule['getWorkspaceDisplayName'];
let getDefaultWorkspaceFolder: FolderModule['getDefaultWorkspaceFolder'];

const folderA = {
  uri: vscode.Uri.file('/repo/proj-frontend'),
  name: 'proj-frontend',
  index: 0,
};
const folderB = {
  uri: vscode.Uri.file('/repo/proj-backend'),
  name: 'proj-backend',
  index: 1,
};

function setFolders(folders: Array<{ uri: vscode.Uri; name: string; index: number }> | undefined) {
  (vscode.workspace as { workspaceFolders: unknown }).workspaceFolders = folders;
}
function setActiveEditor(uri: vscode.Uri | undefined) {
  (vscode.window as { activeTextEditor: unknown }).activeTextEditor =
    uri === undefined ? undefined : { document: { uri } };
}
function setGetWorkspaceFolderResult(folder: { uri: vscode.Uri; name: string } | undefined) {
  (vscode.workspace.getWorkspaceFolder as ReturnType<typeof vi.fn>).mockReturnValue(folder);
}

describe('workspaceFolders helpers', () => {
  beforeEach(async () => {
    vi.resetModules();
    vscode = await import('vscode');
    ({
      getActiveWorkspaceFolder,
      getActiveWorkspaceFolderSync,
      getAllWorkspaceFolders,
      getWorkspaceDisplayName,
      getDefaultWorkspaceFolder,
    } = await import('../platform/workspaceFolders'));
    setFolders(undefined);
    setActiveEditor(undefined);
    setGetWorkspaceFolderResult(undefined);
    (vscode.workspace as { name: string | undefined }).name = undefined;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getActiveWorkspaceFolderSync', () => {
    it('returns undefined when no workspace open', () => {
      expect(getActiveWorkspaceFolderSync()).toBeUndefined();
    });

    it('returns single folder when only one root', () => {
      setFolders([folderA]);
      expect(getActiveWorkspaceFolderSync()?.name).toBe('proj-frontend');
    });

    it('returns active editor folder in multi-root', () => {
      setFolders([folderA, folderB]);
      setActiveEditor(vscode.Uri.file('/repo/proj-backend/src/auth.ts'));
      setGetWorkspaceFolderResult(folderB);
      expect(getActiveWorkspaceFolderSync()?.name).toBe('proj-backend');
    });

    it('returns undefined in multi-root with no active editor', () => {
      setFolders([folderA, folderB]);
      expect(getActiveWorkspaceFolderSync()).toBeUndefined();
    });

    it('returns undefined when active editor is outside any folder', () => {
      setFolders([folderA, folderB]);
      setActiveEditor(vscode.Uri.file('/tmp/scratch.ts'));
      setGetWorkspaceFolderResult(undefined);
      expect(getActiveWorkspaceFolderSync()).toBeUndefined();
    });
  });

  describe('getActiveWorkspaceFolder (interactive)', () => {
    it('falls back to QuickPick in multi-root with no active editor', async () => {
      setFolders([folderA, folderB]);
      const showQuickPick = vscode.window.showQuickPick as ReturnType<typeof vi.fn>;
      showQuickPick.mockResolvedValueOnce({ folder: folderB });

      const result = await getActiveWorkspaceFolder();
      expect(result?.name).toBe('proj-backend');
      expect(showQuickPick).toHaveBeenCalledOnce();
    });

    it('returns undefined when user cancels QuickPick', async () => {
      setFolders([folderA, folderB]);
      const showQuickPick = vscode.window.showQuickPick as ReturnType<typeof vi.fn>;
      showQuickPick.mockResolvedValueOnce(undefined);

      expect(await getActiveWorkspaceFolder()).toBeUndefined();
    });

    it('does not prompt when only one folder open', async () => {
      setFolders([folderA]);
      const showQuickPick = vscode.window.showQuickPick as ReturnType<typeof vi.fn>;
      const result = await getActiveWorkspaceFolder();
      expect(result?.name).toBe('proj-frontend');
      expect(showQuickPick).not.toHaveBeenCalled();
    });
  });

  describe('multi-root without an editor (VSCODE-MULTIROOT-STARTUP-PICKER-01)', () => {
    it('background callers get a folder without a picker', () => {
      setFolders([folderA, folderB]);
      expect(getDefaultWorkspaceFolder()?.name).toBe('proj-frontend');
      expect(vscode.window.showQuickPick).not.toHaveBeenCalled();
    });

    it('concurrent callers share one picker and the choice is kept', async () => {
      setFolders([folderA, folderB]);
      const showQuickPick = vscode.window.showQuickPick as ReturnType<typeof vi.fn>;
      let answer: (value: unknown) => void = () => undefined;
      showQuickPick.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

      const first = getActiveWorkspaceFolder();
      const second = getActiveWorkspaceFolder();
      answer({ folder: folderB });

      expect((await first)?.name).toBe('proj-backend');
      expect((await second)?.name).toBe('proj-backend');
      expect(showQuickPick).toHaveBeenCalledOnce();
      expect(getDefaultWorkspaceFolder()?.name).toBe('proj-backend');
      expect(getActiveWorkspaceFolderSync()?.name).toBe('proj-backend');
    });

    it('asks again for a user action, offering the last pick first', async () => {
      setFolders([folderA, folderB]);
      const showQuickPick = vscode.window.showQuickPick as ReturnType<typeof vi.fn>;
      showQuickPick.mockResolvedValueOnce({ folder: folderB });
      await getActiveWorkspaceFolder();
      showQuickPick.mockResolvedValueOnce({ folder: folderA });

      expect((await getActiveWorkspaceFolder())?.name).toBe('proj-frontend');
      expect(showQuickPick).toHaveBeenCalledTimes(2);
      const offered = showQuickPick.mock.calls[1]?.[0] as Array<{ label: string }>;
      expect(offered.map((item) => item.label)).toEqual(['proj-backend', 'proj-frontend']);
    });

    it('drops a kept choice once that folder is removed from the window', async () => {
      setFolders([folderA, folderB]);
      (vscode.window.showQuickPick as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        folder: folderB,
      });
      await getActiveWorkspaceFolder();
      setFolders([folderA, { ...folderB, uri: vscode.Uri.file('/repo/other'), name: 'other' }]);

      expect(getActiveWorkspaceFolderSync()).toBeUndefined();
      expect(getDefaultWorkspaceFolder()?.name).toBe('proj-frontend');
    });

    it('an editor still decides over the kept choice', async () => {
      setFolders([folderA, folderB]);
      (vscode.window.showQuickPick as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        folder: folderB,
      });
      await getActiveWorkspaceFolder();
      setActiveEditor(vscode.Uri.file('/repo/proj-frontend/a.ts'));
      setGetWorkspaceFolderResult(folderA);

      expect((await getActiveWorkspaceFolder())?.name).toBe('proj-frontend');
    });
  });

  describe('getWorkspaceDisplayName', () => {
    it('returns "<no workspace>" when no folders open', () => {
      expect(getWorkspaceDisplayName()).toBe('<no workspace>');
    });

    it('returns active folder name when active editor resolves', () => {
      setFolders([folderA, folderB]);
      setActiveEditor(vscode.Uri.file('/repo/proj-backend/x.ts'));
      setGetWorkspaceFolderResult(folderB);
      expect(getWorkspaceDisplayName()).toBe('proj-backend');
    });

    it('falls back to workspace.name in multi-root with no active editor', () => {
      setFolders([folderA, folderB]);
      (vscode.workspace as { name: string | undefined }).name = 'my-workspace.code-workspace';
      expect(getWorkspaceDisplayName()).toBe('my-workspace.code-workspace');
    });

    it('falls back to "<N roots>" if workspace.name is unset in multi-root', () => {
      setFolders([folderA, folderB]);
      expect(getWorkspaceDisplayName()).toBe('<2 roots>');
    });

    it('returns folder name when only one root', () => {
      setFolders([folderA]);
      expect(getWorkspaceDisplayName()).toBe('proj-frontend');
    });
  });

  describe('getAllWorkspaceFolders', () => {
    it('returns empty array when no folders open', () => {
      expect(getAllWorkspaceFolders()).toEqual([]);
    });

    it('returns all open folders', () => {
      setFolders([folderA, folderB]);
      expect(getAllWorkspaceFolders()).toHaveLength(2);
    });
  });
});

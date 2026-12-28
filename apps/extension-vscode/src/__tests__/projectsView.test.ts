import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { Config } from '../platform/config';
import {
  applyProjectToChat,
  buildProjectDetailItems,
  projectEdit,
} from '../features/projects/projectActions';
import { PROJECT_ROW_ACTIONS } from '../features/surfaces';
import { SYNTHETIC_LOCAL_MODEL_ID } from './catalogModelFixtures';
import {
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
  type ManagedCloudProject,
} from '@agiworkforce/cloud-contracts';
import {
  OPEN_PROJECT_COMMAND,
  ProjectTreeItem,
  ProjectsTreeProvider,
  REFRESH_PROJECTS_COMMAND,
  readProjectCommandArgument,
} from '../features/projects/projectsTree';
import { describeArtifactFailure } from '../features/artifacts/artifactPresentation';
import { describeCloudRunFailure } from '../features/cloud-tasks/cloudRunApproval';
import { describeCloudTaskFailure } from '../features/cloud-tasks/cloudTasksTree';
import { describeConnectorFailure } from '../features/connectors/connectorPresentation';
import {
  describeProjectFailure,
  projectDeleteConsequence,
} from '../features/projects/projectPresentation';
import { describeScheduleFailure } from '../features/schedules/schedulePresentation';
import {
  formatActiveProjectPrelude,
  getActiveCloudProject,
  setActiveCloudProject,
} from '../features/projects/activeProject';

function makeProject(overrides: Partial<ManagedCloudProject> = {}): ManagedCloudProject {
  return {
    id: 'proj_1',
    ownerUserId: 'user_1',
    organizationId: null,
    name: 'Payments service',
    description: 'The billing surface',
    instructions: 'Prefer TypeScript.',
    color: null,
    isArchived: false,
    metadata: null,
    defaultPrivacyMode: 'managed',
    defaultProviderMode: 'ManagedGateway',
    allowedSurfaces: ['web', 'vscode'],
    defaultModelId: null,
    knowledgeFileCount: 2,
    conversationCount: 5,
    memberCount: 1,
    lastUsedAt: null,
    iconEmoji: null,
    accentColor: null,
    importedFrom: null,
    isOrgShared: false,
    createdAt: '2026-09-01T09:00:00.000Z',
    updatedAt: '2026-09-13T11:00:00.000Z',
    ...overrides,
  };
}

function memento(): Pick<import('vscode').Memento, 'get' | 'update'> {
  const store = new Map<string, unknown>();
  return {
    get: <T>(key: string): T | undefined => store.get(key) as T | undefined,
    update: (key: string, value: unknown) => {
      if (value === undefined) store.delete(key);
      else store.set(key, value);
      return Promise.resolve();
    },
  };
}

describe('projects tree', () => {
  it('maps the hosted project list into one item per project', async () => {
    const client = {
      listProjects: vi.fn().mockResolvedValue([makeProject(), makeProject({ id: 'proj_2' })]),
    };
    const provider = new ProjectsTreeProvider(() =>
      Promise.resolve({ status: 'ready' as const, client }),
    );
    try {
      const items = await provider.getChildren();

      expect(client.listProjects).toHaveBeenCalledWith({ limit: 100, offset: 0 }, {});
      expect(items).toHaveLength(2);
      const [first] = items as ProjectTreeItem[];
      expect(first?.id).toBe('proj_1');
      expect(first?.label).toBe('Payments service');
      expect(first?.description).toContain('2 files');
      expect(first?.description).toContain('5 chats');
      expect((first?.command as { command: string }).command).toBe(OPEN_PROJECT_COMMAND);
    } finally {
      provider.dispose();
    }
  });

  it('asks the user to sign in rather than showing an empty list', async () => {
    const provider = new ProjectsTreeProvider(() => Promise.resolve({ status: 'signed-out' }));
    try {
      const [notice] = await provider.getChildren();

      expect(notice?.label).toBe('Sign in to see your projects');
      expect((notice?.command as { command: string }).command).toBe('agi-workforce.signIn');
    } finally {
      provider.dispose();
    }
  });

  it('names an expired session when the hosted route answers 401', async () => {
    const client = { listProjects: vi.fn().mockRejectedValue({ status: 401 }) };
    const provider = new ProjectsTreeProvider(() =>
      Promise.resolve({ status: 'ready' as const, client }),
    );
    try {
      const [notice] = await provider.getChildren();

      expect(notice?.label).toBe('Projects could not be loaded');
      expect(String(notice?.tooltip)).toBe(describeProjectFailure({ status: 401 }));
      expect((notice?.command as { command: string }).command).toBe(REFRESH_PROJECTS_COMMAND);
    } finally {
      provider.dispose();
    }
  });

  it('only accepts a tree item that carries a project', () => {
    expect(readProjectCommandArgument(new ProjectTreeItem(makeProject()))?.id).toBe('proj_1');
    expect(readProjectCommandArgument({ project: { id: '' } })).toBeUndefined();
    expect(readProjectCommandArgument('proj_1')).toBeUndefined();
  });
});

describe('projects shared with the caller', () => {
  const shared = (sharedAccess: 'read' | 'write') =>
    makeProject({ isOrgShared: true, sharedAccess });
  const rowActions = (project: ManagedCloudProject): string[] => {
    const contextValue = new ProjectTreeItem(project).contextValue ?? '';
    return PROJECT_ROW_ACTIONS.filter((action) => action.matches(contextValue)).map(
      (action) => action.tooltip,
    );
  };
  const detailActions = (project: ManagedCloudProject): string[] =>
    buildProjectDetailItems({
      project,
      knowledgeFiles: [],
      conversations: [],
      isActive: false,
    }).flatMap((item) => (item.action === undefined ? [] : [item.action]));

  it('offers deleting only to the owner', () => {
    expect(rowActions(makeProject())).toEqual([
      'Use this project in the chat',
      'Delete this project',
    ]);
    expect(rowActions(makeProject({ isArchived: true }))).toContain('Delete this project');
    for (const project of [
      shared('read'),
      shared('write'),
      { ...shared('read'), isArchived: true },
    ])
      expect(rowActions(project)).toEqual(['Use this project in the chat']);
    expect(detailActions(makeProject())).toContain('delete');
    expect(detailActions(shared('write'))).not.toContain('delete');
  });

  it('says before a deletion that it pauses the scheduled tasks of the project', () => {
    expect(projectDeleteConsequence(makeProject())).toContain('Its scheduled tasks are paused.');
  });

  it('offers changes to an editor and not to a viewer', () => {
    expect(detailActions(shared('write'))).toEqual([
      'use-in-chat',
      'edit-name',
      'edit-description',
      'edit-instructions',
      'edit-default-model',
      'open-web',
    ]);
    expect(detailActions(shared('read'))).toEqual(['use-in-chat', 'open-web']);
  });

  it('says in the list what a shared project allows', () => {
    expect(new ProjectTreeItem(shared('read')).description).toContain('Shared with you, view only');
    expect(new ProjectTreeItem(shared('write')).description).toContain('Shared with you, can edit');
    expect(new ProjectTreeItem(makeProject()).description).not.toContain('Shared');
  });
});

describe('a request that never reached the server', () => {
  it('is said in plain words on every account list', () => {
    const lost = new TypeError('fetch failed');
    const words = 'AGI Cloud could not be reached, check your connection';
    for (const describe of [
      describeProjectFailure,
      describeScheduleFailure,
      describeConnectorFailure,
      describeArtifactFailure,
      describeCloudTaskFailure,
      describeCloudRunFailure,
    ])
      expect(describe(lost)).toBe(words);
  });
});

describe('composer project strip', () => {
  it('renders a hidden project strip with a control that stops using it', async () => {
    const { getWebviewContent } = await import('../features/sidebar-webview/webviewContent');
    const html = getWebviewContent(
      {
        cspSource: 'vscode-webview://mock',
        asWebviewUri: (uri: { toString(): string }) => ({
          toString: () => uri.toString().replace(/^file:/, 'https://mock'),
        }),
      } as unknown as Parameters<typeof getWebviewContent>[0],
      {
        toString: () => 'file:///mock/extension',
        fsPath: '/mock/extension',
      } as unknown as Parameters<typeof getWebviewContent>[1],
      'test-nonce-base64url-32-chars-abcdef',
      'auto',
      'medium',
      true,
      false,
    );

    expect(html).toContain('id="projectContextStrip"');
    expect(html).toContain('id="projectContextName"');
    expect(html).toContain('aria-label="Stop using this project"');
    expect(html).toContain("vscode.postMessage({ type: 'clearActiveProject' })");
  });

  it('accepts the clear message the strip sends', async () => {
    const { parseWebviewMessage } = await import('../protocol/webviewMessages');

    expect(parseWebviewMessage({ type: 'clearActiveProject' })?.type).toBe('clearActiveProject');
  });
});

describe('active project prelude', () => {
  it('carries the instructions and says the knowledge files are not attached', async () => {
    const state = memento();
    await setActiveCloudProject(state, {
      id: 'proj_1',
      name: 'Payments service',
      instructions: 'Prefer TypeScript.',
    });

    const prelude = formatActiveProjectPrelude(getActiveCloudProject(state));

    expect(prelude).toContain('Payments service');
    expect(prelude).toContain('Prefer TypeScript.');
    expect(prelude).toContain('knowledge files are not attached here');
  });

  it('keeps instructions as long as the account takes, and never half a character', async () => {
    const state = memento();
    const longest = 'x'.repeat(PROJECT_INSTRUCTIONS_MAX_LENGTH);
    const store = async (instructions: string) =>
      (await setActiveCloudProject(state, { id: 'proj_1', name: 'Payments', instructions }))
        .instructions;

    expect(await store(longest)).toBe(longest);
    expect(await store(`${longest}y`)).toBe(longest);
    expect(await store(`${longest.slice(2)}\u{1F680}`)).toBe(`${longest.slice(2)}\u{1F680}`);
    expect(await store(`${longest.slice(1)}\u{1F680}`)).toBe(longest.slice(1));
  });

  it('is empty when no project is applied to this workspace', () => {
    expect(formatActiveProjectPrelude(getActiveCloudProject(memento()))).toBe('');
  });
});

describe('project default model with a Local default', () => {
  it('does not offer Auto as the model this chat uses when the default is a Local model', async () => {
    const configured = vi.spyOn(Config, 'model').mockReturnValue(SYNTHETIC_LOCAL_MODEL_ID);
    vi.mocked(vscode.window.showQuickPick).mockResolvedValueOnce(undefined);
    try {
      await projectEdit(makeProject(), 'edit-default-model');
    } finally {
      configured.mockRestore();
    }
    const [items, options] = vi.mocked(vscode.window.showQuickPick).mock.calls.at(-1) ?? [];
    expect((items as vscode.QuickPickItem[]).map((item) => item.label)).toEqual([
      '$(close) No default model',
    ]);
    expect((options as vscode.QuickPickOptions).placeHolder).toContain(SYNTHETIC_LOCAL_MODEL_ID);
  });

  it('offers the project default when the user default is a Local model', async () => {
    const configured = vi.spyOn(Config, 'model').mockReturnValue(SYNTHETIC_LOCAL_MODEL_ID);
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(undefined);
    try {
      await applyProjectToChat(makeProject({ defaultModelId: 'auto' }), {
        onChanged: vi.fn(),
        webOrigin: 'https://example.test',
        workspaceState: memento(),
      });
    } finally {
      configured.mockRestore();
    }
    expect(vscode.window.showInformationMessage).toHaveBeenLastCalledWith(
      expect.stringContaining('Its default model is'),
      expect.anything(),
    );
  });
});

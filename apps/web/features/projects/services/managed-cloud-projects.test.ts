import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStyleStore } from '@features/chat/stores/style-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { projectComposerScope } from '@/features/projects/lib/project-chat-defaults';

const client = vi.hoisted(() => ({ deleteProject: vi.fn<(id: string) => Promise<void>>() }));

vi.mock('@agiworkforce/cloud-contracts', async (importOriginal) => ({
  ...(await importOriginal()),
  createManagedCloudProjectsClient: () => client,
}));

import { webManagedCloudProjects } from './managed-cloud-projects';

const DELETED = projectComposerScope('project-gone');
const KEPT = projectComposerScope('project-kept');

function chooseIn(scope: string): void {
  const chat = useChatStore.getState();
  chat.setComposerToggles({ codeExecutionEnabled: true }, scope);
  chat.setMemoryEnabled(false, scope);
  chat.setConnectorEnabled('drive', false, scope);
  useStyleStore.setState((state) => ({
    selectionsByConversation: {
      ...state.selectionsByConversation,
      [scope]: { style: 'concise', length: 'standard', activeCustomStyleId: null },
    },
  }));
  useThinkingStore.getState().setConversationEffort(scope, 'high');
}

function storedFor(scope: string) {
  const chat = useChatStore.getState();
  return [
    chat.composerTogglesByConversation[scope],
    chat.disabledConnectorIdsByConversation[scope],
    chat.memoryDisabledByConversation[scope],
    useStyleStore.getState().selectionsByConversation[scope],
    useThinkingStore.getState().byConversation[scope],
    useThinkingStore.getState().choiceTimeByConversation[scope],
  ];
}

beforeEach(() => {
  client.deleteProject.mockReset();
  useChatStore.getState().reset();
  useChatStore.setState({
    disabledConnectorIdsByConversation: {},
    memoryDisabledByConversation: {},
  });
  useStyleStore.setState({ selectionsByConversation: {} });
  useThinkingStore.setState((state) => {
    state.byConversation = {};
    state.choiceTimeByConversation = {};
  });
});

describe('deleting a project (WEB-PROJECT-HANDOFF-ABANDONED-TOOLS-01)', () => {
  it("removes the project composer's stored choices once the server deleted it", async () => {
    client.deleteProject.mockResolvedValue(undefined);
    chooseIn(DELETED);
    chooseIn(KEPT);

    await webManagedCloudProjects.deleteProject('project-gone');

    expect(client.deleteProject).toHaveBeenCalledWith('project-gone');
    expect(storedFor(DELETED).every((entry) => entry === undefined)).toBe(true);
    expect(storedFor(KEPT).every((entry) => entry !== undefined)).toBe(true);
  });

  it('keeps them when the delete fails, so a restored project keeps its choices', async () => {
    client.deleteProject.mockRejectedValue(new Error('503'));
    chooseIn(DELETED);

    await expect(webManagedCloudProjects.deleteProject('project-gone')).rejects.toThrow('503');

    expect(storedFor(DELETED).every((entry) => entry !== undefined)).toBe(true);
  });
});

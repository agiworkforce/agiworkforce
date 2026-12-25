import { Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

const mockSyncNow = jest.fn().mockResolvedValue(undefined);
jest.mock('@/services/cloudSyncEngine', () => ({
  syncNow: () => mockSyncNow(),
  markProjectForSync: jest.fn(),
  startCloudSyncLoop: jest.fn(),
  stopCloudSyncLoop: jest.fn(),
}));

import '../src/i18n';
import { ProjectSelectorBar } from '../src/features/chat/components/ProjectSelectorBar';
import { useProjectStore } from '../src/features/projects/store';
import { useCloudProjectStore } from '../stores/projects/cloudProjectStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

type Conversation = { id: string; executionMode: 'local' | 'cloud' };

function bar(openSignal: number, conversation?: Conversation) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ProjectSelectorBar openSignal={openSignal} conversation={conversation} />
    </SafeAreaProvider>
  );
}

async function makeFirstProject(conversation?: Conversation) {
  const view = render(bar(0, conversation));
  view.rerender(bar(1, conversation));
  expect(screen.getByText('No projects yet')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('New project'));
  fireEvent.changeText(await screen.findByLabelText('Project name'), 'Launch');
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Create project'));
  });
}

describe('Project in Add to chat when there are no projects', () => {
  const platform = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    // Android has no onDismiss, which the test renderer does not send either.
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    __resetCloudAccountSessionForTests();
    useProjectStore.setState({ projects: [], activeProjectId: null });
    useCloudProjectStore.setState({ projects: [], activeProjectId: null });
    useChatAppModeStore.setState({ appMode: 'local' });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
  });

  it('offers the first project and uses it for the new chat', async () => {
    await makeFirstProject();

    const [project] = useProjectStore.getState().projects;
    expect(project?.name).toBe('Launch');
    expect(useProjectStore.getState().activeProjectId).toBe(project?.id);
  });

  it('puts a saved Cloud chat in it once the server holds the project', async () => {
    activateCloudAccount('owner-a');
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const move = jest.fn().mockResolvedValue(true);
    useChatMessageStore.setState({ moveConversationToProject: move });

    await makeFirstProject({ id: 'chat-1', executionMode: 'cloud' });

    const [project] = useCloudProjectStore.getState().projects;
    await waitFor(() => expect(move).toHaveBeenCalledWith('chat-1', project?.id));
    expect(mockSyncNow.mock.invocationCallOrder[0]).toBeLessThan(move.mock.invocationCallOrder[0]!);
  });
});

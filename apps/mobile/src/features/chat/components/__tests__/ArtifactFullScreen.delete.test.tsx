import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { actionMenuLabels, chooseActionMenuItem } from '@/test-utils/actionMenu';

jest.mock('@/lib/clipboard', () => ({
  copyToClipboard: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
}));

jest.mock('react-native-safe-area-context', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('react-native-webview', () => ({ WebView: () => null }));

jest.mock('@/services/fileCreation', () => ({
  shareFile: jest.fn(),
  exportToText: jest.fn(),
  exportToMarkdown: jest.fn(),
  downloadGeneratedFile: jest.fn(),
}));

jest.mock('../MessageContentRenderer', () => ({ renderMarkdownContent: () => null }));

jest.mock('../GeneratedFileCard', () => ({ GeneratedFileCard: () => null }));

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  ...jest.requireActual('@/src/features/auth/services/cloudAccountSession'),
  captureCloudAccountEpoch: () => null,
}));

import { ArtifactFullScreen } from '../ArtifactFullScreen';
import { useArtifactStore } from '@/src/features/artifacts/store';
import { useChatMessageStore } from '@/stores/chat/chatMessageStore';
import type { Artifact, ConversationSummary } from '@/types/chat';

const CHAT = 'chat-1';
const viewerArtifact: Artifact = {
  id: 'artifact-1',
  type: 'code',
  title: 'answer.ts',
  content: 'const answer = 1;',
  language: 'typescript',
};

function open(chatStillHere: boolean, onClose = jest.fn()) {
  useArtifactStore.setState({
    artifacts: [
      {
        id: viewerArtifact.id,
        title: viewerArtifact.title,
        kind: 'code',
        content: viewerArtifact.content,
        ageLabel: 'just now',
        sourceLabel: 'Chat',
        accentColor: '#000',
        previewLines: [],
        provenance: { scope: 'local' },
        ...{ conversationId: CHAT },
      },
    ],
    versionsById: {},
  });
  useChatMessageStore.setState({
    conversations: chatStillHere ? [{ id: CHAT, title: 'Chat' } as ConversationSummary] : [],
  });
  const screen = render(<ArtifactFullScreen artifact={viewerArtifact} visible onClose={onClose} />);
  fireEvent.press(screen.getByLabelText('More artifact actions'));
}

afterEach(() => jest.restoreAllMocks());

it('deletes an artifact a deleted Local chat left behind, after the person confirms', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const onClose = jest.fn();
  open(false, onClose);

  chooseActionMenuItem('Delete');
  expect(alert).toHaveBeenCalledWith(
    'Delete this artifact?',
    '“answer.ts” is deleted from this device and cannot be restored.',
    expect.any(Array),
  );
  expect(useArtifactStore.getState().artifacts).toHaveLength(1);

  const confirm = alert.mock.calls[0]?.[2]?.find((button) => button.text === 'Delete');
  act(() => confirm?.onPress?.());
  expect(useArtifactStore.getState().artifacts).toEqual([]);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('offers no Delete while the chat that made it is on the phone', () => {
  open(true);
  expect(actionMenuLabels()).not.toContain('Delete');
});

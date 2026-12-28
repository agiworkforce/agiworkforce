import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import '@/src/i18n';

type StreamingModule = typeof import('@/services/streaming');

const mockSteerRun = jest.fn();
const mockCreateClient = jest.fn((..._args: unknown[]) => ({ steerRun: mockSteerRun }));
jest.mock('@/services/streaming', () => ({
  ...jest.requireActual<StreamingModule>('@/services/streaming'),
  createMobileCloudAgentRunClient: (...args: unknown[]) => mockCreateClient(...args),
}));

import { RunSteerInput } from '@/src/features/chat/components/RunSteerInput';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import type { ConversationSummary } from '@/types/chat';

const CHAT = 'chat-in-another-workspace';

describe('a message to the agent, from its chat', () => {
  it.each([
    ['the workspace of the chat', { organizationId: 'org-1' }],
    ['the personal space', { organizationId: null }],
    ['no workspace while the server has not said which', {}],
  ])('names %s', async (_what, workspace) => {
    mockSteerRun.mockReset().mockResolvedValue({});
    mockCreateClient.mockClear();
    useChatCloudMessageStore.setState({
      conversations: [{ id: CHAT, title: 'Plan', ...workspace } as ConversationSummary],
    });
    render(<RunSteerInput runId="run-1" conversationId={CHAT} />);

    fireEvent.press(screen.getByText('Message the agent'));
    fireEvent.changeText(screen.getByLabelText('Message for the agent'), 'Use the new prices');
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Send this message to the agent'));
    });

    expect(mockCreateClient).toHaveBeenCalledWith(undefined, workspace);
    expect(mockSteerRun).toHaveBeenCalledWith('run-1', 'Use the new prices');
  });
});

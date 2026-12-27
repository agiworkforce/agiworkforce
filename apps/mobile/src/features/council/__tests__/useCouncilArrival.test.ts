import { act, renderHook } from '@testing-library/react-native';
import '@/src/i18n';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatExecutionStore } from '@/stores/chat/chatExecutionStore';
import type { ChatMessage } from '@/types/chat';
import {
  clearCouncilComposers,
  rememberUnansweredStart,
  useCouncilComposerStore,
} from '../composerStore';
import { councilReferenceFrom } from '../presentation';
import { useCouncilArrival } from '../useCouncilArrival';
import {
  armedCouncil,
  CONVERSATION_ID,
  finishedRun,
  MESSAGE_ID,
} from '@/test-utils/councilFixtures';

const OBJECTIVE = 'Rewrite it?';
const answer: ChatMessage = {
  id: MESSAGE_ID,
  conversationId: CONVERSATION_ID,
  role: 'assistant',
  content: 'Keep it.',
  createdAt: '2026-12-26T10:00:00.000Z',
  metadata: { council: councilReferenceFrom(finishedRun()) },
};

const council = () => useCouncilComposerStore.getState();
const sendError = () => useChatExecutionStore.getState().error;
const reach = (rows: ChatMessage[]) =>
  act(() => useChatCloudMessageStore.setState({ messages: { [CONVERSATION_ID]: rows } }));

beforeEach(() => {
  clearCouncilComposers();
  useChatCloudMessageStore.setState({ messages: {} });
  rememberUnansweredStart(CONVERSATION_ID, {
    userMessageId: '99999999-9999-4999-8999-999999999999',
    assistantMessageId: MESSAGE_ID,
    objective: OBJECTIVE,
    council: armedCouncil(),
  });
  council().arm(CONVERSATION_ID, armedCouncil());
  useChatExecutionStore.getState().setSendError('Could not reach the server.', {
    conversationId: CONVERSATION_ID,
    retry: { kind: 'resend' },
  });
});

describe('a council whose start got no answer', () => {
  it('leaves nothing that asks for it again once it reaches the chat', () => {
    const onArrived = jest.fn();
    renderHook(() => useCouncilArrival(CONVERSATION_ID, true, onArrived));
    reach([{ ...answer, metadata: {} }]);
    expect(council().unanswered).not.toEqual({});
    expect(sendError()).toBe('Could not reach the server.');

    reach([answer]);
    expect(council().unanswered).toEqual({});
    expect(council().armed).toEqual({});
    expect(sendError()).toBeNull();
    expect(onArrived).toHaveBeenCalledTimes(1);
    expect(onArrived).toHaveBeenCalledWith(OBJECTIVE);
  });

  it('waits for the words that are still on their way to the composer', () => {
    const onArrived = jest.fn();
    const { rerender } = renderHook(
      ({ ready }: { ready: boolean }) => useCouncilArrival(CONVERSATION_ID, ready, onArrived),
      { initialProps: { ready: false } },
    );
    reach([answer]);
    expect(onArrived).not.toHaveBeenCalled();
    rerender({ ready: true });
    expect(onArrived).toHaveBeenCalledTimes(1);
  });
});

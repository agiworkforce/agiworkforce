import { beforeEach, describe, expect, it } from 'vitest';
import { useStyleStore } from '@features/chat/stores/style-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import {
  forgetComposerScope,
  handOverComposerScope,
  restoreUnsentComposerHandover,
} from './composer-scope-handover';

const SCOPE = 'project-new-chat:project-1';
const OTHER_SCOPE = 'project-new-chat:project-2';

function chooseInProjectScope(): void {
  const chat = useChatStore.getState();
  chat.setComposerToggles({ codeExecutionEnabled: true }, SCOPE);
  chat.setMemoryEnabled(false, SCOPE);
  chat.setConnectorEnabled('project-off', false, SCOPE);
  useStyleStore.setState((state) => ({
    selectionsByConversation: {
      ...state.selectionsByConversation,
      [SCOPE]: { style: 'concise', length: 'standard', activeCustomStyleId: null },
    },
  }));
  useThinkingStore.getState().setConversationEffort(SCOPE, 'high');
}

function chooseOnHomeComposer(): void {
  useChatStore.getState().setComposerToggles({ webSearchEnabled: false }, null);
  useChatStore.setState({
    disabledConnectorIdsByConversation: { [PENDING_CONVERSATION_KEY]: ['home-off'] },
    memoryDisabledByConversation: {},
  });
}

function choicesOf(key: string) {
  const chat = useChatStore.getState();
  return {
    codeExecution: chat.getComposerToggles(key).codeExecutionEnabled,
    webSearch: chat.getComposerToggles(key).webSearchEnabled,
    disabledConnectors: chat.disabledConnectorIdsByConversation[key],
    memoryDisabled: chat.memoryDisabledByConversation[key],
    style: useStyleStore.getState().selectionsByConversation[key]?.style,
    thinking: useThinkingStore.getState().byConversation[key],
  };
}

const pendingBucket = () => choicesOf(PENDING_CONVERSATION_KEY);

beforeEach(() => {
  restoreUnsentComposerHandover();
  useChatStore.getState().reset();
  useChatStore.setState({
    disabledConnectorIdsByConversation: {},
    memoryDisabledByConversation: {},
  });
  useStyleStore.setState({
    selectionsByConversation: {},
    selectionKey: '',
    style: 'default',
    length: useStyleStore.getInitialState().length,
    activeCustomStyleId: null,
  });
  useThinkingStore.setState((state) => {
    state.byConversation = {};
    state.choiceTimeByConversation = {};
  });
});

describe('two handovers from project pages before either chat starts', () => {
  it('give the home composer its own choices back, not the first project page', () => {
    chooseOnHomeComposer();
    const home = pendingBucket();
    chooseInProjectScope();
    useChatStore.getState().setComposerToggles({ researchEnabled: true }, OTHER_SCOPE);

    handOverComposerScope(SCOPE);
    handOverComposerScope(OTHER_SCOPE);
    expect(useChatStore.getState().getComposerToggles(null).researchEnabled).toBe(true);

    restoreUnsentComposerHandover();

    expect(pendingBucket()).toEqual(home);
  });
});

describe('forgetting a composer scope (WEB-PROJECT-HANDOFF-ABANDONED-TOOLS-01)', () => {
  it('removes every choice kept for the scope and nothing else', () => {
    chooseOnHomeComposer();
    chooseInProjectScope();
    const home = pendingBucket();

    forgetComposerScope(SCOPE);

    const chat = useChatStore.getState();
    expect(chat.composerTogglesByConversation[SCOPE]).toBeUndefined();
    expect(chat.disabledConnectorIdsByConversation[SCOPE]).toBeUndefined();
    expect(chat.memoryDisabledByConversation[SCOPE]).toBeUndefined();
    expect(useStyleStore.getState().selectionsByConversation[SCOPE]).toBeUndefined();
    expect(useThinkingStore.getState().byConversation[SCOPE]).toBeUndefined();
    expect(useThinkingStore.getState().choiceTimeByConversation[SCOPE]).toBeUndefined();
    expect(pendingBucket()).toEqual(home);
  });
});

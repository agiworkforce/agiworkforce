import { useStyleStore } from '@features/chat/stores/style-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import {
  PENDING_CONVERSATION_KEY,
  useChatStore,
  type ComposerToggleState,
} from '@shared/stores/web-chat-store';

function withEntry<T>(record: Record<string, T>, key: string, value: T | undefined) {
  const { [key]: _previous, ...rest } = record;
  return value === undefined ? rest : { ...rest, [key]: value };
}

/** Every per-chat choice a composer keys by its scope, read from one key. */
interface ComposerChoices {
  toggles: ComposerToggleState | undefined;
  disabledConnectorIds: string[] | undefined;
  memoryDisabled: boolean | undefined;
  style: ReturnType<typeof useStyleStore.getState>['selectionsByConversation'][string] | undefined;
  thinking: ReturnType<typeof useThinkingStore.getState>['byConversation'][string] | undefined;
  thinkingChosenAt: number | undefined;
}

function readChoices(key: string): ComposerChoices {
  const chat = useChatStore.getState();
  const thinking = useThinkingStore.getState();
  return {
    toggles: chat.composerTogglesByConversation[key],
    disabledConnectorIds: chat.disabledConnectorIdsByConversation[key],
    memoryDisabled: chat.memoryDisabledByConversation[key],
    style: useStyleStore.getState().selectionsByConversation[key],
    thinking: thinking.byConversation[key],
    thinkingChosenAt: thinking.choiceTimeByConversation[key],
  };
}

function writePendingChoices(choices: ComposerChoices): void {
  useChatStore.setState((state) => ({
    composerTogglesByConversation: withEntry(
      state.composerTogglesByConversation,
      PENDING_CONVERSATION_KEY,
      choices.toggles,
    ),
    disabledConnectorIdsByConversation: withEntry(
      state.disabledConnectorIdsByConversation,
      PENDING_CONVERSATION_KEY,
      choices.disabledConnectorIds,
    ),
    memoryDisabledByConversation: withEntry(
      state.memoryDisabledByConversation,
      PENDING_CONVERSATION_KEY,
      choices.memoryDisabled,
    ),
  }));
  useStyleStore.setState((state) => ({
    selectionsByConversation: withEntry(
      state.selectionsByConversation,
      PENDING_CONVERSATION_KEY,
      choices.style,
    ),
  }));
  useThinkingStore.setState((state) => {
    if (choices.thinking) state.byConversation[PENDING_CONVERSATION_KEY] = choices.thinking;
    else delete state.byConversation[PENDING_CONVERSATION_KEY];
    if (choices.thinkingChosenAt !== undefined) {
      state.choiceTimeByConversation[PENDING_CONVERSATION_KEY] = choices.thinkingChosenAt;
    } else {
      delete state.choiceTimeByConversation[PENDING_CONVERSATION_KEY];
    }
  });
}

/**
 * The home composer's own choices from before the last handover, kept until
 * the page that sends the turn adopts the bucket or someone changes it.
 */
let unsentHandover: { handed: ComposerToggleState | undefined; previous: ComposerChoices } | null =
  null;

/**
 * Hands a scoped new-chat composer's per-chat choices (a project page's) to
 * the home composer's new-chat bucket, which the page that sends the turn
 * reads and then adopts onto the conversation it creates. Every choice the
 * composer keys by its scope moves together, and the scope keeps its own copy
 * for the next chat started there. What the scope does not hold is cleared
 * from the bucket, so nothing the home composer chose earlier rides along.
 */
export function handOverComposerScope(
  scope: string,
  overrides: Partial<ComposerToggleState> = {},
): void {
  const previous = unsentHandover?.previous ?? readChoices(PENDING_CONVERSATION_KEY);
  const handed = readChoices(scope);
  writePendingChoices({
    ...handed,
    toggles: { ...useChatStore.getState().getComposerToggles(scope), ...overrides },
  });
  unsentHandover = {
    handed: useChatStore.getState().composerTogglesByConversation[PENDING_CONVERSATION_KEY],
    previous,
  };
}

/**
 * Gives the home composer its own choices back when a handover was never
 * sent (the person went back before the chat started). A bucket the sending
 * page adopted, or one changed since, is left as it is.
 */
export function restoreUnsentComposerHandover(): void {
  const handover = unsentHandover;
  unsentHandover = null;
  if (!handover) return;
  const pending = useChatStore.getState().composerTogglesByConversation[PENDING_CONVERSATION_KEY];
  if (pending === undefined || pending !== handover.handed) return;
  writePendingChoices(handover.previous);
}

/**
 * Removes every choice a composer keyed by `scope`, persisted or not, so a
 * scope that no longer exists (a deleted project's) leaves nothing behind.
 */
export function forgetComposerScope(scope: string): void {
  useChatStore.setState((state) => ({
    composerTogglesByConversation: withEntry(state.composerTogglesByConversation, scope, undefined),
    disabledConnectorIdsByConversation: withEntry(
      state.disabledConnectorIdsByConversation,
      scope,
      undefined,
    ),
    memoryDisabledByConversation: withEntry(state.memoryDisabledByConversation, scope, undefined),
  }));
  useStyleStore.setState((state) => ({
    selectionsByConversation: withEntry(state.selectionsByConversation, scope, undefined),
  }));
  useThinkingStore.getState().clearConversationPreference(scope);
}

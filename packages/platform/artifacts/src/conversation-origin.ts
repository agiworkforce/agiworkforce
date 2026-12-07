import { getProviderModeForModel, LOCAL_MODEL_ID_PREFIX } from '@agiworkforce/types';
import { resolveOriginPrivacyMode } from './artifacts';

/** What one stored message says about the boundary it ran in. */
export interface ConversationOriginMessage {
  /** The model id on the message row. */
  model?: string | null;
  /** The model id in the message's metadata, which a client may store instead. */
  metadataModel?: string | null;
  /** `metadata.privacyMode`. */
  privacyMode?: string | null;
  /** `metadata.providerMode`. */
  providerMode?: string | null;
}

/**
 * Whether a conversation holds a turn that ran on the person's device or on
 * their own key, which never leaves that boundary. Every label a client may
 * have stored counts (privacy mode, provider mode, a model id on the row or in
 * its metadata, and the chat's own model), and the most restrictive one wins,
 * as for an artifact's origin ({@link resolveOriginPrivacyMode}).
 *
 * The one reader for the continuation route and for the clients that decide
 * whether to offer New chat, so a client never offers what the server refuses.
 */
export function conversationHoldsLocalOrByokTurn(input: {
  /** The model the conversation itself records. */
  conversationModel?: string | null;
  messages: Iterable<ConversationOriginMessage>;
}): boolean {
  const signals: (string | null | undefined)[] = [];
  const addModel = (model: string | null | undefined): void => {
    signals.push(
      model?.startsWith(LOCAL_MODEL_ID_PREFIX) ? 'local' : getProviderModeForModel(model),
    );
  };
  addModel(input.conversationModel);
  for (const message of input.messages) {
    signals.push(message.privacyMode, message.providerMode);
    addModel(message.model);
    addModel(message.metadataModel);
  }
  const mode = resolveOriginPrivacyMode(signals);
  return mode === 'local' || mode === 'byok';
}

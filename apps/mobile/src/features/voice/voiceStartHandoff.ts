import {
  stageRouteHandoff,
  subscribeRouteHandoffs,
  takeRouteHandoff,
} from '@/src/navigation/routeHandoff';

/** The chat tab before a conversation exists, as opened by the Voice shortcut. */
export const NEW_CHAT_VOICE_TARGET = 'new-chat';

const STAGED = '1';

function voiceSlot(target: string) {
  return `voice-start:${encodeURIComponent(target)}` as const;
}

/**
 * Opening the microphone is never carried in a route param, which any outside
 * link can set. The in-app caller stages the start here and navigates; the
 * screen for that conversation takes it once.
 */
export function stageVoiceStart(target: string): void {
  if (!target) return;
  stageRouteHandoff(voiceSlot(target), STAGED);
}

export function takeVoiceStart(target: string | null | undefined): boolean {
  if (!target) return false;
  return takeRouteHandoff(voiceSlot(target)) === STAGED;
}

/** A mounted, focused screen hears a start staged after it rendered. */
export function subscribeVoiceStarts(listener: () => void): () => void {
  return subscribeRouteHandoffs(listener);
}

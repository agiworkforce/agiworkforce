import {
  NEW_CHAT_VOICE_TARGET,
  stageVoiceStart,
  subscribeVoiceStarts,
  takeVoiceStart,
} from '@/src/features/voice/voiceStartHandoff';
import { clearRouteHandoffs } from '@/src/navigation/routeHandoff';

describe('voice start handoff', () => {
  afterEach(() => clearRouteHandoffs());

  it('starts voice once, for the conversation it was staged for', () => {
    stageVoiceStart('conv-a');

    expect(takeVoiceStart('conv-b')).toBe(false);
    expect(takeVoiceStart('conv-a')).toBe(true);
    expect(takeVoiceStart('conv-a')).toBe(false);
  });

  it('keeps the new-chat start apart from any conversation', () => {
    stageVoiceStart(NEW_CHAT_VOICE_TARGET);

    expect(takeVoiceStart('conv-a')).toBe(false);
    expect(takeVoiceStart(NEW_CHAT_VOICE_TARGET)).toBe(true);
  });

  it('tells a mounted screen when a start is staged', () => {
    const heard = jest.fn();
    const unsubscribe = subscribeVoiceStarts(heard);

    stageVoiceStart(NEW_CHAT_VOICE_TARGET);
    unsubscribe();
    stageVoiceStart('conv-a');

    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('forgets a staged start when the account is torn down', () => {
    stageVoiceStart('conv-a');
    clearRouteHandoffs();

    expect(takeVoiceStart('conv-a')).toBe(false);
  });

  it('ignores an empty target', () => {
    stageVoiceStart('');
    expect(takeVoiceStart('')).toBe(false);
    expect(takeVoiceStart(null)).toBe(false);
  });
});

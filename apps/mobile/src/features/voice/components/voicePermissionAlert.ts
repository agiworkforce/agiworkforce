import { Alert } from 'react-native';
import { showToast } from '@/src/shared/components/Toast';
import { openMicrophoneSettings } from '@/src/features/voice/services/micPermissionRequest';
import {
  classifyVoiceFailure,
  voiceFailureMessage,
} from '@/src/features/voice/services/voiceFailure';

export function showVoicePermissionAlert(message: string): void {
  Alert.alert('Voice input unavailable', message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: openMicrophoneSettings },
  ]);
}

const VOICE_FAILURE_ALERT_TITLE: Record<
  'unavailable' | 'busy' | 'duration' | 'disabled' | 'other',
  string
> = {
  unavailable: 'Voice unavailable',
  busy: 'Voice is busy',
  duration: 'Listening stopped',
  disabled: 'Voice Input is off',
  other: 'Voice input stopped',
};

export function showVoiceCaptureFailureAlert(
  err: unknown,
  showQuietNotice: (message: string) => void = showToast,
): void {
  const kind = classifyVoiceFailure(err);
  if (kind === 'aborted') return;
  const message = voiceFailureMessage(err);
  if (kind === 'no-speech') showQuietNotice(message);
  else if (kind === 'permission') showVoicePermissionAlert(message);
  else Alert.alert(VOICE_FAILURE_ALERT_TITLE[kind], message);
}

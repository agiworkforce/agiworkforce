import { NativeModules } from 'react-native';
import { getRemoteChatDisabledReason } from '@/services/remoteChatGate';
import { API_URL } from '@/lib/constants';
import { onDeviceRecognizerGuaranteed } from './voiceInput';

export const LIVE_VOICE_MESSAGE = {
  microphoneDenied: 'Microphone access was denied. Allow it in Settings to use live voice.',
  unsupported: 'Live voice needs a native build of this app, so voice stays turn based here.',
  insecureServer:
    'Live voice needs a secure connection to AGI Cloud, so voice stays turn based on this server.',
  connectionFailed: 'The live voice connection could not be established.',
  connectionDropped: 'The live voice connection dropped.',
  sessionEnded: 'The live voice session ended.',
  sessionRejected: 'The live voice session could not be started.',
  providerError: 'The voice service could not do that. You can keep talking or ask again.',
} as const;

export const LIVE_VOICE_LOCAL_MODE_REASON =
  'Live voice runs in AGI Cloud, so Local Mode stays turn based.';
export const LIVE_VOICE_SIGNIN_REASON = 'Sign in to use live voice; this chat stays turn based.';

/**
 * Where the device has no on-device recognizer (Android 12 and earlier) there
 * is no turn-based voice to fall back to, so the reasons say what would make
 * voice work instead of promising a turn-based mode.
 */
export const VOICE_NEEDS_CLOUD_MESSAGE = {
  localMode: 'Voice on this device runs in AGI Cloud. Switch to AGI Cloud to talk with AGI.',
  signIn: 'Sign in to AGI Cloud to use voice on this device.',
  unsupported: 'Voice needs a native build of this app.',
  insecureServer: 'Voice on this device needs a secure connection to AGI Cloud.',
} as const;

export function liveVoiceModeUnavailableReason(input: {
  executionMode: 'cloud' | 'local';
  signedIn: boolean;
}): string | null {
  const fallback = onDeviceRecognizerGuaranteed();
  if (input.executionMode !== 'cloud') {
    return fallback ? LIVE_VOICE_LOCAL_MODE_REASON : VOICE_NEEDS_CLOUD_MESSAGE.localMode;
  }
  if (!input.signedIn)
    return fallback ? LIVE_VOICE_SIGNIN_REASON : VOICE_NEEDS_CLOUD_MESSAGE.signIn;
  return getRemoteChatDisabledReason() ?? liveVoiceUnavailableReason();
}

/**
 * Read through NativeModules rather than importing react-native-webrtc: the
 * chat screens ask this on every voice entry, and importing the library there
 * would construct its native event emitter in a build that has no native
 * module at all.
 */
export function liveVoiceUnavailableReason(serverUrl: string = API_URL): string | null {
  const nativeModule = (NativeModules as Record<string, unknown>)['WebRTCModule'];
  const fallback = onDeviceRecognizerGuaranteed();
  if (!nativeModule) {
    return fallback ? LIVE_VOICE_MESSAGE.unsupported : VOICE_NEEDS_CLOUD_MESSAGE.unsupported;
  }
  if (!isSecureServer(serverUrl)) {
    return fallback ? LIVE_VOICE_MESSAGE.insecureServer : VOICE_NEEDS_CLOUD_MESSAGE.insecureServer;
  }
  return null;
}

function isSecureServer(serverUrl: string): boolean {
  try {
    return new URL(serverUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

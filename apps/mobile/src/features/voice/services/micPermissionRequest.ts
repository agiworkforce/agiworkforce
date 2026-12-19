import { Alert, Linking } from 'react-native';

let pendingRequests = 0;

export function isMicPermissionRequestPending(): boolean {
  return pendingRequests > 0;
}

export async function trackMicPermissionRequest<T>(request: () => Promise<T>): Promise<T> {
  pendingRequests += 1;
  try {
    return await request();
  } finally {
    pendingRequests -= 1;
  }
}

export function openMicrophoneSettings(): void {
  void Linking.openSettings().catch(() => {
    Alert.alert('Settings unavailable', 'Open your device Settings to allow microphone access.');
  });
}

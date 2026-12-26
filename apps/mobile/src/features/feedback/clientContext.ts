import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import { Dimensions, Platform } from 'react-native';

import type { MobileChatAppMode } from '@/src/features/chat/store/appModeStore';
import { getTabletLayout } from '@/src/shared/hooks/useTabletLayout';

export interface FeedbackClientContext {
  appVersion: string | null;
  appBuild: string | null;
  platform: string;
  osVersion: string;
  deviceClass: 'phone' | 'tablet';
  appMode: MobileChatAppMode;
  deviceModel?: string;
}

/**
 * The hardware model ("iPhone Air", "Pixel 9"), never the name the person gave
 * the phone. Builds made before expo-device was linked lack its native module,
 * and loading the package would then throw, so the model is simply left out.
 */
export function readDeviceModel(): string | null {
  if (!requireOptionalNativeModule('ExpoDevice')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const device = require('expo-device') as typeof import('expo-device');
    const model = device.modelName ?? device.modelId;
    return typeof model === 'string' && model.trim() ? model.trim().slice(0, 100) : null;
  } catch {
    return null;
  }
}

/** The release a person knows ("16"), where `Platform.Version` is Android's API level. */
export function readOsVersion(): string {
  if (Platform.OS !== 'android') return String(Platform.Version);
  const release: unknown = Platform.constants?.Release;
  return typeof release === 'string' && release ? release : String(Platform.Version);
}

export function readAppBuild(): string | null {
  const embedded =
    Platform.OS === 'ios'
      ? Constants.platform?.ios?.buildNumber
      : Platform.OS === 'android'
        ? Constants.platform?.android?.versionCode
        : undefined;
  return embedded === undefined || embedded === null ? null : String(embedded);
}

function readDeviceClass(): FeedbackClientContext['deviceClass'] {
  const { isTablet } = getTabletLayout(Dimensions.get('window'), Dimensions.get('screen'));
  return Platform.OS === 'ios' && Platform.isPad ? 'tablet' : isTablet ? 'tablet' : 'phone';
}

export function feedbackClientContext(appMode: MobileChatAppMode): FeedbackClientContext {
  const deviceModel = readDeviceModel();
  return {
    appVersion: Constants.expoConfig?.version ?? null,
    appBuild: readAppBuild(),
    platform: Platform.OS,
    osVersion: String(Platform.Version),
    deviceClass: readDeviceClass(),
    appMode,
    // Left out rather than null: a server that predates the field refuses
    // unknown keys and would drop the whole description.
    ...(deviceModel ? { deviceModel } : {}),
  };
}

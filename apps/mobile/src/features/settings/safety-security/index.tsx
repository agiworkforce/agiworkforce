import { useState } from 'react';
import { Alert } from 'react-native';
import { EyeOff, Fingerprint, KeyRound, Shield, Smartphone } from 'lucide-react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useBiometricFlag } from '@/lib/biometricFlagStore';
import { isMinorMode } from '@/src/features/auth/services/ageGate';
import { appLockWording } from '@/src/features/auth/services/appLockWording';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useSensitiveContentPreference } from './useSensitiveContentPreference';
import {
  SettingsGroup,
  SettingsInfo,
  SettingsRow,
  SettingsScreenShell,
  SettingsSwitchRow,
} from '@/src/features/settings/Common';
import { useOpenCloudRoute } from '@/src/features/settings/useOpenCloudRoute';
import { SECURITY_LOGIN_SCREEN_TITLE } from '@/src/features/settings/screenTitles';
import { HelpArticleLink } from '@/src/features/support/HelpArticleLink';
import { useRouter } from 'expo-router';

export default function SafetySecurityScreen() {
  const router = useRouter();
  const biometricEnabled = useBiometricFlag((s) => s.enabled);
  const setBiometricEnabled = useBiometricFlag((s) => s.setEnabled);
  const sensitiveContent = useSensitiveContentPreference();
  const isCloud = useChatAppModeStore((s) => s.appMode === 'cloud');
  const isClerkLoaded = useAuthStore((s) => s.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const openCloudRoute = useOpenCloudRoute();
  const minorMode = isMinorMode();
  const strictContentFilterEnabled = minorMode || sensitiveContent.enabled;
  const sensitiveContentDescription = minorMode
    ? 'Required by age settings while minor-safe mode is on.'
    : sensitiveContent.status === 'loading'
      ? 'Checking your account setting…'
      : sensitiveContent.status === 'unavailable'
        ? 'Could not load your account setting. Check your connection and open this page again.'
        : 'Filters clearly explicit and harmful requests in Local and Cloud chats.';
  const [saving, setSaving] = useState(false);

  const confirmDeviceLock = async (): Promise<boolean> => {
    const enrolledLevel = await LocalAuthentication.getEnrolledLevelAsync();
    if (enrolledLevel === LocalAuthentication.SecurityLevel.NONE) {
      Alert.alert('Set up a device lock first', appLockWording().setupNeeded);
      return false;
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Turn On AGI App Lock',
      fallbackLabel: 'Use Passcode',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });

    if (!result.success) {
      Alert.alert('App lock was not turned on', 'AGI could not confirm your device lock.');
      return false;
    }

    return true;
  };

  const handleBiometric = async (next: boolean) => {
    setSaving(true);
    try {
      if (next) {
        const confirmed = await confirmDeviceLock();
        if (!confirmed) return;
      }
      await setBiometricEnabled(next);
    } catch {
      Alert.alert('Could not update lock', 'Secure storage is unavailable on this device.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsScreenShell title="Safety & security">
      <SettingsInfo
        title="Content safeguards"
        body="Stricter filtering, separate from device lock and permissions."
        icon={EyeOff}
      />
      <SettingsGroup>
        <SettingsSwitchRow
          label="Reduce sensitive content"
          description={sensitiveContentDescription}
          icon={EyeOff}
          value={strictContentFilterEnabled}
          onValueChange={sensitiveContent.setEnabled}
          disabled={
            minorMode ||
            sensitiveContent.status === 'loading' ||
            sensitiveContent.status === 'unavailable'
          }
          isLast
        />
      </SettingsGroup>
      <HelpArticleLink docId="crisis-resources" label="Learn more" />
      <SettingsInfo
        title="Device boundary"
        body="Local chats stay on this device unless you choose AGI Cloud."
        icon={Shield}
      />
      <SettingsGroup>
        <SettingsSwitchRow
          label="App Lock"
          description={appLockWording().settingDescription}
          icon={Fingerprint}
          value={biometricEnabled}
          onValueChange={handleBiometric}
          disabled={saving}
        />
        <SettingsRow
          label="Permissions"
          icon={Smartphone}
          isLast={!isCloud}
          onPress={() =>
            router.push('/(app)/settings/permissions' as Parameters<typeof router.push>[0])
          }
        />
        {isCloud ? (
          <SettingsRow
            label={SECURITY_LOGIN_SCREEN_TITLE}
            icon={KeyRound}
            value={!isClerkLoaded ? 'Checking…' : isClerkSignedIn ? undefined : 'Sign in'}
            isLast
            onPress={openCloudRoute('/(app)/settings/account-security')}
          />
        ) : null}
      </SettingsGroup>
    </SettingsScreenShell>
  );
}

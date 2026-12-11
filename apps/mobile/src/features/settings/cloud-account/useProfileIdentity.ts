import { useEffect } from 'react';
import { useUser } from '@clerk/expo';
import { emailDisplayName, normalizeDisplayName } from '@agiworkforce/utils/display-name';
import { useAuthStore } from '@/src/features/auth/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { useLocalSettingsStore } from '@/stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import { useCloudProfileStore } from './cloudProfileStore';

export interface ProfileIdentity {
  isCloudMode: boolean;
  displayName: string;
  subtitle: string;
  email: string | undefined;
  avatarUri: string | null | undefined;
}

/**
 * The name and photo a person sees for themselves. In Cloud they belong to the
 * signed-in account, never to the Local personalization on this device.
 */
export function useProfileIdentity(): ProfileIdentity {
  const { user: clerkUser } = useUser();
  const isCloudMode = useChatAppModeStore((s) => s.appMode) === 'cloud';
  const cloudUnlocked = useWaitlistStore((s) => s.cloudUnlocked);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const localPersonalization = useLocalSettingsStore((s) => s.personalization);
  const cloudPersonalization = useCloudSettingsStore((s) => s.personalization);
  const personalization = isCloudMode ? cloudPersonalization : localPersonalization;
  const cloudProfileName = useCloudProfileStore((state) =>
    state.ownerId === clerkUser?.id ? state.displayName : null,
  );
  const cloudProfileAvatar = useCloudProfileStore((state) =>
    state.ownerId === clerkUser?.id && state.loaded ? state.avatarUrl : clerkUser?.imageUrl,
  );
  const loadCloudProfileName = useCloudProfileStore((state) => state.load);
  useEffect(() => {
    if (isCloudMode && isClerkSignedIn && clerkUser?.id) {
      void loadCloudProfileName(clerkUser.id);
    }
  }, [clerkUser?.id, isClerkSignedIn, isCloudMode, loadCloudProfileName]);

  const email = clerkUser?.primaryEmailAddress?.emailAddress;
  const providerName =
    clerkUser?.fullName || clerkUser?.firstName || clerkUser?.username || emailDisplayName(email);
  const displayName = isCloudMode
    ? cloudProfileName ||
      (providerName ? normalizeDisplayName(providerName) : undefined) ||
      'AGI Cloud'
    : personalization.nickname || personalization.fullName || 'Local profile';
  const subtitle = isCloudMode
    ? email || (cloudUnlocked ? 'Cloud access unlocked' : 'Sign in required')
    : personalization.occupation || 'Local mode active';

  return {
    isCloudMode,
    displayName,
    subtitle,
    email,
    avatarUri: isCloudMode ? cloudProfileAvatar : undefined,
  };
}

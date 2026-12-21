import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useUser } from '@clerk/expo';
import { BadgeCheck, Cake, CreditCard, Gauge, Pencil, UserRound, Users } from 'lucide-react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/src/features/auth/store';
import { ageGateStatus, getAgeThreshold } from '@/src/features/auth/services/ageGate';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import { planCheckOf } from '@/src/features/billing/planCheck';
import { useTierStore } from '@/src/features/billing/store';
import { UserAvatar } from '@/src/shared/components/UserAvatar';
import { cardRadius, useThemeColors } from '@/src/ui/theme';
import {
  HEADER_TEXT_SCALE_LIMIT,
  ROW_LABEL_TEXT_SCALE_LIMIT,
  typeScale,
} from '@/src/ui/theme/tokens';
import { getBillingPlanPricing } from '@agiworkforce/types';
import { CloudAccountRequired, SettingsGroup, SettingsRow, SettingsScreenShell } from '../Common';
import { AGE_SETTING_LABEL, AGE_SETTING_ROUTE, ageSettingValue } from '../ageSettingValue';
import {
  ACCOUNT_SCREEN_TITLE,
  ACCOUNT_DETAILS_SCREEN_TITLE,
  SUBSCRIPTION_SCREEN_TITLE,
  USAGE_SCREEN_TITLE,
  WORKSPACE_SCREEN_TITLE,
} from '../screenTitles';
import { useCloudProfilePhoto } from '../cloud-account/useCloudProfilePhoto';
import { useProfileIdentity } from '../cloud-account/useProfileIdentity';

const PROFILE_AVATAR_SIZE = 88;
const PROFILE_PHOTO_BADGE_SIZE = 30;
const PROFILE_CARD_PADDING_TOP = 20;
const PROFILE_ROUTE = '/(app)/profile';

function ProfileHeader({ onPress }: { onPress: () => void }) {
  const colors = useThemeColors();
  const { user: clerkUser } = useUser();
  const { displayName, subtitle, avatarUri, isCloudMode } = useProfileIdentity();
  const { changePhoto, savingPhoto } = useCloudProfilePhoto(clerkUser);

  return (
    <View style={{ marginBottom: 24 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Edit profile"
        style={{
          borderRadius: cardRadius,
          backgroundColor: colors.surfaceElevated,
          paddingTop: PROFILE_CARD_PADDING_TOP,
          paddingBottom: 20,
          paddingHorizontal: 14,
          alignItems: 'center',
          gap: 12,
        }}
      >
        <UserAvatar
          size={PROFILE_AVATAR_SIZE}
          uri={avatarUri}
          initials={displayName}
          testID="settings-profile-avatar"
        />
        <View style={{ alignItems: 'center', gap: 3 }}>
          <Text
            numberOfLines={2}
            maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
            style={{
              color: colors.textPrimary,
              fontSize: typeScale.title3,
              fontWeight: '700',
              textAlign: 'center',
            }}
          >
            {displayName}
          </Text>
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            maxFontSizeMultiplier={ROW_LABEL_TEXT_SCALE_LIMIT}
            style={{ color: colors.textMuted, fontSize: typeScale.footnote }}
          >
            {subtitle}
          </Text>
        </View>
      </Pressable>

      {/* The badge is an overlay sibling, not a child of the card Pressable:
          nesting one Pressable inside another is unreliable on Android, and the
          two targets mean different things (card opens Profile, badge changes
          the photo). `box-none` lets every other tap fall through to the card. */}
      {isCloudMode && clerkUser ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: PROFILE_CARD_PADDING_TOP,
            left: 0,
            right: 0,
            height: PROFILE_AVATAR_SIZE,
            alignItems: 'center',
          }}
        >
          <View
            pointerEvents="box-none"
            style={{ width: PROFILE_AVATAR_SIZE, height: PROFILE_AVATAR_SIZE }}
          >
            <Pressable
              testID="settings-profile-photo-badge"
              onPress={() => void changePhoto()}
              disabled={savingPhoto}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              accessibilityState={{ disabled: savingPhoto, busy: savingPhoto }}
              hitSlop={8}
              style={({ pressed }) => ({
                position: 'absolute',
                right: 0,
                bottom: 0,
                width: PROFILE_PHOTO_BADGE_SIZE,
                height: PROFILE_PHOTO_BADGE_SIZE,
                borderRadius: PROFILE_PHOTO_BADGE_SIZE / 2,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: colors.surfaceElevated,
                backgroundColor: pressed ? colors.surfaceHover : colors.surfaceOverlay,
                opacity: savingPhoto ? 0.6 : 1,
              })}
            >
              <Pencil size={14} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function AccountScreen() {
  const router = useRouter();
  const { user: clerkUser } = useUser();
  const isClerkLoaded = useAuthStore((s) => s.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const billingTier = useTierStore((s) => s.billingTier);
  const planCheck = useTierStore(planCheckOf);
  const [ageStatus, setAgeStatus] = useState(ageGateStatus);
  useFocusEffect(
    useCallback(() => {
      setAgeStatus(ageGateStatus());
    }, []),
  );

  const push = useCallback(
    (path: string) => () => router.push(path as Parameters<typeof router.push>[0]),
    [router],
  );

  if (!isClerkLoaded || !isClerkSignedIn) {
    return (
      <SettingsScreenShell title={ACCOUNT_SCREEN_TITLE}>
        <CloudAccountRequired
          isLoading={!isClerkLoaded}
          onSignIn={() => router.push(beginCloudPostAuthIntent('cloud-settings-account'))}
        />
      </SettingsScreenShell>
    );
  }

  return (
    <SettingsScreenShell title={ACCOUNT_SCREEN_TITLE}>
      <ProfileHeader onPress={push(PROFILE_ROUTE)} />
      <SettingsGroup>
        <SettingsRow
          label={ACCOUNT_DETAILS_SCREEN_TITLE}
          icon={UserRound}
          value={clerkUser?.primaryEmailAddress?.emailAddress ?? 'Signed in'}
          onPress={push('/(app)/settings/cloud-account')}
        />
        <SettingsRow
          label={SUBSCRIPTION_SCREEN_TITLE}
          icon={NATIVE_PURCHASES_AVAILABLE ? CreditCard : BadgeCheck}
          value={
            planCheck === 'confirmed' ? getBillingPlanPricing(billingTier).label : 'Not confirmed'
          }
          loading={planCheck === 'checking'}
          onPress={push('/(app)/settings/cloud-billing')}
        />
        <SettingsRow
          label={USAGE_SCREEN_TITLE}
          icon={Gauge}
          onPress={push('/(app)/settings/cloud-usage')}
        />
        <SettingsRow
          label={AGE_SETTING_LABEL}
          icon={Cake}
          value={ageSettingValue(ageStatus, getAgeThreshold())}
          onPress={push(AGE_SETTING_ROUTE)}
        />
        <SettingsRow
          label={WORKSPACE_SCREEN_TITLE}
          icon={Users}
          onPress={push('/(app)/settings/workspace')}
          isLast
        />
      </SettingsGroup>
    </SettingsScreenShell>
  );
}

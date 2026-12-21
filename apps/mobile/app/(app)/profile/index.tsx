import { emailDisplayName } from '@agiworkforce/utils/display-name';
import type React from 'react';
import { useCallback, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { useRouter } from 'expo-router';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import {
  BadgeCheck,
  BarChart3,
  Brain,
  ChevronRight,
  CreditCard,
  Database,
  LogOut,
  MessageSquare,
  Shield,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import { useUser } from '@clerk/expo';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/src/features/auth/store';
import { confirmSignOut } from '@/src/features/accounts/confirmSignOut';
import { useDeviceAccounts } from '@/src/features/accounts/useDeviceAccounts';
import { useChatStore } from '@/stores/chatStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useLocalSettingsStore } from '@/stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import {
  executionModeForConversation,
  isHistoryVisibleConversation,
} from '@/src/features/chat/utils/conversationMode';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { SettingsScreenShell } from '@/src/features/settings/Common';
import {
  DATA_CONTROLS_SCREEN_TITLE,
  SAFETY_SCREEN_TITLE,
  SECURITY_LOGIN_SCREEN_TITLE,
  SUBSCRIPTION_SCREEN_TITLE,
} from '@/src/features/settings/screenTitles';
import { UserAvatar } from '@/src/shared/components/UserAvatar';
import { useCloudProfileStore } from '@/src/features/settings/cloud-account/cloudProfileStore';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { FEATURES } from '@/lib/v1FeatureFlags';

interface ProfileRowProps {
  icon: LucideIcon;
  isLast?: boolean;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  value?: string;
}

export default function ProfileScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const deviceAccounts = useDeviceAccounts();
  const { user: clerkUser } = useUser();
  const localConversations = useChatStore((s) => s.conversations);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const cloudConversations = useChatCloudMessageStore((s) => s.conversations);
  const cloudHistoryStats = useChatCloudMessageStore((s) => s.historyStats);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const isCloudMode = appMode === 'cloud';
  const localPersonalization = useLocalSettingsStore((s) => s.personalization);
  const cloudPersonalization = useCloudSettingsStore((s) => s.personalization);
  const personalization = isCloudMode ? cloudPersonalization : localPersonalization;
  const cloudUnlocked = useWaitlistStore((s) => s.cloudUnlocked);

  const modeConversations = useMemo(
    () =>
      (isCloudMode
        ? cloudConversations
        : localConversations.filter(
            (conversation) => executionModeForConversation(conversation) === appMode,
          )
      ).filter(isHistoryVisibleConversation),
    [appMode, isCloudMode, localConversations, cloudConversations],
  );
  const totalChats =
    isCloudMode && cloudHistoryStats
      ? cloudHistoryStats.conversationCount
      : modeConversations.length;
  const totalMessages =
    isCloudMode && cloudHistoryStats
      ? cloudHistoryStats.messageCount
      : modeConversations.reduce((sum, conversation) => {
          return sum + (conversation.messageCount ?? 0);
        }, 0);

  const cloudProfileAvatar = useCloudProfileStore((state) =>
    state.ownerId === clerkUser?.id && state.loaded ? state.avatarUrl : clerkUser?.imageUrl,
  );
  const loadCloudProfile = useCloudProfileStore((state) => state.load);
  useEffect(() => {
    if (isCloudMode && isClerkSignedIn && clerkUser?.id) void loadCloudProfile(clerkUser.id);
  }, [clerkUser?.id, isClerkSignedIn, isCloudMode, loadCloudProfile]);
  const cloudEmail = clerkUser?.primaryEmailAddress?.emailAddress;
  const displayName = isCloudMode
    ? personalization.nickname ||
      personalization.fullName ||
      clerkUser?.fullName ||
      clerkUser?.firstName ||
      clerkUser?.username ||
      emailDisplayName(cloudEmail) ||
      'AGI Cloud'
    : personalization.nickname || personalization.fullName || 'Local profile';
  const subtitle = isCloudMode
    ? cloudEmail || (cloudUnlocked ? 'Cloud access unlocked' : 'Sign in required')
    : personalization.occupation || 'Private on this device';
  const hasCloudAccount = FEATURES.auth && isClerkSignedIn;

  useEffect(() => {
    if (isCloudMode && isClerkSignedIn) {
      void loadConversations();
    }
  }, [isCloudMode, isClerkSignedIn, loadConversations]);

  const push = useCallback(
    (path: string) => () => router.push(path as Parameters<typeof router.push>[0]),
    [router],
  );

  const handleManageSubscription = useCallback(() => {
    router.push('/(app)/settings/cloud-billing' as Parameters<typeof router.push>[0]);
  }, [router]);

  const handleSignOut = useCallback(() => {
    confirmSignOut(deviceAccounts, cloudEmail);
  }, [cloudEmail, deviceAccounts]);

  return (
    <SettingsScreenShell title="Profile">
      <View style={{ gap: 18 }}>
        <View
          style={{
            borderRadius: 18,
            backgroundColor: colors.surfaceElevated,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 18,
            alignItems: 'center',
            gap: 12,
          }}
        >
          <UserAvatar
            size={76}
            uri={isCloudMode ? cloudProfileAvatar : null}
            initials={displayName}
            testID="profile-avatar"
          />
          <View style={{ alignItems: 'center', gap: 3 }}>
            <Text
              numberOfLines={1}
              style={{ color: colors.textPrimary, fontSize: typeScale.title2, fontWeight: '700' }}
            >
              {displayName}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: colors.textMuted, fontSize: typeScale.subhead }}
            >
              {subtitle}
            </Text>
          </View>
          <View
            style={{
              alignSelf: 'stretch',
              borderTopWidth: 1,
              borderTopColor: colors.border,
              paddingTop: 14,
              flexDirection: 'row',
              justifyContent: 'space-around',
            }}
          >
            <ProfileStat
              icon={MessageSquare}
              label="Chats"
              value={totalChats}
              color={colors.textSecondary}
            />
            <ProfileStat
              icon={BarChart3}
              label="Messages"
              value={totalMessages}
              color={colors.textSecondary}
            />
          </View>
        </View>

        {!isCloudMode ? (
          <View>
            <SectionTitle title="Local settings" />
            <ProfileGroup>
              <ProfileRow
                icon={Sparkles}
                label="Personalization"
                onPress={push('/(app)/settings/personalization')}
              />
              <ProfileRow icon={Brain} label="Memory" onPress={push('/(app)/settings/memory')} />
              <ProfileRow
                icon={Shield}
                label={SAFETY_SCREEN_TITLE}
                onPress={push('/(app)/settings/safety-security')}
              />
              <ProfileRow
                icon={Database}
                isLast
                label={DATA_CONTROLS_SCREEN_TITLE}
                onPress={push('/(app)/settings/data-controls')}
              />
            </ProfileGroup>
          </View>
        ) : null}

        {isCloudMode && hasCloudAccount ? (
          <View>
            <SectionTitle title="AGI Cloud" />
            <ProfileGroup>
              <ProfileRow
                icon={NATIVE_PURCHASES_AVAILABLE ? CreditCard : BadgeCheck}
                label={SUBSCRIPTION_SCREEN_TITLE}
                onPress={handleManageSubscription}
                value={NATIVE_PURCHASES_AVAILABLE ? 'Manage' : 'Details'}
              />
              <ProfileRow
                icon={Shield}
                label={SECURITY_LOGIN_SCREEN_TITLE}
                onPress={push('/(app)/settings/account-security')}
                value="Manage"
              />
              <ProfileRow
                icon={LogOut}
                isLast
                label="Log out"
                onPress={handleSignOut}
                tone="danger"
              />
            </ProfileGroup>
          </View>
        ) : null}

        {!isCloudMode ? (
          <View
            style={{
              borderRadius: 16,
              backgroundColor: colors.surfaceElevated,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 14,
              flexDirection: 'row',
              gap: 12,
              alignItems: 'flex-start',
            }}
          >
            <UserRound size={19} color={colors.textSecondary} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text
                style={{ color: colors.textPrimary, fontSize: typeScale.body, fontWeight: '700' }}
              >
                Local profile
              </Text>
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: typeScale.footnote,
                  lineHeight: 19,
                }}
              >
                Your local profile, chats, and memory stay separate from AGI Cloud.
              </Text>
            </View>
          </View>
        ) : null}

        {isCloudMode && !hasCloudAccount ? (
          <View
            style={{
              borderRadius: 16,
              backgroundColor: colors.surfaceElevated,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 14,
              flexDirection: 'row',
              gap: 12,
              alignItems: 'flex-start',
            }}
          >
            <UserRound size={19} color={colors.textSecondary} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text
                style={{ color: colors.textPrimary, fontSize: typeScale.body, fontWeight: '700' }}
              >
                AGI Cloud profile
              </Text>
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: typeScale.footnote,
                  lineHeight: 19,
                }}
              >
                Your Cloud profile, chats and memory stay separate from Local Mode.
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </SettingsScreenShell>
  );
}

function SectionTitle({ title }: { title: string }) {
  const colors = useThemeColors();
  return (
    <Text
      style={{
        color: colors.textMuted,
        fontSize: typeScale.footnote,
        fontWeight: '600',
        marginBottom: 8,
        paddingHorizontal: 2,
      }}
    >
      {title}
    </Text>
  );
}

function ProfileGroup({ children }: { children: React.ReactNode }) {
  const colors = useThemeColors();
  return (
    <View
      style={{
        borderRadius: 14,
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

function ProfileRow({
  icon: Icon,
  isLast,
  label,
  onPress,
  tone = 'default',
  value,
}: ProfileRowProps) {
  const colors = useThemeColors();
  const tint = tone === 'danger' ? colors.agentError : colors.textSecondary;
  return (
    <PressableBox
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[label, value].filter(Boolean).join('. ')}
      style={{
        minHeight: 52,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: colors.border,
      }}
    >
      <Icon size={19} color={tint} />
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          color: tone === 'danger' ? colors.agentError : colors.textPrimary,
          fontSize: typeScale.body,
        }}
      >
        {label}
      </Text>
      {value ? (
        <Text
          numberOfLines={1}
          style={{ color: colors.textMuted, fontSize: typeScale.footnote, maxWidth: 110 }}
        >
          {value}
        </Text>
      ) : null}
      {/* Log out raises a confirm Alert instead of pushing a screen, so the
          danger tone carries no chevron, matching the Settings root. */}
      {tone === 'danger' ? null : <ChevronRight size={17} color={colors.textMuted} />}
    </PressableBox>
  );
}

function ProfileStat({
  color,
  icon: Icon,
  label,
  value,
}: {
  color: string;
  icon: LucideIcon;
  label: string;
  value: number;
}) {
  const colors = useThemeColors();
  return (
    <View style={{ alignItems: 'center', gap: 5, minWidth: 86 }}>
      <Icon size={18} color={color} />
      <Text
        style={{
          color: colors.textPrimary,
          fontSize: typeScale.title2,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
      <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>{label}</Text>
    </View>
  );
}

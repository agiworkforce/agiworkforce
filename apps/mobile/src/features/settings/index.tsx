import { useCallback, useMemo, useState } from 'react';
import { Alert, View, ScrollView } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { useUser } from '@clerk/expo';
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  ChevronRight,
  Code2,
  Database,
  HardDrive,
  Info,
  KeyRound,
  LogOut,
  Mic,
  Shield,
  SlidersHorizontal,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import type { PostAuthDestination } from '@/src/features/auth/services/postAuthIntent';
import {
  ACCOUNT_PICKER_ROUTE,
  ACCOUNT_PICKER_VIEW,
} from '@/src/features/accounts/accountNavigation';
import {
  CloudAccountRequired,
  SettingsGroup,
  SettingsRow as AccountSettingsRow,
  SettingsScreenShell,
} from './Common';
import { UserAvatar } from '@/src/shared/components/UserAvatar';
import { CLOUD_CODE_SCREEN_TITLE } from '@/src/features/cloud-code/presentation';
import {
  ACCOUNT_SCREEN_TITLE,
  CUSTOMIZE_SCREEN_TITLE,
  DATA_CONTROLS_SCREEN_TITLE,
  GENERAL_SCREEN_TITLE,
  NOTIFICATIONS_SCREEN_TITLE,
  PROFILE_SCREEN_TITLE,
  SAFETY_SCREEN_TITLE,
  SECURITY_LOGIN_SCREEN_TITLE,
  PRIVACY_POLICY_LABEL,
  SWITCH_ACCOUNT_SCREEN_TITLE,
  TERMS_OF_SERVICE_LABEL,
} from '@/src/features/settings/screenTitles';
import { searchSettingsPages } from '@/src/features/search/mobileDestinations';
import { destinationScope } from '@/src/features/shell/destinationScope';
import { SettingsSearchField, SettingsSearchResults } from '@/src/features/settings/SettingsSearch';
import { settingsSearchEntries } from '@/src/features/settings/settingsSearchEntries';
import { useOpenCloudRoute } from '@/src/features/settings/useOpenCloudRoute';
import { useImageModelChoosable } from '@/src/features/settings/media/useImageModelChoosable';
import { FEATURES } from '@/lib/v1FeatureFlags';
import {
  EXPORT_DIAGNOSTICS_LABEL,
  HELP_CENTER_LABEL,
  HELP_CENTER_PATH,
  PRIVACY_POLICY_PATH,
  SETTINGS_INFO_MENU_TITLE,
  TERMS_OF_SERVICE_PATH,
  settingsInfoMenuActions,
} from '@/src/features/settings/settingsInfoMenu';
import { useProfileIdentity } from '@/src/features/settings/cloud-account/useProfileIdentity';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { openOrAlert } from '@/src/features/settings/cloud-privacy/privacyCenterLinks';
import { useTheme, useThemeColors, cardRadius } from '@/src/ui/theme';
import { ROW_LABEL_TEXT_SCALE_LIMIT, typeScale } from '@/src/ui/theme/tokens';
import { useLargeTextRows } from '@/src/shared/hooks/useLargeTextRows';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { useHeaderWindowInsets } from '@/src/platform/windowControls';
import { useAppModeSwitch } from '@/src/features/chat/hooks/useAppModeSwitch';
import { ModeToggle } from '@/src/features/chat/components/ModeToggle';
import { useActionMenu } from '@/src/shared/hooks/useActionMenu';
import { ActionMenuSheet } from '@/src/features/conversation-actions/RenameConversationModal';
import {
  confirmMobileDiagnosticsShare,
  shareMobileDiagnostics,
} from '@/src/features/settings/diagnostics';
import {
  activeDeviceAccount,
  deviceAccountErrorMessage,
  planSignOutHandover,
} from '@/src/features/accounts/deviceAccounts';
import { useDeviceAccounts } from '@/src/features/accounts/useDeviceAccounts';
import {
  AccountSwitchOverlay,
  DeviceAccountsCard,
} from '@/src/features/accounts/components/DeviceAccountsCard';

interface SettingsRow {
  key: string;
  label: string;
  /** Extra search words; the label alone does not say everything the page holds. */
  keywords?: readonly string[];
  icon: LucideIcon;
  subtitle?: string;
  value?: string;
  avatar?: { uri?: string | null; initials: string };
  hint?: string;
  tone?: 'default' | 'danger';
  route?: string;
  onPress: () => void;
}

interface SettingsSection {
  title?: string;
  scope?: 'cloud';
  rows: SettingsRow[];
}

function SectionCard({ section }: { section: SettingsSection }) {
  const colors = useThemeColors();
  return (
    <View style={{ marginBottom: 24 }}>
      <View
        style={{
          borderRadius: cardRadius,
          backgroundColor: colors.surfaceElevated,
          overflow: 'hidden',
        }}
      >
        {section.rows.map((row, index) => (
          <SettingsListRow key={row.key} row={row} isLast={index === section.rows.length - 1} />
        ))}
      </View>
    </View>
  );
}

const ROW_AVATAR_SIZE = 28;

function SettingsListRow({ row, isLast }: { row: SettingsRow; isLast: boolean }) {
  const colors = useThemeColors();
  const Icon = row.icon;
  const tint = row.tone === 'danger' ? colors.agentError : colors.textSecondary;
  const stacked = useLargeTextRows();
  const labelColor = row.tone === 'danger' ? colors.agentError : colors.textPrimary;

  // A hard 130pt cut most real email addresses off mid-domain. Let the value
  // take the space the label does not need, and cap font scaling so the row
  // still fits at accessibility sizes.
  const value = row.value ? (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={2}
      style={{
        color: colors.textMuted,
        fontSize: typeScale.footnote,
        flexShrink: 1,
        textAlign: stacked ? 'left' : 'right',
      }}
    >
      {row.value}
    </Text>
  ) : null;
  const subtitle = row.subtitle ? (
    <Text
      testID={`settings-row-subtitle-${row.key}`}
      numberOfLines={stacked ? undefined : 1}
      maxFontSizeMultiplier={ROW_LABEL_TEXT_SCALE_LIMIT}
      style={{ color: colors.textMuted, fontSize: typeScale.footnote, marginTop: 1 }}
    >
      {row.subtitle}
    </Text>
  ) : null;
  const leading = row.avatar ? (
    <UserAvatar
      size={ROW_AVATAR_SIZE}
      uri={row.avatar.uri}
      initials={row.avatar.initials}
      testID={`settings-row-avatar-${row.key}`}
    />
  ) : (
    <Icon size={19} color={tint} strokeWidth={1.8} />
  );

  return (
    <Pressable
      onPress={row.onPress}
      accessibilityRole="button"
      accessibilityLabel={[row.label, row.value].filter(Boolean).join('. ')}
      accessibilityHint={row.hint ?? row.subtitle ?? `Opens ${row.label}`}
      style={{
        minHeight: row.subtitle ? 58 : 50,
        paddingHorizontal: 14,
        paddingVertical: stacked || row.subtitle ? 8 : 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: colors.border,
      }}
    >
      {leading}
      {stacked ? (
        <View testID={`settings-row-text-${row.key}`} style={{ flex: 1, minWidth: 0 }}>
          <Text
            testID={`settings-row-label-${row.key}`}
            maxFontSizeMultiplier={ROW_LABEL_TEXT_SCALE_LIMIT}
            style={{ color: labelColor, fontSize: typeScale.body }}
          >
            {row.label}
          </Text>
          {subtitle}
          {value ? (
            <View
              testID={`settings-row-detail-${row.key}`}
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 8,
                marginTop: 2,
              }}
            >
              {value}
            </View>
          ) : null}
        </View>
      ) : row.subtitle ? (
        <>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              testID={`settings-row-label-${row.key}`}
              numberOfLines={1}
              style={{ color: labelColor, fontSize: typeScale.body }}
            >
              {row.label}
            </Text>
            {subtitle}
          </View>
          {value}
        </>
      ) : (
        <>
          <Text
            testID={`settings-row-label-${row.key}`}
            numberOfLines={1}
            style={{
              flexGrow: 1,
              flexShrink: 0,
              color: labelColor,
              fontSize: typeScale.body,
            }}
          >
            {row.label}
          </Text>
          {value}
        </>
      )}
      {/* A danger row is terminal, Log Out raises a confirm Alert, it does not
          push a screen. A chevron there advertises navigation that never
          happens, so it is suppressed for the whole tone. */}
      {row.tone === 'danger' ? null : <ChevronRight size={17} color={colors.textMuted} />}
    </Pressable>
  );
}

const HEADER_SLOT_SIZE = 44;
const ABOUT_ROUTE = '/(app)/about';
const FEEDBACK_ROUTE = '/(app)/feedback';
const STORAGE_ROUTE = '/(app)/settings/storage';
const PRIVACY_ROUTE = '/(app)/settings/cloud-privacy';
const SETTINGS_ROUTE = '/(app)/settings';
const MEDIA_ROUTE = '/(app)/settings/media';
const DEVICE_INTEGRATIONS_ROUTE = '/(app)/settings/integrations';
const SIGN_IN_PLACEHOLDER = 'Sign in';
const CHECKING_PLACEHOLDER = 'Checking…';

// These pages hand their Back control a place to return to, so a result
// opened from search lands on Settings again, like the row that used to open
// them.
const RETURNS_TO_SETTINGS = new Set<string>([FEEDBACK_ROUTE, STORAGE_ROUTE]);

function HeaderCircleButton({
  onPress,
  accessibilityLabel,
  icon: Icon,
}: {
  onPress: () => void;
  accessibilityLabel: string;
  icon: LucideIcon;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({
        width: HEADER_SLOT_SIZE,
        height: HEADER_SLOT_SIZE,
        borderRadius: HEADER_SLOT_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceHover : colors.surfaceElevated,
      })}
    >
      <Icon size={20} color={colors.textSecondary} />
    </Pressable>
  );
}

export default function SettingsTabScreen() {
  const router = useRouter();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const insets = useSafeAreaInsets();
  const headerWindowInsets = useHeaderWindowInsets();
  const { appMode, cloudUnlocked, switchToLocal, switchToCloud } = useAppModeSwitch();
  const isCloud = appMode === 'cloud';
  const selectMode = useCallback(
    (mode: 'local' | 'cloud') => () => {
      if (mode === appMode) return;
      if (mode === 'cloud') switchToCloud();
      else switchToLocal();
    },
    [appMode, switchToCloud, switchToLocal],
  );
  const { user: clerkUser } = useUser();
  const identity = useProfileIdentity();
  const signOut = useAuthStore((s) => s.signOut);
  const isClerkLoaded = useAuthStore((s) => s.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const openCloudRoute = useOpenCloudRoute();
  const hasClerkSession = clerkUser != null;
  const deviceAccounts = useDeviceAccounts();
  const signedInAccount = deviceAccounts.multiSession ? activeDeviceAccount(deviceAccounts) : null;
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const infoMenu = useActionMenu();
  const imageModelChoosable = useImageModelChoosable();

  const push = useCallback(
    (path: string) => () => router.push(path as Parameters<typeof router.push>[0]),
    [router],
  );
  const pushTo = useCallback((path: string) => ({ route: path, onPress: push(path) }), [push]);
  const cloudTo = useCallback(
    (path: PostAuthDestination) => ({ route: path as string, onPress: openCloudRoute(path) }),
    [openCloudRoute],
  );
  const pushWithReturn = useCallback(
    (path: string) => () =>
      router.push({
        pathname: path,
        params: { returnTo: SETTINGS_ROUTE },
      } as Parameters<typeof router.push>[0]),
    [router],
  );
  const closeSettings = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.navigate('/(app)/(tabs)/chat' as Parameters<typeof router.navigate>[0]);
    }
  }, [router]);

  const [searchQuery, setSearchQuery] = useState('');
  const isSearching = searchQuery.trim().length > 0;
  const openSearchResult = useCallback(
    (route: string) => {
      if (destinationScope(route) === 'cloud') {
        openCloudRoute(route as PostAuthDestination)();
        return;
      }
      if (RETURNS_TO_SETTINGS.has(route)) {
        pushWithReturn(route)();
        return;
      }
      router.push(route as Parameters<typeof router.push>[0]);
    },
    [openCloudRoute, pushWithReturn, router],
  );

  const handleSignOut = useCallback(() => {
    const handover = planSignOutHandover(deviceAccounts);
    const message = signedInAccount
      ? handover
        ? `Log out of ${signedInAccount.email} on this device? You will continue as ${handover.next.email}.`
        : `Log out of ${signedInAccount.email} on this device?`
      : 'Log out of AGI Cloud on this device?';
    Alert.alert('Log Out', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () =>
          void signOut().catch((error: unknown) => {
            Alert.alert('Log out failed', deviceAccountErrorMessage(error, 'sign-out'));
          }),
      },
    ]);
  }, [deviceAccounts, signOut, signedInAccount]);

  const handleExportDiagnostics = useCallback(() => {
    void confirmMobileDiagnosticsShare()
      .then((confirmed) =>
        confirmed
          ? shareMobileDiagnostics().then((summary) => Alert.alert('Diagnostics exported', summary))
          : undefined,
      )
      .catch(() =>
        Alert.alert(
          'Diagnostics export failed',
          'Could not prepare the diagnostics bundle. Try again.',
        ),
      );
  }, []);

  const openWebPage = useCallback(
    (path: string) => () => {
      void openOrAlert(() => openWebContentPage(path));
    },
    [],
  );
  const infoMenuHandlers = useMemo(
    () => ({
      helpCenter: openWebPage(HELP_CENTER_PATH),
      privacyCenter: push(PRIVACY_ROUTE),
      termsOfService: openWebPage(TERMS_OF_SERVICE_PATH),
      privacyPolicy: openWebPage(PRIVACY_POLICY_PATH),
      reportProblem: pushWithReturn(FEEDBACK_ROUTE),
      exportDiagnostics: handleExportDiagnostics,
      about: push(ABOUT_ROUTE),
    }),
    [handleExportDiagnostics, openWebPage, push, pushWithReturn],
  );
  const openInfoMenu = useCallback(
    () =>
      infoMenu.open(
        SETTINGS_INFO_MENU_TITLE,
        settingsInfoMenuActions(infoMenuHandlers, appVersion),
      ),
    [appVersion, infoMenu, infoMenuHandlers],
  );

  const accountValue = !isClerkLoaded
    ? CHECKING_PLACEHOLDER
    : isClerkSignedIn
      ? undefined
      : SIGN_IN_PLACEHOLDER;
  const signedInEmail = signedInAccount?.email ?? identity.email;

  const sections = useMemo<SettingsSection[]>(() => {
    const accountRows: SettingsRow[] = isCloud
      ? [
          {
            key: 'account',
            label: ACCOUNT_SCREEN_TITLE,
            icon: UserRound,
            ...(isClerkSignedIn
              ? {
                  value: identity.displayName,
                  avatar: { uri: identity.avatarUri, initials: identity.displayName },
                }
              : { value: accountValue }),
            ...cloudTo('/(app)/settings/account'),
          },
          ...(isClerkSignedIn
            ? [
                {
                  key: 'switch-account',
                  label: SWITCH_ACCOUNT_SCREEN_TITLE,
                  icon: ArrowLeftRight,
                  value: signedInEmail,
                  onPress: () => router.push(ACCOUNT_PICKER_ROUTE),
                },
              ]
            : []),
        ]
      : [
          {
            key: 'profile',
            label: PROFILE_SCREEN_TITLE,
            icon: UserRound,
            value: identity.displayName,
            avatar: { initials: identity.displayName },
            ...pushTo('/(app)/profile'),
          },
        ];

    return [
      { rows: accountRows },
      {
        rows: [
          {
            key: 'customize',
            label: CUSTOMIZE_SCREEN_TITLE,
            icon: BookOpen,
            subtitle: isCloud
              ? 'Personality, memory, connectors and more'
              : 'Personality, memory and more',
            ...pushTo('/(app)/customize'),
          },
        ],
      },
      {
        rows: [
          {
            key: 'general',
            label: GENERAL_SCREEN_TITLE,
            icon: SlidersHorizontal,
            ...pushTo('/(app)/settings/general'),
          },
          {
            key: 'notifications',
            label: NOTIFICATIONS_SCREEN_TITLE,
            icon: Bell,
            ...pushTo('/(app)/settings/notifications'),
          },
          { key: 'voice', label: 'Voice', icon: Mic, ...pushTo('/(app)/settings/voice') },
          {
            key: 'safety',
            label: SAFETY_SCREEN_TITLE,
            icon: Shield,
            ...pushTo('/(app)/settings/safety-security'),
          },
          ...(isCloud
            ? [
                {
                  key: 'security-login',
                  label: SECURITY_LOGIN_SCREEN_TITLE,
                  icon: KeyRound,
                  value: accountValue,
                  ...cloudTo('/(app)/settings/account-security'),
                },
              ]
            : []),
          {
            key: 'code',
            label: CLOUD_CODE_SCREEN_TITLE,
            icon: Code2,
            ...pushTo('/(app)/settings/code'),
          },
          {
            key: 'storage',
            label: 'Storage',
            icon: HardDrive,
            route: STORAGE_ROUTE,
            onPress: pushWithReturn(STORAGE_ROUTE),
          },
          {
            key: 'data-controls',
            label: DATA_CONTROLS_SCREEN_TITLE,
            icon: Database,
            ...pushTo('/(app)/settings/data-controls'),
          },
        ],
      },
      ...(isClerkSignedIn || hasClerkSession
        ? [
            {
              rows: [
                {
                  key: 'logout',
                  label: 'Log Out',
                  icon: LogOut,
                  tone: 'danger' as const,
                  value: signedInAccount?.email,
                  hint: signedInAccount
                    ? `Signs ${signedInAccount.email} out on this device`
                    : 'Signs you out on this device',
                  onPress: handleSignOut,
                },
              ],
            },
          ]
        : []),
    ];
  }, [
    accountValue,
    cloudTo,
    handleSignOut,
    hasClerkSession,
    identity.avatarUri,
    identity.displayName,
    isClerkSignedIn,
    isCloud,
    pushTo,
    pushWithReturn,
    router,
    signedInAccount,
    signedInEmail,
  ]);

  // Search covers every page, not only the rows drawn above. These are the
  // entries that open a link or an action instead of a route.
  const searchActions = useMemo<SettingsSection[]>(
    () => [
      {
        title: 'Help',
        rows: [
          { key: 'help-center', label: HELP_CENTER_LABEL, onPress: infoMenuHandlers.helpCenter },
          {
            key: 'terms-of-service',
            label: TERMS_OF_SERVICE_LABEL,
            onPress: infoMenuHandlers.termsOfService,
          },
          {
            key: 'privacy-policy',
            label: PRIVACY_POLICY_LABEL,
            onPress: infoMenuHandlers.privacyPolicy,
          },
          {
            key: 'export-diagnostics',
            label: EXPORT_DIAGNOSTICS_LABEL,
            onPress: handleExportDiagnostics,
          },
        ].map((row) => ({ ...row, icon: Info })),
      },
      ...(isCloud && isClerkSignedIn
        ? [
            {
              title: ACCOUNT_SCREEN_TITLE,
              rows: [
                {
                  key: 'switch-account',
                  label: SWITCH_ACCOUNT_SCREEN_TITLE,
                  icon: ArrowLeftRight,
                  onPress: () => router.push(ACCOUNT_PICKER_ROUTE),
                },
              ],
            },
          ]
        : []),
    ],
    [handleExportDiagnostics, infoMenuHandlers, isClerkSignedIn, isCloud, router],
  );
  // A page that would offer nothing is not a result: Media needs a choosable
  // image model, Device Integrations ships with Connectors.
  const unavailableRoutes = useMemo(
    () =>
      new Set<string>([
        ...(FEATURES.imageGen && imageModelChoosable ? [] : [MEDIA_ROUTE]),
        ...(FEATURES.connectors ? [] : [DEVICE_INTEGRATIONS_ROUTE]),
      ]),
    [imageModelChoosable],
  );
  const searchResults = useMemo(
    () =>
      settingsSearchEntries({
        query: searchQuery,
        pages: searchSettingsPages(searchQuery, appMode).filter(
          (page) => !unavailableRoutes.has(page.route),
        ),
        sections: searchActions,
        openRoute: openSearchResult,
        cloudValue: accountValue,
      }),
    [accountValue, appMode, openSearchResult, searchActions, searchQuery, unavailableRoutes],
  );

  if (view === ACCOUNT_PICKER_VIEW) {
    const canListAccounts =
      isClerkSignedIn && deviceAccounts.multiSession && deviceAccounts.accounts.length > 0;
    return (
      <SettingsScreenShell
        title={SWITCH_ACCOUNT_SCREEN_TITLE}
        backHref="/(app)/(tabs)/chat"
        overlay={<AccountSwitchOverlay />}
      >
        {canListAccounts ? (
          <DeviceAccountsCard accounts={deviceAccounts} />
        ) : !isClerkLoaded || (!isClerkSignedIn && !hasClerkSession) ? (
          <CloudAccountRequired
            isLoading={!isClerkLoaded}
            onSignIn={() => router.push(beginCloudPostAuthIntent())}
          />
        ) : (
          <SettingsGroup footnote="Log out on this phone, then sign in with the account you want to use.">
            <AccountSettingsRow
              label="Log Out"
              icon={LogOut}
              onPress={handleSignOut}
              isLast
              destructive
            />
          </SettingsGroup>
        )}
      </SettingsScreenShell>
    );
  }

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: pageBackground }}>
      {/* The header sits outside the ScrollView so the close control stays
          pinned, otherwise X would scroll away and leave no visible way out. */}
      <View
        style={{
          paddingHorizontal: 16,
          ...(headerWindowInsets.leading > 0
            ? { paddingStart: 16 + headerWindowInsets.leading }
            : null),
          ...(headerWindowInsets.trailing > 0
            ? { paddingEnd: 16 + headerWindowInsets.trailing }
            : null),
          paddingTop: Math.max(24, insets.top / 2),
          paddingBottom: 16,
        }}
      >
        <View
          style={{
            minHeight: 42,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <HeaderCircleButton
            onPress={closeSettings}
            accessibilityLabel="Close settings"
            icon={X}
          />
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              flex: 1,
              color: colors.textPrimary,
              fontSize: typeScale.headline,
              fontWeight: '600',
              textAlign: 'center',
            }}
          >
            Settings
          </Text>
          <HeaderCircleButton
            onPress={openInfoMenu}
            accessibilityLabel={SETTINGS_INFO_MENU_TITLE}
            icon={Info}
          />
        </View>
      </View>

      <ScrollView
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          ...contentColumn('reading'),
          paddingHorizontal: 16,
          paddingBottom: 36,
        }}
      >
        <SettingsSearchField value={searchQuery} onChange={setSearchQuery} />

        {isSearching ? (
          <SettingsSearchResults query={searchQuery} results={searchResults} />
        ) : (
          <>
            <View style={{ marginBottom: 16 }}>
              <ModeToggle
                mode={appMode}
                cloudUnlocked={cloudUnlocked}
                onTapLocal={selectMode('local')}
                onTapCloud={selectMode('cloud')}
              />
            </View>

            {sections.map((section) => (
              <SectionCard key={section.rows[0]?.key} section={section} />
            ))}
          </>
        )}
      </ScrollView>
      <ActionMenuSheet menu={infoMenu.menu} dismissLabel="Dismiss help menu" />
      <AccountSwitchOverlay />
    </SafeAreaView>
  );
}

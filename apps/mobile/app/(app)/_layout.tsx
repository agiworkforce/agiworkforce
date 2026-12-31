import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Drawer, type DrawerContentComponentProps } from 'expo-router/drawer';
import { DrawerContent } from '@/src/features/drawer/components/DrawerContent';
import { ContinuityIntro } from '@/src/features/continuity';
import { AppLockOffer } from '@/src/features/auth/components/AppLockOffer';
import { IdleAccountGate } from '@/src/features/auth/components/IdleAccountCover';
import { useDeviceRegistryHeartbeat } from '@/src/features/device-registry';
import { useThemeColors } from '@/src/ui/theme';
import { useTabletLayout } from '@/src/shared/hooks/useTabletLayout';
import { SceneStatusBar } from '@/src/ui/SceneStatusBar';
import { DrawerSceneTouchGuard, drawerGestureOptions, isDrawerOpen } from '@/src/features/shell';
import { WorkspaceMfaBanner } from '@/src/features/settings/account-security/WorkspaceMfaBanner';
import { useReleaseUpdateNotice } from '@/src/features/release-state/releaseUpdateNotice';
import { ServiceNoticesBanner } from '@/src/features/service-notices/ServiceNoticesBanner';
import { LocalDataResetNotice } from '@/src/features/edge-cases/components/LocalDataResetNotice';
import {
  usePromptCoordinatorSignals,
  usePromptHold,
} from '@/src/features/onboarding/promptCoordinator';
import { resumeFeedbackQueue } from '@/services/feedbackQueue';
import { useChatStore } from '@/stores/chatStore';
import { useSessionIdleLimit } from '@/src/features/auth/hooks/useSessionIdleLimit';

export { default as ErrorBoundary } from './error';

const HIDDEN = { drawerItemStyle: { display: 'none' as const } };
// The settings pages sit on a native stack whose edge swipe goes Back; the
// drawer's own edge swipe would claim the same drag.
const SETTINGS_STACK = { ...HIDDEN, swipeEnabled: false };
// A full-screen page takes the whole window even where the sidebar is
// permanent: the camera pages lay out against the window size.
const FULL_SCREEN = { ...HIDDEN, drawerType: 'front' as const };
// Voice, camera and scan are always dark and ask for light status bar text; the
// themed drawer pulled over them would sit under that light text.
const DARK_SCREEN = { ...FULL_SCREEN, swipeEnabled: false };

// The permanent sidebar draws itself open whatever the drawer state says, so an
// open state left from the overlay would come back open when the window narrows.
function AppDrawerContent(props: DrawerContentComponentProps) {
  const { usesPersistentDrawer } = useTabletLayout();
  const staleOpen = usesPersistentDrawer && isDrawerOpen(props.state);
  const { navigation } = props;
  useEffect(() => {
    if (staleOpen) navigation.closeDrawer();
  }, [staleOpen, navigation]);
  return <DrawerContent {...props} />;
}

export default function AppLayout() {
  const colors = useThemeColors();
  const { drawerWidth, usesPersistentDrawer } = useTabletLayout();
  const gestures = drawerGestureOptions({ usesPersistentDrawer });
  const streaming = useChatStore((state) => state.isStreaming);
  useDeviceRegistryHeartbeat();
  usePromptCoordinatorSignals();
  usePromptHold(streaming, 'stream');
  const { noteTouch, hidden, retry } = useSessionIdleLimit();
  useReleaseUpdateNotice();
  useEffect(resumeFeedbackQueue, []);

  return (
    <View style={{ flex: 1 }} onStartShouldSetResponderCapture={noteTouch}>
      <IdleAccountGate hidden={hidden} onRetry={retry}>
        <ServiceNoticesBanner />
        <SafeAreaProvider>
          <Drawer
            backBehavior="history"
            drawerContent={(props) => <AppDrawerContent {...props} />}
            screenLayout={({ navigation, children }) => (
              <DrawerSceneTouchGuard
                navigation={navigation}
                usesPersistentDrawer={usesPersistentDrawer}
              >
                <SceneStatusBar>{children}</SceneStatusBar>
              </DrawerSceneTouchGuard>
            )}
            screenOptions={{
              headerShown: false,
              drawerType: gestures.drawerType,
              // The drawer container is animated on the UI thread. A style that changes with the theme
              // re-commits it on a Local/Cloud switch and resets its position, leaving a closed drawer
              // drawn open, so DrawerContent paints the themed background and border.
              drawerStyle: {
                width: drawerWidth,
                backgroundColor: colors.transparent,
                borderRightColor: colors.transparent,
                borderRightWidth: 0,
              },
              overlayColor: colors.scrim,
              swipeEnabled: gestures.swipeEnabled,
              swipeEdgeWidth: gestures.swipeEdgeWidth,
              swipeMinDistance: gestures.swipeMinDistance,
            }}
          >
            <Drawer.Screen name="index" options={HIDDEN} />

            <Drawer.Screen name="(tabs)" options={HIDDEN} />

            <Drawer.Screen name="chats/index" options={HIDDEN} />
            <Drawer.Screen name="search" options={HIDDEN} />
            <Drawer.Screen name="artifacts/index" options={HIDDEN} />
            <Drawer.Screen name="library/index" options={HIDDEN} />
            <Drawer.Screen name="connectors/index" options={HIDDEN} />
            <Drawer.Screen name="connectors/[id]" options={HIDDEN} />
            <Drawer.Screen name="connectors/oauth" options={HIDDEN} />
            <Drawer.Screen name="connectors/bank-complete" options={HIDDEN} />
            <Drawer.Screen name="github/installed" options={HIDDEN} />
            <Drawer.Screen name="skills/index" options={HIDDEN} />
            <Drawer.Screen name="skills/[name]" options={HIDDEN} />
            <Drawer.Screen name="customize/index" options={HIDDEN} />
            <Drawer.Screen name="plugins/index" options={HIDDEN} />
            <Drawer.Screen name="plugins/[id]" options={HIDDEN} />
            <Drawer.Screen name="plugins/sources" options={HIDDEN} />
            <Drawer.Screen name="sites/index" options={HIDDEN} />
            <Drawer.Screen name="sites/[token]" options={HIDDEN} />
            <Drawer.Screen name="projects/notebook/[id]" options={HIDDEN} />
            <Drawer.Screen name="schedules/triggers/[id]" options={HIDDEN} />
            <Drawer.Screen name="reports/index" options={HIDDEN} />

            <Drawer.Screen name="chat/[id]" options={HIDDEN} />

            <Drawer.Screen name="projects/[id]" options={HIDDEN} />
            <Drawer.Screen name="projects/settings/[id]" options={HIDDEN} />
            <Drawer.Screen name="projects/shared/[id]" options={HIDDEN} />
            <Drawer.Screen name="study" options={HIDDEN} />
            <Drawer.Screen name="shared/index" options={HIDDEN} />

            <Drawer.Screen name="tasks" options={HIDDEN} />

            <Drawer.Screen name="companion/index" options={HIDDEN} />
            <Drawer.Screen name="companion/agent/[id]" options={HIDDEN} />
            <Drawer.Screen name="companion/code/[threadId]" options={HIDDEN} />
            <Drawer.Screen name="cloud-code/index" options={HIDDEN} />
            <Drawer.Screen name="cloud-code/[sessionId]" options={HIDDEN} />

            <Drawer.Screen name="profile/index" options={HIDDEN} />

            <Drawer.Screen name="schedules/index" options={HIDDEN} />
            <Drawer.Screen name="schedules/create" options={HIDDEN} />
            <Drawer.Screen name="schedules/runs" options={HIDDEN} />

            <Drawer.Screen name="settings" options={SETTINGS_STACK} />

            <Drawer.Screen name="notifications/index" options={HIDDEN} />

            <Drawer.Screen name="support/index" options={HIDDEN} />
            <Drawer.Screen name="support/[ticketId]" options={HIDDEN} />
            <Drawer.Screen name="feedback" options={HIDDEN} />
            <Drawer.Screen name="about" options={HIDDEN} />
            <Drawer.Screen name="camera" options={DARK_SCREEN} />
            <Drawer.Screen name="compare" options={HIDDEN} />
            <Drawer.Screen name="scan" options={DARK_SCREEN} />
            <Drawer.Screen name="translate" options={HIDDEN} />
            <Drawer.Screen name="voice" options={DARK_SCREEN} />
            <Drawer.Screen name="widget-setup" options={HIDDEN} />
            <Drawer.Screen name="open/[target]/[id]" options={HIDDEN} />
            <Drawer.Screen name="agents/index" options={HIDDEN} />
            <Drawer.Screen name="agents/[id]" options={HIDDEN} />
            <Drawer.Screen name="images" options={HIDDEN} />
            <Drawer.Screen name="legal/licenses" options={HIDDEN} />
            <Drawer.Screen name="models" options={HIDDEN} />
            <Drawer.Screen name="plugins/installed" options={HIDDEN} />
            <Drawer.Screen name="reminder-review" options={HIDDEN} />
            <Drawer.Screen name="share-preview" options={HIDDEN} />
            <Drawer.Screen name="error" options={HIDDEN} />
          </Drawer>
          <ContinuityIntro />
          <WorkspaceMfaBanner />
          <LocalDataResetNotice />
          <AppLockOffer />
        </SafeAreaProvider>
      </IdleAccountGate>
    </View>
  );
}

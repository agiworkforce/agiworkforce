import { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Alert } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, RefreshCw, HelpCircle } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { QRScanner } from '@/src/features/companion/components/QRScanner';
import { PairingStatus } from '@/src/features/companion/components/PairingStatus';
import {
  CompanionDemoWalkthrough,
  useDemoStore,
} from '@/src/features/companion/components/CompanionDemoWalkthrough';
import {
  StaleApprovalBanner,
  DisconnectedDesktopBanner,
  ReconnectingBanner,
} from '@/src/features/companion/components/StatusBanners';
import {
  DisconnectedView,
  OfflineDesktopView,
  ConnectingView,
  ErrorView,
  SessionExpiredView,
} from '@/src/features/companion/components/ConnectionStateViews';
import { DesktopInfoCard } from '@/src/features/companion/components/DesktopInfoCard';
import { AccountComputersCard } from '@/src/features/companion/components/AccountComputersCard';
import {
  DesktopSetupChecklistView,
  useDispatchSetupStore,
} from '@/src/features/companion/components/DesktopSetupChecklistView';
import { ApprovalModal, useApprovalModal } from '@/src/shared/components/ApprovalModal';
import { canUseBillingPlanCapability } from '@agiworkforce/types';
import { useTierStore } from '@/src/features/billing/store';
import { useConnectionStore } from '@/stores/connectionStore';
import { subscribeRouteHandoffs, takeRouteHandoff } from '@/src/navigation/routeHandoff';
import { useAgentStore } from '@/stores/agentStore';
import {
  startHealthChecks,
  stopHealthChecks,
  stopReconnectRecovery,
  resumeReconnectCountdown,
  requestAgentRefresh,
  manualReconnect,
} from '@/services/companion';
import { setupCompanionNotifications } from '@/services/companionNotifications';
import { useTheme } from '@/src/ui/theme';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { FeatureUnavailable } from '@/src/shared/components/FeatureUnavailable';

const HEADER_BUTTON = { width: 44, height: 44 } as const;
const HEADER_SIDE_WIDTH = HEADER_BUTTON.width * 2;

export default function CompanionScreen() {
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const router = useRouter();
  const [showScanner, setShowScanner] = useState(false);
  const [showSetupAgain, setShowSetupAgain] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const hasSeenDemo = useDemoStore((s) => s.hasSeenDemo);
  const hasSeenDispatchSetup = useDispatchSetupStore((s) => s.hasSeenDispatchSetup);
  const {
    currentApproval,
    showApproval,
    handleApprove,
    handleReject,
    handleDismiss: approvalModalDismiss,
  } = useApprovalModal();

  const allApprovals = useAgentStore((s) => s.pendingApprovals);
  const pendingApprovals = useMemo(
    () => allApprovals.filter((r) => r.status === 'pending'),
    [allApprovals],
  );
  useEffect(() => {
    if (pendingApprovals.length > 0 && !currentApproval) {
      showApproval(pendingApprovals[0]);
    }
  }, [pendingApprovals, currentApproval, showApproval]);

  const {
    status,
    desktopName,
    desktopMetadata,
    error,
    pairingCode,
    reconnectCountdown,
    lastHeartbeatAt,
    lastHeartbeatLatencyMs,
    connectionQuality,
    connect,
    disconnect,
    clearError,
  } = useConnectionStore();

  const tier = useTierStore((s) => s.tier);
  const tierKnown = useTierStore((s) => s.lastRefreshedAt !== null);
  const planLacksRemoteControl =
    tierKnown &&
    pairingCode === null &&
    status !== 'connected' &&
    status !== 'stale' &&
    status !== 'reconnecting' &&
    !canUseBillingPlanCapability(tier, 'remote_control');

  useEffect(() => {
    const connectFromLink = () => {
      const code = takeRouteHandoff('companion-pairing-code');
      if (!code || !FEATURES.companion || !FEATURES.dispatch || planLacksRemoteControl) return;
      if (useConnectionStore.getState().status !== 'disconnected') return;
      connect(code);
    };
    connectFromLink();
    return subscribeRouteHandoffs(connectFromLink);
  }, [connect, planLacksRemoteControl]);

  useEffect(() => {
    if (!FEATURES.companion || !FEATURES.dispatch) return;
    const cleanup = setupCompanionNotifications();
    return cleanup;
  }, []);

  useEffect(() => {
    if (!FEATURES.companion || !FEATURES.dispatch) return;
    if (status === 'connected') {
      startHealthChecks();
      requestAgentRefresh();
      if (!hasSeenDemo) {
        const timer = setTimeout(() => setShowDemo(true), 800);
        return () => {
          clearTimeout(timer);
          stopHealthChecks();
        };
      }
    } else {
      stopHealthChecks();
    }
    return () => {
      stopHealthChecks();
    };
  }, [status, hasSeenDemo]);

  useEffect(() => {
    if (!FEATURES.companion || !FEATURES.dispatch) return;
    if (status === 'reconnecting') resumeReconnectCountdown();
  }, [status]);

  useEffect(() => stopReconnectRecovery, []);

  const handleScan = useCallback(
    (code: string) => {
      if (!FEATURES.companion || !FEATURES.dispatch) return;
      setShowScanner(false);
      connect(code);
    },
    [connect],
  );

  const handleDisconnect = useCallback(() => {
    Alert.alert(
      `Disconnect from ${desktopName ?? 'Desktop'}?`,
      'This ends the pairing. To connect again, scan a new QR code on the computer.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Disconnect', style: 'destructive', onPress: disconnect },
      ],
    );
  }, [disconnect, desktopName]);

  const handleRetry = useCallback(() => {
    if (!FEATURES.companion || !FEATURES.dispatch) return;
    clearError();
    if (pairingCode) connect(pairingCode);
    else setShowScanner(true);
  }, [clearError, pairingCode, connect]);

  const handleBack = useCallback(() => {
    if (showSetupAgain) {
      setShowSetupAgain(false);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(app)' as Parameters<typeof router.replace>[0]);
  }, [router, showSetupAgain]);

  if (!FEATURES.companion) return <FeatureUnavailable feature="Remote" reason="coming_soon" />;

  if (planLacksRemoteControl) return <FeatureUnavailable feature="Remote" reason="entitlement" />;

  if (showScanner) {
    return <QRScanner onScan={handleScan} onClose={() => setShowScanner(false)} />;
  }

  const isConnectedOrActive =
    status === 'connected' || status === 'stale' || status === 'reconnecting';

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: pageBackground }}>
      <View className="flex-row items-center px-2" style={{ minHeight: 52 }}>
        <View className="flex-row items-center" style={{ width: HEADER_SIDE_WIDTH }}>
          <PressableBox
            onPress={handleBack}
            className="items-center justify-center rounded-full active:bg-white/5"
            style={HEADER_BUTTON}
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <ArrowLeft size={20} color={colors.textSecondary} />
          </PressableBox>
        </View>
        <Text
          variant="subheading"
          className="flex-1 text-center font-semibold"
          numberOfLines={1}
          testID="remote-header-title"
        >
          Remote
        </Text>
        <View className="flex-row items-center justify-end" style={{ width: HEADER_SIDE_WIDTH }}>
          <PressableBox
            onPress={() => setShowDemo(true)}
            className="items-center justify-center rounded-full active:bg-white/5"
            style={HEADER_BUTTON}
            accessibilityLabel="Show companion walkthrough"
            accessibilityRole="button"
          >
            <HelpCircle size={18} color={colors.textSecondary} />
          </PressableBox>
          {status === 'connected' && (
            <PressableBox
              onPress={() => requestAgentRefresh()}
              className="items-center justify-center rounded-full active:bg-white/5"
              style={HEADER_BUTTON}
              accessibilityLabel="Refresh agents"
              accessibilityRole="button"
            >
              <RefreshCw size={18} color={colors.textSecondary} />
            </PressableBox>
          )}
        </View>
      </View>

      <View className="px-4 mb-3">
        <PairingStatus
          status={status}
          desktopName={desktopName}
          error={error}
          connectionQuality={connectionQuality}
          latencyMs={lastHeartbeatLatencyMs}
        />
      </View>

      {status === 'connected' && lastHeartbeatAt !== null && (
        <StaleApprovalBanner lastHeartbeatAt={lastHeartbeatAt} />
      )}

      {status === 'stale' && (
        <View className="mx-4 mb-3">
          <DisconnectedDesktopBanner onReconnect={manualReconnect} lastSeenAt={lastHeartbeatAt} />
        </View>
      )}

      {status === 'reconnecting' && (
        <View className="mx-4 mb-3">
          <ReconnectingBanner
            countdown={reconnectCountdown}
            reason={error}
            onReconnect={manualReconnect}
          />
        </View>
      )}

      <AccountComputersCard connectedName={isConnectedOrActive ? (desktopName ?? null) : null} />

      {status === 'disconnected' &&
        (pairingCode !== null && !showSetupAgain ? (
          <OfflineDesktopView
            desktopName={desktopName}
            lastSeenAt={lastHeartbeatAt}
            onReconnect={manualReconnect}
            onScanPress={() => setShowScanner(true)}
          />
        ) : hasSeenDispatchSetup && !showSetupAgain ? (
          <DisconnectedView
            onScanPress={() => setShowScanner(true)}
            onShowSetupSteps={() => setShowSetupAgain(true)}
          />
        ) : (
          <DesktopSetupChecklistView onContinue={() => setShowSetupAgain(false)} />
        ))}
      {status === 'connecting' && <ConnectingView onCancel={disconnect} />}
      {status === 'error' && <ErrorView error={error} onRetry={handleRetry} />}
      {status === 'session_expired' && <SessionExpiredView onRePair={() => setShowScanner(true)} />}
      {isConnectedOrActive && (
        <DesktopInfoCard
          desktopName={desktopName}
          desktopMetadata={desktopMetadata}
          onDisconnect={handleDisconnect}
        />
      )}

      <ApprovalModal
        approval={currentApproval}
        onApprove={handleApprove}
        onReject={handleReject}
        onDismiss={approvalModalDismiss}
      />

      <CompanionDemoWalkthrough visible={showDemo} onDone={() => setShowDemo(false)} />
    </SafeAreaView>
  );
}

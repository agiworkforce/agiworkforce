import { useState, useEffect, useRef, useCallback } from 'react';
import { View, Platform, StyleSheet, ScrollView } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { AgiMark } from '@/components/ui/AgiMark';
import Constants from 'expo-constants';
import type BottomSheet from '@gorhom/bottom-sheet';
import { storage } from '@/lib/mmkv';
import { Text } from '@/components/ui/Text';
import { Switch } from '@/components/ui/Switch';
import { useTheme, type ColorScheme, motion } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import { useTabletLayout } from '@/src/shared/hooks/useTabletLayout';
import { appAuthoredDownloadMessage, ModelDownloadError } from '@/services/modelDownload';
import { getInstalledModel } from '@/storage/installedModels';
import { FirstRunDisclosure } from '@/src/features/onboarding/components/FirstRunDisclosure';
import { ModelPickerSheet } from '@/src/features/model-picker/components/ModelPickerSheet';
import {
  composeShortFirstRunDisclosure,
  isDisclosureSatisfied,
  recordDisclosureAcceptance,
  type ShortDisclosureCopy,
} from '@agiworkforce/compliance';
import { mmkvDisclosureLedger } from '@/services/complianceLedger';
import { applyChineseHqProviderConsent } from '@/services/providerConsent';
import {
  detectCapabilities,
  getDefaultModel,
  getModelById,
  getShippableModels,
  getSystemModelForTier1Runtime,
  type DeviceCapabilities,
  type LocalRuntimeTier,
} from '@agiworkforce/local-llm';
import { PRODUCT_BRAND, getAutoRoutingProfiles, type OnDeviceModel } from '@agiworkforce/types';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { markAccountSetUpThisSession } from '@/src/features/onboarding/promptCoordinator';
import { useModelStore } from '@/src/features/model-picker/store';
import { formatAttachmentSize } from '@/src/features/chat/utils/attachmentSize';
import {
  localModelForNewChats,
  selectFinishedDownload,
  useModelInstallStore,
} from '@/src/features/model-picker/installStore';
import { getSelectableModelById } from '@/src/features/model-picker/service';

const HERO_SYMBOL_SIZE = 72;
const DOWNLOAD_FAILED_MESSAGE = 'Download failed. You can try again or continue without the model.';

type DeviceTierInfo = {
  tier: LocalRuntimeTier;
  tier1Runtime: DeviceCapabilities['tier1Runtime'];
  tier2Available: boolean | null;
  ramGB: number;
  osVersion: string;
};

function tierFromCapabilities(tier1Available: boolean, tier2Available: boolean): LocalRuntimeTier {
  if (tier1Available) return 1;
  if (tier2Available) return 2;
  return 3;
}

type RecommendedModel = OnDeviceModel & { needsDownload: boolean };

function pickRecommendedModel(
  tier: LocalRuntimeTier,
  tier1Runtime: DeviceCapabilities['tier1Runtime'] = null,
): RecommendedModel {
  if (tier === 1 && tier1Runtime) {
    const sysModel = getSystemModelForTier1Runtime(tier1Runtime);
    if (sysModel) return { ...sysModel, needsDownload: false };
  }
  const model = getDefaultModel();
  return { ...model, needsDownload: true };
}

function pickModelForPickerSelection(
  modelId: string,
  fallbackTier: LocalRuntimeTier,
  tier1Runtime: DeviceCapabilities['tier1Runtime'],
): RecommendedModel | null {
  const autoProfile = getAutoRoutingProfiles().find((profile) => profile.id === modelId)?.profile;
  if (autoProfile === 'balanced') return pickRecommendedModel(fallbackTier, tier1Runtime);

  const localModels = getShippableModels();
  if (autoProfile === 'economy') {
    const liteModel = localModels.find((model) => model.role === 'lite-mode');
    return liteModel ? { ...liteModel, needsDownload: liteModel.fileSizeBytes > 0 } : null;
  }
  if (autoProfile === 'premium') {
    const premiumModel = localModels.find(
      (model) => model.role === 'premium-vision-pack' || model.role === 'premium-multimodal-alt',
    );
    return premiumModel ? { ...premiumModel, needsDownload: premiumModel.fileSizeBytes > 0 } : null;
  }

  const catalogModel = getModelById(modelId);
  if (!catalogModel) return null;
  return { ...catalogModel, needsDownload: catalogModel.fileSizeBytes > 0 };
}

type ScreenId = 'hero' | 'device-tier' | 'download';

export default function OnboardingScreen() {
  const { colors, isDark } = useTheme();
  const { viewportWidth } = useResponsiveLayout();
  const router = useRouter();
  const primaryButtonTextColor = isDark ? colors.black : colors.white;

  const [screen, setScreen] = useState<ScreenId>('hero');
  const [disclosureCopy] = useState<ShortDisclosureCopy>(() =>
    composeShortFirstRunDisclosure({
      surface: 'mobile',
      offersManagedCloud: false,
      thirdPartyAiProviders: [],
    }),
  );
  const acceptingDisclosureRef = useRef(false);
  const [deviceInfo, setDeviceInfo] = useState<DeviceTierInfo>({
    tier: 2,
    tier1Runtime: null,
    tier2Available: null,
    ramGB: 4,
    osVersion: 'Unknown',
  });
  const [recommendedModel, setRecommendedModel] = useState<RecommendedModel>(() =>
    pickRecommendedModel(2),
  );
  const modelUnavailable =
    deviceInfo.tier2Available === false && Boolean(recommendedModel.executorchPreset);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadSpeedMBs, setDownloadSpeedMBs] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const downloadTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onboardingOpenRef = useRef(true);
  const choiceWhenLeftRef = useRef<string | null>(null);
  const modelPickerRef = useRef<BottomSheet>(null);

  useEffect(() => {
    onboardingOpenRef.current = true;
    return () => {
      onboardingOpenRef.current = false;
    };
  }, []);

  const handlePickModel = useCallback(() => {
    modelPickerRef.current?.snapToIndex(0);
  }, []);

  const handleSelectModel = useCallback(
    (modelId: string) => {
      const nextModel = pickModelForPickerSelection(
        modelId,
        deviceInfo.tier,
        deviceInfo.tier1Runtime,
      );
      if (!nextModel) return;
      setDownloadError(null);
      setRecommendedModel(nextModel);
    },
    [deviceInfo.tier, deviceInfo.tier1Runtime],
  );

  useEffect(() => {
    let isMounted = true;

    detectCapabilities()
      .then((caps) => {
        if (!isMounted) return;

        const tier = tierFromCapabilities(caps.tier1Available, caps.tier2Available);
        const ramGB = Math.max(1, Math.round(caps.totalRAMMB / 1024));
        const osVersion = caps.osVersion || (Constants.platform?.ios?.systemVersion ?? 'Unknown');

        setDeviceInfo({
          tier,
          tier1Runtime: caps.tier1Runtime,
          tier2Available: caps.tier2Available,
          ramGB,
          osVersion,
        });
        setRecommendedModel(pickRecommendedModel(tier, caps.tier1Runtime));
      })
      .catch(() => {
        // Keep defaults on capability detection failure
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current) clearInterval(downloadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!recommendedModel.needsDownload) return;
    let isMounted = true;

    getInstalledModel(recommendedModel.id)
      .then((installed) => {
        if (!isMounted || !installed) return;
        setRecommendedModel((current) =>
          current.id === recommendedModel.id ? { ...current, needsDownload: false } : current,
        );
      })
      .catch(() => undefined);

    return () => {
      isMounted = false;
    };
  }, [recommendedModel.id, recommendedModel.needsDownload]);

  // The chat composer reads its model from the model store, not from this
  // screen. Without this the recommended model was only ever a label here and
  // the first local send ran against the catalog default, which is a multi-GB
  // download nobody had fetched.
  const finishOnboarding = useCallback(
    (activateModelId?: string) => {
      if (activateModelId) useModelStore.getState().setModel(activateModelId);
      markAccountSetUpThisSession();
      storage.set('onboarding-done', 'true');
      storage.delete('onboarding-mode');
      router.replace({ pathname: '/(app)' as const });
    },
    [router],
  );

  const handleModelReady = useCallback(
    (modelId: string) => {
      if (onboardingOpenRef.current) finishOnboarding(modelId);
      else if (choiceWhenLeftRef.current) {
        selectFinishedDownload(modelId, choiceWhenLeftRef.current);
      }
    },
    [finishOnboarding],
  );

  const leaveDownloadScreen = useCallback(() => {
    onboardingOpenRef.current = false;
    if (downloadTimerRef.current) {
      clearInterval(downloadTimerRef.current);
      downloadTimerRef.current = null;
    }
  }, []);

  const handleContinueToCloud = useCallback(() => {
    leaveDownloadScreen();
    useModelInstallStore.getState().cancelModelDownload(recommendedModel.id);
    markAccountSetUpThisSession();
    storage.set('onboarding-done', 'true');
    storage.delete('onboarding-mode');
    router.replace(beginCloudPostAuthIntent());
  }, [leaveDownloadScreen, recommendedModel.id, router]);

  const handleHeroCTA = useCallback(async () => {
    if (isDisclosureSatisfied(mmkvDisclosureLedger, false)) {
      setScreen('device-tier');
      return;
    }
    if (acceptingDisclosureRef.current) return;
    acceptingDisclosureRef.current = true;
    try {
      await recordDisclosureAcceptance({
        ledger: mmkvDisclosureLedger,
        copy: disclosureCopy,
        surface: 'mobile',
        managedCloudAccepted: false,
        chineseHqProvidersAccepted: [],
      });
      applyChineseHqProviderConsent([]);
      setScreen('device-tier');
    } finally {
      acceptingDisclosureRef.current = false;
    }
  }, [disclosureCopy]);

  const handleStartDownload = useCallback(
    (cellularEnabled = false) => {
      if (modelUnavailable) return;
      // The choice made here is the persisted policy every later download reads.
      useModelInstallStore.getState().setAllowCellularDownloads(cellularEnabled);
      if (!recommendedModel.needsDownload) {
        finishOnboarding(recommendedModel.id);
        return;
      }
      setScreen('download');
      setDownloadProgress(0);
      setDownloadSpeedMBs(0);
      setDownloadError(null);

      const presetModel = recommendedModel.executorchPreset
        ? getSelectableModelById(recommendedModel.id)
        : undefined;
      if (presetModel) {
        const modelId = presetModel.id;
        const stopProgress = useModelInstallStore.subscribe((state) => {
          const job = state.jobs[modelId];
          if (job?.status === 'downloading') setDownloadProgress(job.progress * 100);
        });
        useModelInstallStore
          .getState()
          .prepareModel(presetModel)
          .then(() => handleModelReady(modelId))
          .catch((err: unknown) => {
            if (!onboardingOpenRef.current) return;
            if (err instanceof ModelDownloadError && err.kind === 'cancelled') return;
            setDownloadError(appAuthoredDownloadMessage(err) ?? DOWNLOAD_FAILED_MESSAGE);
          })
          .finally(stopProgress);
        return;
      }

      const modelDef = getSelectableModelById(recommendedModel.id);
      if (
        modelDef &&
        recommendedModel.downloadUrl &&
        recommendedModel.checksum &&
        recommendedModel.format
      ) {
        useModelInstallStore
          .getState()
          .prepareModel(modelDef, {
            onProgress(downloaded, total, speedBps) {
              setDownloadProgress((downloaded / total) * 100);
              setDownloadSpeedMBs(Math.round(speedBps / (1024 * 1024)));
            },
          })
          .then(() => handleModelReady(recommendedModel.id))
          .catch((err: unknown) => {
            const kind = err instanceof ModelDownloadError ? err.kind : 'network_error';
            if (kind === 'cancelled') {
              return;
            }
            setDownloadError(appAuthoredDownloadMessage(err) ?? DOWNLOAD_FAILED_MESSAGE);
          });
        return;
      }

      setDownloadError('This model cannot be downloaded yet. Pick a different model to continue.');
    },
    [recommendedModel, finishOnboarding, handleModelReady, modelUnavailable],
  );

  const canRetryDownload = Boolean(
    recommendedModel.executorchPreset ||
    (recommendedModel.downloadUrl && recommendedModel.checksum && recommendedModel.format),
  );

  const handleRetryDownload = useCallback(() => {
    handleStartDownload(useModelInstallStore.getState().allowCellularDownloads);
  }, [handleStartDownload]);

  const handleSkipToChat = useCallback(() => {
    choiceWhenLeftRef.current = localModelForNewChats();
    leaveDownloadScreen();
    finishOnboarding();
  }, [leaveDownloadScreen, finishOnboarding]);

  return (
    <SafeAreaView testID="onboarding-root" style={{ flex: 1, backgroundColor: colors.background }}>
      <Reanimated.View
        key={screen}
        testID="onboarding-column"
        entering={FadeIn.duration(motion.moved)}
        exiting={FadeOut.duration(motion.quick)}
        style={[{ flex: 1 }, contentColumn('form')]}
      >
        {screen === 'hero' && (
          <HeroScreen
            colors={colors}
            primaryButtonTextColor={primaryButtonTextColor}
            disclosureCopy={disclosureCopy}
            onStartChatting={() => void handleHeroCTA()}
          />
        )}
        {screen === 'device-tier' && (
          <DeviceTierScreen
            colors={colors}
            primaryButtonTextColor={primaryButtonTextColor}
            deviceInfo={deviceInfo}
            model={recommendedModel}
            modelUnavailable={modelUnavailable}
            onDownload={handleStartDownload}
            onPickModel={handlePickModel}
            onSkip={handleSkipToChat}
            onContinueToCloud={handleContinueToCloud}
          />
        )}
        {screen === 'download' && (
          <DownloadScreen
            colors={colors}
            primaryButtonTextColor={primaryButtonTextColor}
            progress={downloadProgress}
            speedMBs={downloadSpeedMBs}
            model={recommendedModel}
            onSkip={handleSkipToChat}
            onRetry={canRetryDownload ? handleRetryDownload : undefined}
            error={downloadError}
          />
        )}
      </Reanimated.View>

      {/* Model picker sheet, overlays the full screen, only shown when user
          taps "Pick a different model" on the device-tier screen. */}
      <ModelPickerSheet
        sheetRef={modelPickerRef}
        modelScope="local"
        paneWidth={viewportWidth}
        onSelect={handleSelectModel}
      />
    </SafeAreaView>
  );
}

function HeroScreen({
  colors,
  primaryButtonTextColor,
  disclosureCopy,
  onStartChatting,
}: {
  colors: ColorScheme;
  primaryButtonTextColor: string;
  disclosureCopy: ShortDisclosureCopy;
  onStartChatting: () => void;
}) {
  return (
    <View
      testID="onboarding-hero-screen"
      style={[styles.heroRoot, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.heroScroll}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.heroBody}>
          <View
            style={styles.heroSymbol}
            accessible
            accessibilityRole="image"
            accessibilityLabel={PRODUCT_BRAND}
          >
            <AgiMark size={HERO_SYMBOL_SIZE} testID="hero-brand-mark" />
          </View>

          <Text
            testID="hero-tagline"
            accessibilityRole="header"
            style={[styles.tagline, { color: colors.textPrimary }]}
          >
            Your AI workspace for everyday work.
          </Text>

          <Text style={[styles.heroSubcopy, { color: colors.textMuted }]}>
            Chat, write, code, research, and organize projects in one place.
          </Text>

          <FirstRunDisclosure copy={disclosureCopy} />

          <PressableBox
            testID="hero-start-chatting-btn"
            onPress={onStartChatting}
            accessibilityRole="button"
            accessibilityLabel={disclosureCopy.acceptLabel}
            style={[styles.ctaBtn, { backgroundColor: colors.teal, marginTop: spacing.lg }]}
          >
            <Text style={[styles.ctaBtnText, { color: primaryButtonTextColor }]}>
              {disclosureCopy.acceptLabel}
            </Text>
          </PressableBox>
        </View>

        <Text testID="hero-footer" style={[styles.footer, { color: colors.textMuted }]}>
          Made by AGI Automation LLC, USA
        </Text>
      </ScrollView>
    </View>
  );
}

function DeviceTierScreen({
  colors,
  primaryButtonTextColor,
  deviceInfo,
  model,
  modelUnavailable,
  onDownload,
  onPickModel,
  onSkip,
  onContinueToCloud,
}: {
  colors: ColorScheme;
  primaryButtonTextColor: string;
  deviceInfo: DeviceTierInfo;
  model: RecommendedModel;
  modelUnavailable: boolean;
  onDownload: (cellularEnabled: boolean) => void;
  onPickModel: () => void;
  onSkip: () => void;
  onContinueToCloud: () => void;
}) {
  const { isTablet } = useTabletLayout();
  const deviceSummary = modelUnavailable
    ? `${model.displayName} is unavailable on this device.`
    : model.needsDownload
      ? 'Download one local model to start private chats on this device.'
      : 'A local model is ready to use on this device.';
  const [cellularEnabled, setCellularEnabled] = useState(false);

  // Where no local model can run here, Cloud is the way forward, so it takes
  // the primary button at the top.
  const cloudButton = (
    <PressableBox
      testID="device-tier-cloud-btn"
      accessibilityRole="button"
      accessibilityLabel="Sign in to use Cloud"
      onPress={onContinueToCloud}
      style={
        modelUnavailable
          ? [styles.ctaBtn, { backgroundColor: colors.teal, marginTop: 24 }]
          : styles.secondaryBtn
      }
    >
      <Text
        style={
          modelUnavailable
            ? [styles.ctaBtnText, { color: primaryButtonTextColor }]
            : [styles.secondaryBtnText, { color: colors.teal }]
        }
      >
        Sign in to use Cloud
      </Text>
    </PressableBox>
  );

  return (
    <ScrollView
      testID="onboarding-device-tier-screen"
      style={{ flex: 1 }}
      contentContainerStyle={[
        styles.deviceTierRoot,
        { paddingBottom: 48 },
        isTablet ? styles.deviceTierCentred : null,
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text
        testID="device-tier-headline"
        style={[styles.tierHeadline, { color: colors.textPrimary }]}
        accessibilityRole="header"
      >
        Set up local chat on this device.
      </Text>

      <Text style={[styles.tierSubhead, { color: colors.textMuted }]}>{deviceSummary}</Text>

      {!modelUnavailable && (
        <View
          style={[
            styles.modelCard,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.modelCardHeader}>
            <Text style={[styles.modelName, { color: colors.textPrimary }]}>
              {model.displayName}
            </Text>
            <View style={[styles.tierBadge, { backgroundColor: colors.accentSurface }]}>
              <Text style={[styles.tierBadgeText, { color: colors.teal }]}>Recommended</Text>
            </View>
          </View>

          {model.needsDownload ? (
            <>
              <Text style={[styles.modelDetail, { color: colors.textMuted }]}>
                {formatAttachmentSize(model.fileSizeBytes)} download · Wi-Fi recommended
              </Text>
              <Text style={[styles.modelDetail, { color: colors.textMuted }]}>
                Download time depends on your connection.
              </Text>
            </>
          ) : (
            <Text style={[styles.modelDetail, { color: colors.textMuted }]}>
              Already on your device · Zero download
            </Text>
          )}
        </View>
      )}

      {!modelUnavailable && model.needsDownload && (
        <PressableBox
          testID="device-tier-cellular-toggle"
          onPress={() => setCellularEnabled((v) => !v)}
          accessibilityRole="switch"
          accessibilityState={{ checked: cellularEnabled }}
          accessibilityLabel="Download over cellular too"
          style={styles.cellularRow}
        >
          <Text style={[styles.cellularLabel, { color: colors.textSecondary }]}>
            Download over cellular too
          </Text>
          <Switch value={cellularEnabled} onValueChange={setCellularEnabled} />
        </PressableBox>
      )}

      {modelUnavailable ? cloudButton : null}

      {!modelUnavailable && (
        <PressableBox
          testID="device-tier-download-btn"
          onPress={() => onDownload(cellularEnabled)}
          accessibilityRole="button"
          accessibilityLabel={model.needsDownload ? 'Download model' : 'Continue'}
          style={[styles.ctaBtn, { backgroundColor: colors.teal, marginTop: 24 }]}
        >
          <Text style={[styles.ctaBtnText, { color: primaryButtonTextColor }]}>
            {model.needsDownload ? `Download ${model.displayName}` : 'Continue'}
          </Text>
        </PressableBox>
      )}

      <PressableBox
        testID="device-tier-pick-model-btn"
        accessibilityRole="button"
        accessibilityLabel={modelUnavailable ? 'Browse local models' : 'Pick a different model'}
        onPress={onPickModel}
        style={styles.secondaryBtn}
      >
        <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
          {modelUnavailable ? 'Browse local models' : 'Pick a different model'}
        </Text>
      </PressableBox>

      {modelUnavailable || model.needsDownload ? (
        <PressableBox
          testID="device-tier-skip-btn"
          accessibilityRole="button"
          onPress={onSkip}
          style={styles.secondaryBtn}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
            {modelUnavailable ? 'Continue without a local model' : 'Continue without downloading'}
          </Text>
        </PressableBox>
      ) : null}

      {modelUnavailable ? null : cloudButton}
    </ScrollView>
  );
}

function DownloadScreen({
  colors,
  primaryButtonTextColor,
  progress,
  speedMBs,
  model,
  onSkip,
  onRetry,
  error,
}: {
  colors: ColorScheme;
  primaryButtonTextColor: string;
  progress: number;
  speedMBs: number;
  model: RecommendedModel;
  onSkip: () => void;
  onRetry?: (() => void) | undefined;
  error?: string | null;
}) {
  const pct = Math.round(progress);
  const bytesDownloaded = (progress / 100) * model.fileSizeBytes;
  const remainingBytes = model.fileSizeBytes - bytesDownloaded;
  const secondsLeft = speedMBs > 0 ? remainingBytes / (speedMBs * 1024 * 1024) : null;
  const etaLabel =
    secondsLeft !== null && progress < 100
      ? secondsLeft < 60
        ? `< 1 min left`
        : `~${Math.round(secondsLeft / 60)} min left`
      : null;

  return (
    <View testID="onboarding-download-screen" style={styles.downloadRoot}>
      <View style={styles.progressLockup}>
        <RadialProgress
          progress={progress}
          size={160}
          stroke={10}
          color={colors.terraCotta}
          trackColor={colors.progressTrack}
        />
        <Text
          testID="download-percent"
          style={[styles.downloadPct, { color: colors.textPrimary }]}
          accessibilityLabel={`${pct} percent downloaded`}
        >
          {pct}%
        </Text>
      </View>

      <Text style={[styles.downloadModelName, { color: colors.textSecondary }]}>
        {model.displayName}
      </Text>

      <Text style={[styles.downloadMeta, { color: colors.textMuted }]}>
        {formatAttachmentSize(model.fileSizeBytes)}
        {speedMBs > 0 && progress < 100 ? ` · ${speedMBs} MB/s` : ''}
        {etaLabel ? ` · ${etaLabel}` : ''}
      </Text>

      <Text
        testID="download-reassurance"
        style={[styles.downloadReassurance, { color: colors.textMuted }]}
      >
        Stays on your device.
      </Text>

      <Text style={[styles.downloadHint, { color: colors.textMuted }]}>
        The download continues if you leave this screen.
      </Text>

      {error && (
        <Text
          testID="download-error"
          style={[
            styles.downloadMeta,
            { color: colors.agentError, textAlign: 'center', marginTop: 4 },
          ]}
          accessibilityRole="alert"
        >
          {error}
        </Text>
      )}

      {error && onRetry && (
        <PressableBox
          testID="download-retry-btn"
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel="Try download again"
          style={[styles.skipBtn, { backgroundColor: colors.teal }]}
        >
          <Text style={[styles.skipBtnText, { color: primaryButtonTextColor }]}>Try again</Text>
        </PressableBox>
      )}

      <PressableBox
        testID="download-skip-btn"
        onPress={onSkip}
        accessibilityRole="button"
        accessibilityLabel="Continue to chat"
        style={[styles.skipBtn, { backgroundColor: colors.neutralSurface }]}
      >
        <Text style={[styles.skipBtnText, { color: colors.textSecondary }]}>Continue to chat</Text>
      </PressableBox>
    </View>
  );
}

function RadialProgress({
  progress,
  size,
  stroke,
  color,
  trackColor,
}: {
  progress: number;
  size: number;
  stroke: number;
  color: string;
  trackColor: string;
}) {
  const normalizedProgress = Math.max(0, Math.min(100, progress));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - normalizedProgress / 100);

  return (
    <View
      testID="download-radial-progress"
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  heroRoot: {
    flex: 1,
  },
  heroScroll: {
    flexGrow: 1,
    paddingHorizontal: 32,
    paddingBottom: Platform.OS === 'android' ? 24 : 16,
  },
  heroBody: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
  },
  heroSymbol: {
    marginBottom: 24,
  },
  tagline: {
    fontSize: typeScale.title3,
    fontWeight: '600',
    lineHeight: 27,
    textAlign: 'center',
    marginBottom: 10,
  },
  heroSubcopy: {
    fontSize: typeScale.body,
    lineHeight: 22,
    fontWeight: '400',
    textAlign: 'center',
    marginBottom: 28,
    maxWidth: 320,
  },
  ctaBtn: {
    width: '100%',
    borderRadius: 9999,
    paddingVertical: 18,
    alignItems: 'center',
    marginBottom: 20,
  },
  ctaBtnText: {
    fontWeight: '600',
    fontSize: typeScale.headline,
  },
  footer: {
    fontSize: typeScale.caption,
    textAlign: 'center',
  },

  deviceTierRoot: {
    paddingHorizontal: 24,
    paddingTop: 56,
  },
  // A tablet screen is tall enough that a top-aligned step jumps away from the
  // centred steps on either side of it; a phone keeps the top alignment it fills.
  deviceTierCentred: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  tierHeadline: {
    fontSize: typeScale.title1,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: 0,
    marginBottom: 8,
  },
  tierSubhead: {
    fontSize: typeScale.subhead,
    lineHeight: 20,
    marginBottom: 24,
  },
  modelCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    marginBottom: 16,
    gap: 6,
  },
  modelCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  modelName: {
    fontSize: typeScale.headline,
    fontWeight: '600',
    flex: 1,
  },
  tierBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tierBadgeText: {
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  modelDetail: {
    fontSize: typeScale.footnote,
    lineHeight: 18,
  },
  cellularRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  cellularLabel: {
    fontSize: typeScale.body,
    flex: 1,
  },
  secondaryBtn: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: typeScale.subhead,
  },

  downloadRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  progressLockup: {
    width: 180,
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadPct: {
    position: 'absolute',
    fontSize: typeScale.largeTitle,
    lineHeight: 46,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0,
    textAlign: 'center',
  },
  downloadModelName: {
    fontSize: typeScale.callout,
    fontWeight: '600',
    textAlign: 'center',
  },
  downloadMeta: {
    fontSize: typeScale.footnote,
    textAlign: 'center',
  },
  downloadReassurance: {
    fontSize: typeScale.body,
    textAlign: 'center',
    marginTop: 8,
  },
  downloadHint: {
    fontSize: typeScale.caption,
    textAlign: 'center',
    opacity: 0.7,
  },
  skipBtn: {
    borderRadius: 16,
    paddingHorizontal: 24,
    paddingVertical: 14,
    marginTop: 16,
  },
  skipBtnText: {
    fontSize: typeScale.subhead,
    fontWeight: '500',
  },
});

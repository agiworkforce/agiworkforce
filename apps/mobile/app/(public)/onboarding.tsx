import { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import type BottomSheet from '@gorhom/bottom-sheet';
import { storage } from '@/lib/mmkv';
import { PressableBox } from '@/components/ui/PressableBox';
import { Switch } from '@/components/ui/Switch';
import { motion } from '@/src/ui/theme';
import {
  EntryBody,
  EntryButton,
  EntryCard,
  EntryError,
  EntryHeading,
  EntryLinkButton,
  EntryNote,
  EntryOutlineButton,
  EntryPage,
  EntryRule,
  entryType,
  useEntryColors,
} from '@/src/ui/entry';
import { agiEntryRadii } from '@agiworkforce/design-tokens';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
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
import { getAutoRoutingProfiles, type OnDeviceModel } from '@agiworkforce/types';
import { useHardwareBack } from '@/src/shared/hooks/useHardwareBackDismiss';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { resetPostAuthDestinationToLocal } from '@/src/features/auth/actions/postAuthIntent';
import { clearPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { markAccountSetUpThisSession } from '@/src/features/onboarding/promptCoordinator';
import { useModelStore } from '@/src/features/model-picker/store';
import { formatAttachmentSize } from '@/src/features/chat/utils/attachmentSize';
import {
  localModelForNewChats,
  selectFinishedDownload,
  useModelInstallStore,
} from '@/src/features/model-picker/installStore';
import { getSelectableModelById } from '@/src/features/model-picker/service';

const DOWNLOAD_FAILED_MESSAGE = 'Download failed. You can try again or continue without the model.';
// A device that never answers what it can run still gets the download page instead of a dead button.
const DEVICE_CHECK_MAX_MS = 3000;

type DeviceTierInfo = {
  tier: LocalRuntimeTier;
  tier1Runtime: DeviceCapabilities['tier1Runtime'];
  tier2Available: boolean | null;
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

type StepId = 'welcome' | 'model' | 'download';

interface LocalStart {
  device: DeviceTierInfo;
  model: RecommendedModel;
}

const UNKNOWN_DEVICE: DeviceTierInfo = { tier: 2, tier1Runtime: null, tier2Available: null };

function cannotRun(device: DeviceTierInfo, model: RecommendedModel): boolean {
  return device.tier2Available === false && Boolean(model.executorchPreset);
}

async function withInstalledModel(model: RecommendedModel): Promise<RecommendedModel> {
  if (!model.needsDownload) return model;
  const installed = await getInstalledModel(model.id).catch(() => null);
  return installed ? { ...model, needsDownload: false } : model;
}

/** What a chat on this device would start with: a model that is ready, one to fetch, or none. */
async function findLocalStart(): Promise<LocalStart> {
  let device = UNKNOWN_DEVICE;
  try {
    const caps = await detectCapabilities();
    device = {
      tier: tierFromCapabilities(caps.tier1Available, caps.tier2Available),
      tier1Runtime: caps.tier1Runtime,
      tier2Available: caps.tier2Available,
    };
  } catch (error) {
    console.warn('[onboarding] could not read what this device can run:', error);
  }
  return {
    device,
    model: await withInstalledModel(pickRecommendedModel(device.tier, device.tier1Runtime)),
  };
}

export default function OnboardingScreen() {
  const { viewportWidth } = useResponsiveLayout();
  const router = useRouter();

  const [step, setStep] = useState<StepId>('welcome');
  const [disclosureCopy] = useState<ShortDisclosureCopy>(() =>
    composeShortFirstRunDisclosure({
      surface: 'mobile',
      offersManagedCloud: false,
      thirdPartyAiProviders: [],
    }),
  );
  const leavingWelcomeRef = useRef(false);
  const [checkingDevice, setCheckingDevice] = useState(false);
  const [device, setDevice] = useState<DeviceTierInfo>(UNKNOWN_DEVICE);
  const [model, setModel] = useState<RecommendedModel>(() => pickRecommendedModel(2));
  const localStartRef = useRef<Promise<LocalStart> | null>(null);
  const modelUnavailable = cannotRun(device, model);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadSpeedMBs, setDownloadSpeedMBs] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const onboardingOpenRef = useRef(true);
  const choiceWhenLeftRef = useRef<string | null>(null);
  const modelPickerRef = useRef<BottomSheet>(null);

  useEffect(() => {
    onboardingOpenRef.current = true;
    return () => {
      onboardingOpenRef.current = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const start = findLocalStart();
    localStartRef.current = start;
    void start.then((found) => {
      if (!isMounted) return;
      setDevice(found.device);
      setModel(found.model);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const handlePickModel = useCallback(() => {
    modelPickerRef.current?.snapToIndex(0);
  }, []);

  const handleSelectModel = useCallback(
    (modelId: string) => {
      const picked = pickModelForPickerSelection(modelId, device.tier, device.tier1Runtime);
      if (!picked) return;
      setDownloadError(null);
      setModel(picked);
      void withInstalledModel(picked).then((known) =>
        setModel((current) => (current.id === known.id ? known : current)),
      );
    },
    [device.tier, device.tier1Runtime],
  );

  // The chat composer reads its model from the model store, not from this
  // screen. Without this the recommended model was only ever a label here and
  // the first local send ran against the catalog default, which is a multi-GB
  // download nobody had fetched.
  const finishOnboarding = useCallback(
    (activateModelId?: string) => {
      // A sign-in link can reach Cloud Mode, or name a Cloud page to open, before this page. Every
      // way out of here but the Cloud button promises that chats stay on the device.
      clearPostAuthIntent();
      resetPostAuthDestinationToLocal();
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

  // Either way on from the welcome page is the agreement to it, so it is
  // recorded before anything else happens.
  const leaveWelcome = useCallback(
    async (next: () => void | Promise<void>) => {
      if (leavingWelcomeRef.current) return;
      leavingWelcomeRef.current = true;
      try {
        if (!isDisclosureSatisfied(mmkvDisclosureLedger, false)) {
          await recordDisclosureAcceptance({
            ledger: mmkvDisclosureLedger,
            copy: disclosureCopy,
            surface: 'mobile',
            managedCloudAccepted: false,
            chineseHqProvidersAccepted: [],
          });
          applyChineseHqProviderConsent([]);
        }
        await next();
      } finally {
        leavingWelcomeRef.current = false;
      }
    },
    [disclosureCopy],
  );

  const handleCloud = useCallback(
    () =>
      leaveWelcome(() => {
        onboardingOpenRef.current = false;
        markAccountSetUpThisSession();
        storage.set('onboarding-done', 'true');
        storage.delete('onboarding-mode');
        router.replace(beginCloudPostAuthIntent());
      }),
    [leaveWelcome, router],
  );

  const handleThisDevice = useCallback(
    () =>
      leaveWelcome(async () => {
        setCheckingDevice(true);
        let giveUp: ReturnType<typeof setTimeout> | undefined;
        const found = await Promise.race([
          localStartRef.current,
          new Promise<null>((resolve) => {
            giveUp = setTimeout(() => resolve(null), DEVICE_CHECK_MAX_MS);
          }),
        ]);
        clearTimeout(giveUp);
        setCheckingDevice(false);
        if (found && cannotRun(found.device, found.model)) finishOnboarding();
        else if (found && !found.model.needsDownload) finishOnboarding(found.model.id);
        else setStep('model');
      }),
    [finishOnboarding, leaveWelcome],
  );

  const handleStartDownload = useCallback(
    (cellularEnabled = false) => {
      if (modelUnavailable) return;
      // The choice made here is the persisted policy every later download reads.
      useModelInstallStore.getState().setAllowCellularDownloads(cellularEnabled);
      if (!model.needsDownload) {
        finishOnboarding(model.id);
        return;
      }
      setStep('download');
      setDownloadProgress(0);
      setDownloadSpeedMBs(0);
      setDownloadError(null);

      const presetModel = model.executorchPreset ? getSelectableModelById(model.id) : undefined;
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

      const modelDef = getSelectableModelById(model.id);
      if (modelDef && model.downloadUrl && model.checksum && model.format) {
        useModelInstallStore
          .getState()
          .prepareModel(modelDef, {
            onProgress(downloaded, total, speedBps) {
              setDownloadProgress((downloaded / total) * 100);
              setDownloadSpeedMBs(Math.round(speedBps / (1024 * 1024)));
            },
          })
          .then(() => handleModelReady(model.id))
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
    [model, finishOnboarding, handleModelReady, modelUnavailable],
  );

  const canRetryDownload = Boolean(
    model.executorchPreset || (model.downloadUrl && model.checksum && model.format),
  );

  const handleRetryDownload = useCallback(() => {
    handleStartDownload(useModelInstallStore.getState().allowCellularDownloads);
  }, [handleStartDownload]);

  const handleSkipToChat = useCallback(() => {
    choiceWhenLeftRef.current = localModelForNewChats();
    onboardingOpenRef.current = false;
    finishOnboarding();
  }, [finishOnboarding]);

  const backToWelcome = useCallback(() => setStep('welcome'), []);

  useHardwareBack(step === 'model', backToWelcome);

  return (
    <>
      <EntryPage
        testID="onboarding-root"
        back={
          step === 'model'
            ? { testID: 'onboarding-back-btn', label: 'Back', onPress: backToWelcome }
            : undefined
        }
      >
        <Reanimated.View
          key={step}
          testID="onboarding-column"
          entering={FadeIn.duration(motion.moved)}
          style={styles.step}
        >
          {step === 'welcome' && (
            <WelcomeStep
              disclosureCopy={disclosureCopy}
              modelUnavailable={modelUnavailable}
              checkingDevice={checkingDevice}
              onCloud={() => void handleCloud()}
              onThisDevice={() => void handleThisDevice()}
            />
          )}
          {step === 'model' && (
            <ModelStep
              model={model}
              modelUnavailable={modelUnavailable}
              onDownload={handleStartDownload}
              onPickModel={handlePickModel}
              onSkip={handleSkipToChat}
            />
          )}
          {step === 'download' && (
            <DownloadStep
              progress={downloadProgress}
              speedMBs={downloadSpeedMBs}
              model={model}
              onSkip={handleSkipToChat}
              onRetry={canRetryDownload ? handleRetryDownload : undefined}
              error={downloadError}
            />
          )}
        </Reanimated.View>
      </EntryPage>

      <ModelPickerSheet
        sheetRef={modelPickerRef}
        modelScope="local"
        paneWidth={viewportWidth}
        onSelect={handleSelectModel}
      />
    </>
  );
}

function WelcomeStep({
  disclosureCopy,
  modelUnavailable,
  checkingDevice,
  onCloud,
  onThisDevice,
}: {
  disclosureCopy: ShortDisclosureCopy;
  modelUnavailable: boolean;
  checkingDevice: boolean;
  onCloud: () => void;
  onThisDevice: () => void;
}) {
  return (
    <EntryCard testID="onboarding-hero-screen">
      <EntryHeading testID="hero-tagline">Stop switching AI apps</EntryHeading>
      <EntryBody style={styles.lead}>Your models and chats in one place.</EntryBody>

      <EntryButton
        testID="hero-cloud-btn"
        label="Continue with AGI Cloud"
        disabled={checkingDevice}
        onPress={onCloud}
        style={styles.firstChoice}
      />
      <EntryNote testID="hero-cloud-note" style={styles.choiceNote}>
        On all your devices. Messages go to AGI Cloud and the AI provider that answers.
      </EntryNote>

      <EntryOutlineButton
        testID="hero-start-chatting-btn"
        label={modelUnavailable ? 'Continue without an account' : 'Chat on this device'}
        busy={checkingDevice}
        onPress={onThisDevice}
        style={styles.nextChoice}
      />
      <EntryNote testID="hero-local-note" style={styles.choiceNote}>
        {modelUnavailable
          ? 'You can look around, but no AI model runs on this device.'
          : 'No account needed. Chats stay here, encrypted.'}
      </EntryNote>

      <EntryRule />
      <FirstRunDisclosure copy={disclosureCopy} />
    </EntryCard>
  );
}

function ModelStep({
  model,
  modelUnavailable,
  onDownload,
  onPickModel,
  onSkip,
}: {
  model: RecommendedModel;
  modelUnavailable: boolean;
  onDownload: (cellularEnabled: boolean) => void;
  onPickModel: () => void;
  onSkip: () => void;
}) {
  const colors = useEntryColors();
  const [cellularEnabled, setCellularEnabled] = useState(false);
  const { needsDownload } = model;

  return (
    <EntryCard testID="onboarding-device-tier-screen">
      <EntryHeading testID="device-tier-headline">
        {needsDownload ? 'Download a model' : 'Your model is ready'}
      </EntryHeading>
      <EntryBody style={styles.lead}>
        {needsDownload
          ? 'Chats on this device need one model stored here. You download it once.'
          : 'It is already on this device, so there is nothing to download.'}
      </EntryBody>

      <View style={[styles.model, { borderColor: colors.lineStrong }]}>
        <View style={styles.modelText}>
          <EntryBody style={[entryType.title, { color: colors.ink }]}>
            {model.displayName}
          </EntryBody>
          <EntryNote>
            {modelUnavailable
              ? 'Does not run on this device'
              : needsDownload
                ? `${formatAttachmentSize(model.fileSizeBytes)}, Wi-Fi recommended`
                : 'On this device'}
          </EntryNote>
        </View>
        <EntryLinkButton
          testID="device-tier-pick-model-btn"
          label="Change"
          accessibilityLabel="Choose another model"
          onPress={onPickModel}
        />
      </View>

      {needsDownload && !modelUnavailable ? (
        <PressableBox
          testID="device-tier-cellular-toggle"
          onPress={() => setCellularEnabled((value) => !value)}
          accessibilityRole="switch"
          accessibilityState={{ checked: cellularEnabled }}
          accessibilityLabel="Download over cellular too"
          style={styles.cellularRow}
        >
          <EntryBody style={styles.modelText}>Download over cellular too</EntryBody>
          <Switch value={cellularEnabled} onValueChange={setCellularEnabled} />
        </PressableBox>
      ) : null}

      <EntryButton
        testID="device-tier-download-btn"
        label={needsDownload ? `Download ${model.displayName}` : 'Start chatting'}
        disabled={modelUnavailable}
        onPress={() => onDownload(cellularEnabled)}
        style={styles.firstChoice}
      />
      {needsDownload ? (
        <EntryLinkButton
          testID="device-tier-skip-btn"
          label="Skip for now"
          onPress={onSkip}
          style={styles.aside}
        />
      ) : null}
    </EntryCard>
  );
}

function DownloadStep({
  progress,
  speedMBs,
  model,
  onSkip,
  onRetry,
  error,
}: {
  progress: number;
  speedMBs: number;
  model: RecommendedModel;
  onSkip: () => void;
  onRetry?: (() => void) | undefined;
  error?: string | null;
}) {
  const colors = useEntryColors();
  const percent = Math.max(0, Math.min(100, Math.round(progress)));
  const remainingBytes = model.fileSizeBytes * (1 - percent / 100);
  const secondsLeft = speedMBs > 0 ? remainingBytes / (speedMBs * 1024 * 1024) : null;
  const timeLeft =
    secondsLeft === null || percent === 100
      ? null
      : secondsLeft < 60
        ? 'less than a minute left'
        : `about ${Math.round(secondsLeft / 60)} min left`;

  return (
    <EntryCard testID="onboarding-download-screen">
      <EntryHeading testID="download-headline">
        {error ? 'The download did not finish' : `Downloading ${model.displayName}`}
      </EntryHeading>
      {error ? (
        <EntryError testID="download-error">{error}</EntryError>
      ) : (
        <EntryBody testID="download-reassurance" style={styles.lead}>
          It stays on this device. The download goes on if you leave this page.
        </EntryBody>
      )}

      <View
        testID="download-progress"
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${percent} percent downloaded`}
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={[styles.track, { backgroundColor: colors.line }]}
      >
        <View style={[styles.fill, { backgroundColor: colors.blue, width: `${percent}%` }]} />
      </View>
      <View style={styles.progressText}>
        <EntryNote testID="download-percent" style={[styles.figure, { color: colors.ink }]}>
          {`${percent}%`}
        </EntryNote>
        <EntryNote style={styles.figure}>
          {[formatAttachmentSize(model.fileSizeBytes), timeLeft].filter(Boolean).join(', ')}
        </EntryNote>
      </View>

      {error && onRetry ? (
        <EntryButton
          testID="download-retry-btn"
          label="Try again"
          accessibilityLabel="Try download again"
          onPress={onRetry}
          style={styles.firstChoice}
        />
      ) : null}
      <EntryOutlineButton
        testID="download-skip-btn"
        label="Continue to chat"
        onPress={onSkip}
        style={error && onRetry ? styles.sibling : styles.firstChoice}
      />
    </EntryCard>
  );
}

const styles = StyleSheet.create({
  step: { flex: 1 },
  lead: { marginTop: 8 },
  firstChoice: { marginTop: 24 },
  nextChoice: { marginTop: 20 },
  sibling: { marginTop: 10 },
  aside: { marginTop: 8, justifyContent: 'center' },
  choiceNote: { marginTop: 8 },
  model: {
    marginTop: 24,
    borderWidth: 1,
    borderRadius: agiEntryRadii.control,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modelText: { flex: 1 },
  cellularRow: {
    minHeight: 48,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 28 },
  fill: { height: '100%', borderRadius: 3 },
  progressText: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, gap: 12 },
  figure: { fontVariant: ['tabular-nums'] },
});

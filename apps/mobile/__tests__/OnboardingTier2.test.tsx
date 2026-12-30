/* eslint-disable @typescript-eslint/no-require-imports */

import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    canGoBack: jest.fn().mockReturnValue(false),
    back: jest.fn(),
  }),
}));

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    Easing: { linear: (value: number) => value },
    cancelAnimation: jest.fn(),
    useAnimatedProps: (factory: () => unknown) => factory(),
    useSharedValue: <T,>(value: T) => ({ value }),
    withRepeat: <T,>(value: T) => value,
    withTiming: <T,>(value: T) => value,
    default: {
      createAnimatedComponent: (component: unknown) => component,
      View: ({ children, ...rest }: { children: React.ReactNode; [key: string]: unknown }) => (
        <View {...rest}>{children}</View>
      ),
    },
    FadeIn: { duration: () => ({ delay: () => ({}) }) },
    FadeOut: { duration: () => ({}) },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children, ...rest }: { children: React.ReactNode; [key: string]: unknown }) => {
    const { View } = require('react-native');
    return <View {...rest}>{children}</View>;
  },
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const icon = () => <View />;
  return { ChevronDown: icon, ChevronLeft: icon, ChevronUp: icon, X: icon };
});

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store) => store.persist.rehydrate()),
  storage: {
    getString: jest.fn().mockReturnValue(undefined),
    set: jest.fn(),
    delete: jest.fn(),
  },
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('@gorhom/bottom-sheet', () => {
  const mockBottomSheet = jest.fn().mockImplementation(({ children }) => children);
  return {
    __esModule: true,
    default: mockBottomSheet,
    BottomSheetBackdrop: jest.fn().mockReturnValue(null),
    BottomSheetScrollView: jest.fn().mockImplementation(({ children }) => children),
  };
});
jest.mock('../src/features/model-picker/components/ModelPickerSheet', () => ({
  ModelPickerSheet: jest.fn().mockReturnValue(null),
}));

jest.mock('@agiworkforce/compliance', () => ({
  ...jest.requireActual('@agiworkforce/compliance'),
  composeShortFirstRunDisclosure: jest.fn().mockReturnValue({
    title: 'Before you continue',
    summary: 'This app processes your data on-device.',
    article50_1: 'Article 50(1)',
    sourceUrl: 'https://eur-lex.europa.eu',
    acceptLabel: 'Continue',
    declineLabel: 'Not now',
    detailsLabel: 'Why we show this',
    thirdPartyAiProviders: [],
    offersManagedCloud: false,
  }),
  isDisclosureSatisfied: jest.fn().mockReturnValue(true), // skip modal for these tests
  recordDisclosureAcceptance: jest.fn().mockResolvedValue(undefined),
  DISCLOSURE_LEDGER_KEY: 'disclosure_ledger',
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    platform: { ios: { model: 'iPhone15', systemVersion: '18.2' } },
    deviceName: 'Test iPhone',
  },
}));

const mockTier2LoadModel = jest.fn();
const mockTier2Generate = jest.fn();
const DEFAULT_MODEL_ID = 'fixture-default-local-model';
const EXECUTORCH_PRESET_NAME = 'fixture-executorch-preset';
const IOS_SYSTEM_MODEL_ID = 'fixture-ios-system-model';
const ANDROID_SYSTEM_MODEL_ID = 'fixture-android-system-model';

jest.mock('@agiworkforce/local-llm', () => {
  const defaultModelWithPreset = {
    id: 'fixture-default-local-model',
    displayName: 'AGI Standard',
    family: 'fixture-family',
    paramCountB: 4.0,
    fileSizeBytes: 2_147_483_648,
    supportedRuntimes: ['executorch', 'llama-rn'],
    contextWindow: 262_144,
    capabilities: {
      text: true,
      visionIn: false,
      audioIn: false,
      toolCalls: true,
      structuredOutput: true,
    },
    license: 'Apache-2.0',
    role: 'default',
    shipsInV1: true,
    executorchPreset: {
      modelName: 'fixture-executorch-preset',
      modelSource: 'https://models.example/fixture-model.pte',
      tokenizerSource: 'https://models.example/tokenizer.json',
      tokenizerConfigSource: 'https://models.example/tokenizer-config.json',
    },
  };
  const systemModels = [
    {
      ...defaultModelWithPreset,
      id: 'fixture-ios-system-model',
      fileSizeBytes: 0,
      supportedRuntimes: ['apple-foundation-models'],
      role: 'system-multimodal',
      executorchPreset: undefined,
    },
    {
      ...defaultModelWithPreset,
      id: 'fixture-android-system-model',
      fileSizeBytes: 0,
      supportedRuntimes: ['aicore'],
      role: 'system-multimodal',
      executorchPreset: undefined,
    },
  ];

  const capabilities = {
    totalRAMMB: 6144,
    tier1Available: false,
    tier1Runtime: null,
    tier2Available: true,
    tier3Available: true,
    osVersion: '18.2',
    thermalThrottled: false,
  };
  const allModels = [defaultModelWithPreset, ...systemModels];

  return {
    detectCapabilities: jest.fn().mockResolvedValue(capabilities),
    getCapabilities: jest.fn().mockResolvedValue(capabilities),
    getModelById: jest.fn((id: string) => allModels.find((model) => model.id === id)),
    hasRunnableGgufArtifacts: jest.fn().mockReturnValue(false),
    hasSufficientRAMForMultimodal: jest.fn().mockReturnValue(true),
    isMultimodalModel: jest.fn().mockReturnValue(false),
    loadedLocalModel: jest.fn().mockReturnValue(null),
    tier2IsPresetDownloaded: jest.fn().mockResolvedValue(true),
    tier2Release: jest.fn(),
    getDefaultModel: jest.fn().mockReturnValue(defaultModelWithPreset),
    getShippableModels: jest.fn().mockReturnValue([defaultModelWithPreset, ...systemModels]),
    getSystemModelForTier1Runtime: jest.fn((runtime: string | null) =>
      systemModels.find((model) =>
        runtime === 'foundation_models'
          ? model.supportedRuntimes.includes('apple-foundation-models')
          : runtime === 'aicore'
            ? model.supportedRuntimes.includes('aicore')
            : false,
      ),
    ),
    tier2LoadModel: (...args: unknown[]) => mockTier2LoadModel(...args),
    tier2Generate: (...args: unknown[]) => mockTier2Generate(...args),
  };
});

const mockRecordInstalledModel = jest.fn().mockResolvedValue(undefined);
jest.mock('../storage/installedModels', () => ({
  recordInstalledModel: (...args: unknown[]) => mockRecordInstalledModel(...args),
  insertInstalledModel: (...args: unknown[]) => mockRecordInstalledModel(...args),
  getInstalledModel: jest.fn().mockResolvedValue(null),
  listInstalledModels: jest.fn().mockResolvedValue([]),
  markInstalledModelUsed: jest.fn().mockResolvedValue(undefined),
}));

import OnboardingScreen from '../app/(public)/onboarding';

async function reachDeviceTier(getByTestId: (id: string) => unknown) {
  await waitFor(() => expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy());
}

describe('Onboarding → tier2 ExecuTorch download flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTier2LoadModel.mockResolvedValue(undefined);
  });

  async function renderAtDeviceTier() {
    const utils = render(<OnboardingScreen />);
    await act(async () => {
      fireEvent.press(utils.getByTestId('hero-start-chatting-btn'));
      await Promise.resolve();
    });
    await reachDeviceTier(utils.getByTestId);
    await waitFor(() => utils.getByTestId('onboarding-device-tier-screen'));
    return utils;
  }

  it('tapping Download calls tier2LoadModel with the executorchPreset', async () => {
    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockTier2LoadModel).toHaveBeenCalledTimes(1);
      expect(mockTier2LoadModel).toHaveBeenCalledWith(
        expect.objectContaining({ modelName: EXECUTORCH_PRESET_NAME }),
        expect.any(Function),
        expect.objectContaining({ ensureDownloadAllowed: expect.any(Function) }),
      );
    });
  });

  it('shows the download screen while tier2LoadModel is pending', async () => {
    let resolveTier2: () => void;
    mockTier2LoadModel.mockImplementation(
      () =>
        new Promise<void>((res) => {
          resolveTier2 = res;
        }),
    );

    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });

    await waitFor(() => expect(getByTestId('onboarding-download-screen')).toBeTruthy());

    await act(async () => {
      resolveTier2();
      await Promise.resolve();
    });
  });

  it('reports download progress in words, in figures and to screen readers', async () => {
    let capturedProgressCb: ((fractional: number) => void) | null = null;
    let resolveTier2: () => void;
    mockTier2LoadModel.mockImplementation(
      (_preset: unknown, progressCb: ((p: number) => void) | undefined) => {
        capturedProgressCb = progressCb ?? null;
        return new Promise<void>((res) => {
          resolveTier2 = res;
        });
      },
    );

    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => getByTestId('onboarding-download-screen'));

    await act(async () => {
      capturedProgressCb?.(0.5);
    });
    await waitFor(() => {
      const bar = getByTestId('download-progress');
      expect(bar.props.accessibilityLabel).toBe('50 percent downloaded');
      expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 50 });
      expect(getByTestId('download-percent')).toHaveTextContent('50%');
    });

    await act(async () => {
      resolveTier2();
      await Promise.resolve();
    });
  });

  it('records installed model with format pte after tier2LoadModel resolves', async () => {
    mockTier2LoadModel.mockResolvedValue(undefined);
    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockRecordInstalledModel).toHaveBeenCalledWith(
        expect.objectContaining({
          id: DEFAULT_MODEL_ID,
          format: 'pte',
          local_path: null,
          runtime: 'local',
        }),
      );
    });
  });

  it('navigates to app after successful tier2 download and installed_models record', async () => {
    mockTier2LoadModel.mockResolvedValue(undefined);
    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/(app)' }));
    });
  });

  it('shows an error message when tier2LoadModel throws', async () => {
    mockTier2LoadModel.mockRejectedValue(new Error('Network error downloading model shard'));
    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => {
      const errEl = getByTestId('download-error');
      expect(errEl).toHaveTextContent(
        'Download failed. You can try again or continue without the model.',
      );
      expect(errEl).not.toHaveTextContent(/model shard/);
    });
  });

  it('stops saying that it downloads once the download has failed', async () => {
    mockTier2LoadModel.mockRejectedValue(new Error('connection reset'));
    const { getByTestId, queryByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => getByTestId('download-error'));
    expect(getByTestId('download-headline')).toHaveTextContent('The download did not finish');
    expect(queryByTestId('download-reassurance')).toBeNull();
  });

  it('does NOT call finishOnboarding when tier2LoadModel fails', async () => {
    mockTier2LoadModel.mockRejectedValue(new Error('quota exceeded'));
    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => getByTestId('download-error'));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('offers a retry after a failed download and finishes onboarding when it succeeds', async () => {
    mockTier2LoadModel.mockRejectedValueOnce(new Error('connection reset'));
    const { getByTestId, queryByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => getByTestId('download-error'));
    expect(mockTier2LoadModel).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.press(getByTestId('download-retry-btn'));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockTier2LoadModel).toHaveBeenCalledTimes(2);
      expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/(app)' }));
    });
    expect(queryByTestId('download-error')).toBeNull();
  });

  it('does not offer a retry while a download is running', async () => {
    mockTier2LoadModel.mockImplementation(() => new Promise<void>(() => undefined));
    const { getByTestId, queryByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => getByTestId('onboarding-download-screen'));
    expect(queryByTestId('download-retry-btn')).toBeNull();
  });

  it('keeps the download running when the user skips to chat and finishes it quietly', async () => {
    const { _setExecutorchResourcesForTesting } = require('../services/executorchModels');
    const { useModelInstallStore } = require('../src/features/model-picker/installStore');
    const { useModelStore } = require('../src/features/model-picker/store');
    const cancelFetching = jest.fn().mockResolvedValue(undefined);
    _setExecutorchResourcesForTesting({ cancelFetching, deleteResources: jest.fn() });
    let finishDownload: () => void = () => undefined;
    mockTier2LoadModel.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishDownload = resolve;
        }),
    );

    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(useModelInstallStore.getState().jobs[DEFAULT_MODEL_ID]?.status).toBe('downloading');
    });
    const selectedBefore = useModelStore.getState().selectedModel;

    await act(async () => {
      fireEvent.press(getByTestId('download-skip-btn'));
      await Promise.resolve();
    });

    expect(cancelFetching).not.toHaveBeenCalled();
    expect(useModelInstallStore.getState().jobs[DEFAULT_MODEL_ID]?.status).toBe('downloading');
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/(app)' }));

    await act(async () => {
      finishDownload();
    });

    await waitFor(() => {
      expect(useModelInstallStore.getState().jobs[DEFAULT_MODEL_ID]?.status).toBe('ready');
    });
    expect(useModelInstallStore.getState().installedModelIds).toContain(DEFAULT_MODEL_ID);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(useModelStore.getState().selectedModel).toBe(selectedBefore);
    _setExecutorchResourcesForTesting(null);
  });

  it('does NOT silently fall through to finishOnboarding when no preset and no downloadUrl', async () => {
    const { getDefaultModel } = require('@agiworkforce/local-llm');
    const currentDefaultModel = (getDefaultModel as jest.Mock)();
    (getDefaultModel as jest.Mock).mockReturnValue({
      ...currentDefaultModel,
      executorchPreset: undefined,
      downloadUrl: undefined,
      checksum: undefined,
      format: undefined,
    });

    const { getByTestId } = await renderAtDeviceTier();
    await act(async () => {
      fireEvent.press(getByTestId('device-tier-download-btn'));
      await Promise.resolve();
    });

    await waitFor(() => {
      const errEl = getByTestId('download-error');
      expect(errEl).toHaveTextContent(/cannot be downloaded yet/);
    });
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockTier2LoadModel).not.toHaveBeenCalled();
  });
});

describe('Model picker, system-runtime-only models capability-gated', () => {
  it('LOCAL_MODEL_LIST includes the iOS system model fixture', () => {
    const { LOCAL_MODEL_LIST } = require('../src/features/model-picker/service');
    expect(
      (LOCAL_MODEL_LIST as Array<{ id: string }>).some((m) => m.id === IOS_SYSTEM_MODEL_ID),
    ).toBe(true);
  });

  it('LOCAL_MODEL_LIST leaves out the Android system model on iOS', () => {
    const { LOCAL_MODEL_LIST } = require('../src/features/model-picker/service');
    expect(
      (LOCAL_MODEL_LIST as Array<{ id: string }>).some((m) => m.id === ANDROID_SYSTEM_MODEL_ID),
    ).toBe(false);
  });

  it('LOCAL_MODEL_LIST includes the default model fixture', () => {
    const { LOCAL_MODEL_LIST } = require('../src/features/model-picker/service');
    expect((LOCAL_MODEL_LIST as Array<{ id: string }>).some((m) => m.id === DEFAULT_MODEL_ID)).toBe(
      true,
    );
  });
});

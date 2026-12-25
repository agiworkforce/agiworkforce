/* eslint-disable @typescript-eslint/no-require-imports */
/**
 *
 * Tests:
 *   performanceMonitor service:
 *     1. recordPerfEvent stores and returns events
 *     2. getPerfEventsLastDays returns only recent events
 *     3. getRollingStats computes correct averages
 *     4. recordBenchmark + getBenchmarkHistory round-trip
 *     5. clearPerfData wipes all keys
 *     6. runBenchmark produces correct shape and persists result
 *     7. getThermalState returns a valid state
 *
 *   MMKV persistence (PERF_* keys):
 *     8. Exported key constants have correct values
 *     9. Bool round-trip via raw mmkv storage
 *
 *   PerformanceScreen rendering:
 *    10. Renders header "Performance"
 *    11. Renders "Device Tier" card
 *    12. Renders "Active Model" card
 *    13. Renders "Benchmark This Device" card
 *    14. Renders "Thermal State" card
 *    15. Renders "Inference settings" section
 *    16. Renders the three toggle labels
 *    17. Renders Run Benchmark button
 *    18. Run Benchmark button has correct accessibility role
 *    19. Switches have accessibilityRole switch (1 total)
 */

const mockStorage = new Map<string, string>();

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store) => store.persist.rehydrate()),
  storage: {
    getString: (key: string) => mockStorage.get(key) ?? undefined,
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('@agiworkforce/local-llm', () => {
  const actual = jest.requireActual(
    '@agiworkforce/local-llm',
  ) as typeof import('@agiworkforce/local-llm');
  return {
    ...actual,
    isThermallyThrottled: jest.fn().mockReturnValue(false),
    getCapabilities: jest.fn().mockResolvedValue({
      totalRAMMB: 8192,
      osVersion: '18.0',
      thermalThrottled: false,
      tier1Available: true,
      tier1Runtime: 'foundation_models',
      tier2Available: true,
      tier3Available: true,
    }),
    detectCapabilities: jest.fn().mockResolvedValue({
      totalRAMMB: 8192,
      osVersion: '18.0',
      thermalThrottled: false,
      tier1Available: true,
      tier1Runtime: 'foundation_models',
      tier2Available: true,
      tier3Available: true,
    }),
    refreshCapabilities: jest.fn().mockResolvedValue({}),
    getModelById: jest.fn(actual.getModelById),
    loadedLocalModel: jest.fn().mockReturnValue(null),
    unloadLocalModels: jest.fn().mockResolvedValue(undefined),
    localGenerate: jest
      .fn()
      .mockImplementation(async (_path: unknown, opts: { onToken?: (t: string) => void }) => {
        for (let i = 0; i < 10; i++) {
          opts.onToken?.('tok');
        }
        return { text: 'benchmark result', runtime: 'foundation_models', aborted: false };
      }),
    selectTier: jest.fn().mockResolvedValue({ tier: 1, runtime: 'foundation_models' }),
  };
});

jest.mock('@/src/features/model-picker/localModelRuntime', () => ({
  resolveLocalModelRef: jest.fn(),
}));

const { NativeModules } = require('react-native');
NativeModules.AGIFoundationModels = {
  getThermalState: jest.fn().mockReturnValue(0),
  isThermallyThrottled: jest.fn().mockReturnValue(false),
};

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    Easing: { linear: (value: number) => value },
    cancelAnimation: jest.fn(),
    useAnimatedProps: (factory: () => unknown) => factory(),
    withRepeat: <T,>(value: T) => value,
    withTiming: <T,>(value: T) => value,
    default: {
      createAnimatedComponent: (component: unknown) => component,
      View: ({ children, style }: { children: React.ReactNode; style?: object }) => (
        <View style={style}>{children}</View>
      ),
    },
    useAnimatedStyle: (fn: () => object) => fn(),
    useSharedValue: (initial: number) => ({ value: initial }),
    withSpring: (toValue: number) => toValue,
  };
});

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

jest.mock('react-native-svg', () => {
  const { View, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      accessibilityLabel,
    }: {
      children: React.ReactNode;
      accessibilityLabel?: string;
    }) => <View accessibilityLabel={accessibilityLabel}>{children}</View>,
    Polyline: () => null,
    Line: () => null,
    Circle: () => null,
    Defs: () => null,
    FeGaussianBlur: () => null,
    Filter: () => null,
    G: () => null,
    Image: () => null,
    Mask: () => null,
    Path: () => null,
    Text: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
  };
});

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    canGoBack: jest.fn().mockReturnValue(true),
    back: jest.fn(),
  }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

jest.mock('lucide-react-native', () => {
  const { Text } = require('react-native');
  const icon = () => <Text>icon</Text>;
  return {
    ArrowLeft: icon,
    Cpu: icon,
    Zap: icon,
    Thermometer: icon,
    PlayCircle: icon,
    BarChart2: icon,
    Timer: icon,
    MemoryStick: icon,
  };
});

function makePerfEvent(
  overrides: Partial<import('../services/performanceMonitor').PerfEvent> = {},
): import('../services/performanceMonitor').PerfEvent {
  return {
    ts: Date.now(),
    tokensPerSecond: 20,
    firstTokenLatencyMs: 150,
    peakMemoryMB: 512,
    backend: 'foundation_models',
    thermalState: 'nominal',
    ...overrides,
  };
}

import {
  recordPerfEvent,
  getPerfEventsLastDays,
  getRollingStats,
  recordBenchmark,
  getBenchmarkHistory,
  clearPerfData,
  runBenchmark,
  getThermalState,
} from '../services/performanceMonitor';
import { formatDaysAgo } from '@agiworkforce/utils/format';
import { SYNTHETIC_LOCAL_MODEL_ID } from '../test-utils/modelFixtures';

const mockLocalLlm = require('@agiworkforce/local-llm') as typeof import('@agiworkforce/local-llm');
const mockIsThermallyThrottled = mockLocalLlm.isThermallyThrottled as jest.MockedFunction<
  () => boolean
>;
const DEFAULT_LOCAL_MODEL_ID = mockLocalLlm.getDefaultModel().id;

describe('performanceMonitor service', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockIsThermallyThrottled.mockReturnValue(false);
  });

  it('recordPerfEvent stores events and returns them via getPerfEventsLastDays', () => {
    const event = makePerfEvent({ tokensPerSecond: 42 });
    recordPerfEvent(event);
    const events = getPerfEventsLastDays(7);
    expect(events.length).toBe(1);
    expect(events[0]!.tokensPerSecond).toBe(42);
  });

  it('getPerfEventsLastDays excludes events older than N days', () => {
    const old = makePerfEvent({ ts: Date.now() - 8 * 24 * 60 * 60 * 1000, tokensPerSecond: 5 });
    const recent = makePerfEvent({ ts: Date.now(), tokensPerSecond: 30 });
    recordPerfEvent(old);
    recordPerfEvent(recent);
    const events = getPerfEventsLastDays(7);
    expect(events.length).toBe(1);
    expect(events[0]!.tokensPerSecond).toBe(30);
  });

  it('getRollingStats returns correct average tok/s and TTFT', () => {
    recordPerfEvent(makePerfEvent({ tokensPerSecond: 10, firstTokenLatencyMs: 100 }));
    recordPerfEvent(makePerfEvent({ tokensPerSecond: 20, firstTokenLatencyMs: 200 }));
    recordPerfEvent(makePerfEvent({ tokensPerSecond: 30, firstTokenLatencyMs: 300 }));
    const stats = getRollingStats();
    expect(stats.sampleCount).toBe(3);
    expect(stats.avgToksPerSecond).toBeCloseTo(20, 1);
    expect(stats.avgFirstTokenLatencyMs).toBeCloseTo(200, 1);
  });

  it('recordBenchmark persists and getBenchmarkHistory returns results newest-first', () => {
    const r1: import('../services/performanceMonitor').BenchmarkResult = {
      ts: 1000,
      modelId: DEFAULT_LOCAL_MODEL_ID,
      backend: 'foundation_models',
      tokensPerSecond: 25,
      firstTokenLatencyMs: 180,
      peakMemoryMB: 0,
      thermalState: 'nominal',
      promptTokens: 12,
      outputTokens: 60,
    };
    const r2 = { ...r1, ts: 2000, tokensPerSecond: 30 };
    recordBenchmark(r1);
    recordBenchmark(r2);
    const history = getBenchmarkHistory();
    expect(history.length).toBe(2);
    expect(history[0]!.ts).toBe(2000);
    expect(history[1]!.ts).toBe(1000);
  });

  it('clearPerfData wipes events and benchmarks', () => {
    recordPerfEvent(makePerfEvent());
    recordBenchmark({
      ts: Date.now(),
      modelId: SYNTHETIC_LOCAL_MODEL_ID,
      backend: 'llama_rn',
      tokensPerSecond: 10,
      firstTokenLatencyMs: 200,
      peakMemoryMB: 256,
      thermalState: 'nominal',
      promptTokens: 5,
      outputTokens: 20,
    });
    clearPerfData();
    expect(getPerfEventsLastDays(7).length).toBe(0);
    expect(getBenchmarkHistory().length).toBe(0);
  });

  it('runBenchmark calls generate and persists result', async () => {
    const generate = jest
      .fn()
      .mockImplementation(async ({ onToken }: { prompt: string; onToken: (t: string) => void }) => {
        for (let i = 0; i < 20; i++) onToken('x');
        return { text: 'done', tokenCount: 20, runtime: 'executorch', aborted: false };
      });

    const result = await runBenchmark({
      modelId: DEFAULT_LOCAL_MODEL_ID,
      generate,
    });

    expect(result.modelId).toBe(DEFAULT_LOCAL_MODEL_ID);
    expect(result.backend).toBe('executorch');
    expect(result.outputTokens).toBe(20);
    expect(result.tokensPerSecond).toBeGreaterThan(0);
    expect(result.firstTokenLatencyMs).toBeGreaterThanOrEqual(0);
    expect(result.thermalState).toBe('nominal');

    const history = getBenchmarkHistory();
    expect(history[0]!.modelId).toBe(DEFAULT_LOCAL_MODEL_ID);
  });

  it('does not persist an aborted benchmark', async () => {
    await expect(
      runBenchmark({
        modelId: DEFAULT_LOCAL_MODEL_ID,
        generate: async () => ({ text: '', tokenCount: 2, runtime: 'executorch', aborted: true }),
      }),
    ).rejects.toThrow('interrupted');
    expect(getBenchmarkHistory()).toEqual([]);
  });

  it('getThermalState returns a valid thermal state string', () => {
    const state = getThermalState();
    expect(['nominal', 'fair', 'serious', 'critical']).toContain(state);
  });

  it('getThermalState maps the exported local capability thermal signal', () => {
    mockIsThermallyThrottled.mockReturnValueOnce(true);
    expect(getThermalState()).toBe('serious');

    mockIsThermallyThrottled.mockReturnValueOnce(false);
    expect(getThermalState()).toBe('nominal');
  });
});

import { PERF_CHIP_SHOW_KEY } from '../app/(app)/settings/performance';

describe('perf settings MMKV keys', () => {
  beforeEach(() => {
    mockStorage.clear();
  });

  // 8. Exported key constants
  it('exports only the settings key that a consumer actually reads', () => {
    expect(PERF_CHIP_SHOW_KEY).toBe('perf-show-chip-v1');
  });

  it('bool round-trip via raw mmkv storage', () => {
    const { storage } = require('../lib/mmkv');
    storage.set('perf-show-chip-v1', 'false');
    expect(storage.getString('perf-show-chip-v1')).toBe('false');
    storage.set('perf-show-chip-v1', 'true');
    expect(storage.getString('perf-show-chip-v1')).toBe('true');
  });
});

import { act, fireEvent, render } from '@testing-library/react-native';
import PerformanceScreen from '../app/(app)/settings/performance';

async function renderSettledPerformanceScreen() {
  const result = render(<PerformanceScreen />);
  await act(async () => {
    await Promise.resolve();
  });
  return result;
}

describe('PerformanceScreen rendering', () => {
  beforeEach(() => {
    mockStorage.clear();
    jest.clearAllMocks();
    const { resolveLocalModelRef } = require('@/src/features/model-picker/localModelRuntime');
    resolveLocalModelRef.mockReset();
    resolveLocalModelRef.mockImplementation(async (modelId: string) => ({
      modelId,
      displayName: 'Fixture local model',
      installed: true,
    }));
    (mockLocalLlm.loadedLocalModel as jest.Mock).mockReturnValue(null);
    const { useModelStore } = require('@/src/features/model-picker/store');
    useModelStore.setState({ selectedModel: DEFAULT_LOCAL_MODEL_ID });
  });

  it('renders the "Performance" header', async () => {
    const { getAllByText } = await renderSettledPerformanceScreen();
    expect(getAllByText('Performance').length).toBeGreaterThanOrEqual(1);
  });

  it('shows the last stored benchmark from an earlier session on mount', async () => {
    recordBenchmark({
      ts: new Date(2026, 5, 3, 12).getTime(),
      modelId: DEFAULT_LOCAL_MODEL_ID,
      backend: 'llama_rn',
      tokensPerSecond: 31.4,
      firstTokenLatencyMs: 212,
      peakMemoryMB: 0,
      thermalState: 'nominal',
      promptTokens: 12,
      outputTokens: 60,
    });
    const { getByText } = await renderSettledPerformanceScreen();
    expect(
      getByText(`Last benchmark result, ${formatDaysAgo(new Date(2026, 5, 3, 12))}`),
    ).toBeTruthy();
    expect(getByText('31')).toBeTruthy();
    expect(getByText('212ms')).toBeTruthy();
  });

  it('shows no benchmark block when none has been stored', async () => {
    const { queryByText } = await renderSettledPerformanceScreen();
    expect(queryByText(/Last benchmark result/)).toBeNull();
  });

  it('announces the newest sample as the most recent value on both charts', async () => {
    const now = Date.now();
    recordPerfEvent(
      makePerfEvent({ ts: now - 60_000, tokensPerSecond: 11, firstTokenLatencyMs: 900 }),
    );
    recordPerfEvent(makePerfEvent({ ts: now, tokensPerSecond: 47, firstTokenLatencyMs: 130 }));
    const { getByLabelText } = await renderSettledPerformanceScreen();
    expect(
      getByLabelText(/Tokens per second over the last 7 days\..*Most recent: 47 t\/s/),
    ).toBeTruthy();
    expect(
      getByLabelText(/First-token latency over the last 7 days\..*Most recent: 130 ms/),
    ).toBeTruthy();
  });

  it('renders the Device Tier card heading', async () => {
    const { getByText } = await renderSettledPerformanceScreen();
    expect(getByText('Device Tier')).toBeTruthy();
  });

  it('falls back to the runtime OS version when local capabilities omit it', async () => {
    const { getCapabilities } = require('@agiworkforce/local-llm');
    const { Platform } = require('react-native');
    getCapabilities.mockResolvedValueOnce({
      totalRAMMB: 8192,
      osVersion: '',
      thermalThrottled: false,
      tier1Available: true,
      tier1Runtime: 'foundation_models',
      tier2Available: true,
      tier3Available: true,
    });
    const osName =
      Platform.OS === 'ios'
        ? 'iOS'
        : Platform.OS === 'android'
          ? 'Android'
          : `${Platform.OS.charAt(0).toUpperCase()}${Platform.OS.slice(1)}`;

    const { getByText, queryByText } = await renderSettledPerformanceScreen();

    expect(getByText(`${osName} ${String(Platform.Version)}`)).toBeTruthy();
    expect(queryByText('Unknown')).toBeNull();
  });

  it('renders the Active Model card heading', async () => {
    const { getByText } = await renderSettledPerformanceScreen();
    expect(getByText('Active Model')).toBeTruthy();
  });

  it('renders "Benchmark This Device" card', async () => {
    const { getByText } = await renderSettledPerformanceScreen();
    expect(getByText('Benchmark This Device')).toBeTruthy();
  });

  it('renders Thermal State card heading', async () => {
    const { getByText } = await renderSettledPerformanceScreen();
    expect(getByText('Thermal State')).toBeTruthy();
  });

  it('renders the "Inference settings" section label', async () => {
    const { getByText } = await renderSettledPerformanceScreen();
    expect(getByText('Inference settings')).toBeTruthy();
  });

  it('offers only toggles that change runtime behaviour', async () => {
    const { getByText, queryByText } = await renderSettledPerformanceScreen();
    expect(getByText('Show performance chip in chat')).toBeTruthy();
    expect(getByText('Shows tok/s under on-device replies')).toBeTruthy();
    expect(queryByText('Shows tok/s and TTFT under each assistant response')).toBeNull();
    expect(queryByText('Pause at serious thermal')).toBeNull();
    expect(queryByText('Pause at 15% battery')).toBeNull();
  });

  it('renders the Run Benchmark button', async () => {
    const { getByText } = await renderSettledPerformanceScreen();
    expect(getByText('Run Benchmark')).toBeTruthy();
  });

  it('Run Benchmark button has correct accessibility role', async () => {
    const { getByRole } = await renderSettledPerformanceScreen();
    const btn = getByRole('button', { name: 'Run Benchmark' });
    expect(btn).toBeTruthy();
  });

  it('disables Run Benchmark and hints at a download while no model is selected', async () => {
    const { useModelStore } = require('@/src/features/model-picker/store');
    useModelStore.setState({ selectedModel: null });
    const { getByRole, getByText } = await renderSettledPerformanceScreen();
    expect(getByRole('button', { name: 'Run Benchmark' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(getByText('Download a model to run a benchmark.')).toBeTruthy();
  });

  it('enables Run Benchmark once a model is selected', async () => {
    const { useModelStore } = require('@/src/features/model-picker/store');
    useModelStore.setState({ selectedModel: DEFAULT_LOCAL_MODEL_ID });
    const { getByRole, queryByText } = await renderSettledPerformanceScreen();
    expect(getByRole('button', { name: 'Run Benchmark' }).props.accessibilityState).toMatchObject({
      disabled: false,
    });
    expect(queryByText('Download a model to run a benchmark.')).toBeNull();
    await act(async () => {
      useModelStore.setState({ selectedModel: null });
    });
  });

  it('refuses unresolved local admission before generation or persistence', async () => {
    const { resolveLocalModelRef } = require('@/src/features/model-picker/localModelRuntime');
    resolveLocalModelRef.mockRejectedValue(new Error('not downloaded'));
    const screen = await renderSettledPerformanceScreen();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Run Benchmark' }));
    });
    expect(mockLocalLlm.localGenerate).not.toHaveBeenCalled();
    expect(getBenchmarkHistory()).toEqual([]);
    expect(screen.getByText(/Choose an available on-device model/)).toBeTruthy();
  });

  it('benchmarks an available system model without an installation row', async () => {
    const { resolveLocalModelRef } = require('@/src/features/model-picker/localModelRuntime');
    const { useModelStore } = require('@/src/features/model-picker/store');
    const systemModel = mockLocalLlm.getSystemModelForTier1Runtime('foundation_models')!;
    useModelStore.setState({ selectedModel: systemModel.id });
    resolveLocalModelRef.mockResolvedValue({
      modelId: systemModel.id,
      displayName: systemModel.displayName,
      installed: false,
    });
    const screen = await renderSettledPerformanceScreen();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Run Benchmark' }));
    });
    expect(mockLocalLlm.localGenerate).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({
        modelId: systemModel.id,
      }),
    );
    expect(getBenchmarkHistory()[0]).toMatchObject({
      modelId: systemModel.id,
      backend: 'foundation_models',
    });
  });

  it('captures the resolved model and path and ignores duplicate starts', async () => {
    const { resolveLocalModelRef } = require('@/src/features/model-picker/localModelRuntime');
    const { useModelStore } = require('@/src/features/model-picker/store');
    const path = 'file:///documents/models/fixture/model.gguf';
    resolveLocalModelRef.mockResolvedValue({
      modelId: DEFAULT_LOCAL_MODEL_ID,
      modelPath: path,
      displayName: 'Fixture',
      installed: true,
    });
    let finish!: (result: import('@agiworkforce/local-llm').GenerateResult) => void;
    (mockLocalLlm.localGenerate as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const screen = await renderSettledPerformanceScreen();
    await act(async () => {
      const button = screen.getByRole('button', { name: 'Run Benchmark' });
      fireEvent.press(button);
      fireEvent.press(button);
    });
    expect(mockLocalLlm.localGenerate).toHaveBeenCalledTimes(1);
    expect(mockLocalLlm.localGenerate).toHaveBeenCalledWith(
      path,
      expect.objectContaining({
        modelId: DEFAULT_LOCAL_MODEL_ID,
      }),
    );
    await act(async () => {
      useModelStore.setState({ selectedModel: SYNTHETIC_LOCAL_MODEL_ID });
      finish({ text: 'done', runtime: 'llama_rn', aborted: false });
    });
    expect(getBenchmarkHistory()).toHaveLength(1);
    expect(getBenchmarkHistory()[0]).toMatchObject({
      modelId: DEFAULT_LOCAL_MODEL_ID,
      backend: 'llama_rn',
    });
  });

  it('shows interrupted generation without persisting success', async () => {
    (mockLocalLlm.localGenerate as jest.Mock).mockResolvedValueOnce({
      text: 'partial',
      runtime: 'executorch',
      aborted: true,
    });
    const screen = await renderSettledPerformanceScreen();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Run Benchmark' }));
    });
    expect(getBenchmarkHistory()).toEqual([]);
    expect(screen.getByText(/Benchmark could not finish/)).toBeTruthy();
  });

  it('does not label another resident preset as the selected model', async () => {
    const other = mockLocalLlm
      .getShippableModels()
      .find((model) => model.id !== DEFAULT_LOCAL_MODEL_ID && model.executorchPreset)!;
    (mockLocalLlm.loadedLocalModel as jest.Mock).mockReturnValue({
      runtime: 'executorch',
      preset: other.executorchPreset!.modelName,
    });
    const screen = await renderSettledPerformanceScreen();
    expect(screen.getByText('Another local model is loaded in memory')).toBeTruthy();
    expect(screen.queryByText('Loaded in memory')).toBeNull();
    expect(screen.getByRole('button', { name: 'Load model now' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unload local models from memory' })).toBeNull();
  });

  it('restores the unload action after a busy rejection and allows retry', async () => {
    const { useModelStore } = require('@/src/features/model-picker/store');
    const { loadedLocalModel, unloadLocalModels } = require('@agiworkforce/local-llm');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    useModelStore.setState({ selectedModel: DEFAULT_LOCAL_MODEL_ID });
    loadedLocalModel.mockReturnValue({
      runtime: 'executorch',
      preset: mockLocalLlm.getDefaultModel().executorchPreset!.modelName,
    });
    unloadLocalModels.mockRejectedValueOnce(new Error('ExecuTorch is busy'));
    const screen = await renderSettledPerformanceScreen();

    try {
      await act(async () => {
        fireEvent.press(screen.getByRole('button', { name: 'Unload local models from memory' }));
      });
      expect(
        screen.getByText(
          'Failed to unload: Wait for any active response to finish, then try again.',
        ),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'Unload local models from memory',
        }).props.accessibilityState,
      ).toMatchObject({ disabled: false });
      expect(screen.queryByText('Working…')).toBeNull();

      loadedLocalModel.mockReturnValue(null);
      await act(async () => {
        fireEvent.press(screen.getByRole('button', { name: 'Unload local models from memory' }));
      });
      expect(unloadLocalModels).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('button', { name: 'Load model now' })).toBeTruthy();
      expect(screen.queryByText(/Failed to unload/)).toBeNull();
    } finally {
      screen.unmount();
      loadedLocalModel.mockReturnValue(null);
      useModelStore.setState({ selectedModel: null });
      warn.mockRestore();
    }
  });

  it('switches have accessibilityRole switch (1 total)', async () => {
    const { getAllByRole } = await renderSettledPerformanceScreen();
    const switches = getAllByRole('switch');
    expect(switches.length).toBe(1);
  });
});

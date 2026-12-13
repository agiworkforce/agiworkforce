/* eslint-disable @typescript-eslint/no-require-imports */

import { Alert, Dimensions, StyleSheet } from 'react-native';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { PRODUCT_BRAND } from '@agiworkforce/types';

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
}));

jest.mock('lucide-react-native', () => {
  const { Text } = require('react-native');
  const icon = ({ testID }: { testID?: string }) => <Text testID={testID}>icon</Text>;
  return {
    ChevronDown: icon,
    ChevronUp: icon,
    Clock: icon,
    Cloud: icon,
    ShieldCheck: icon,
    Smartphone: icon,
    Cpu: icon,
    Lightbulb: icon,
    Plane: icon,
    Settings: icon,
    Shield: icon,
  };
});

const mockStoredValues = new Map<string, string>();
const mockStorageSet = jest.fn((key: unknown, value: unknown) => {
  mockStoredValues.set(String(key), String(value));
});
const mockStorageGet = jest.fn((key: unknown) => mockStoredValues.get(String(key)));
const mockStorageDelete = jest.fn((key: unknown) => {
  mockStoredValues.delete(String(key));
});
let mockModelPickerProps: { onSelect?: (modelId: string) => void } | null = null;
jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store) => store.persist.rehydrate()),
  storage: {
    getString: (...args: unknown[]) => mockStorageGet(...args),
    set: (...args: unknown[]) => mockStorageSet(...args),
    delete: (...args: unknown[]) => mockStorageDelete(...args),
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
  ModelPickerSheet: jest.fn((props: { onSelect?: (modelId: string) => void }) => {
    mockModelPickerProps = props;
    return null;
  }),
}));

const mockIsDisclosureSatisfied = jest.fn().mockReturnValue(false);
const mockComposeShortFirstRunDisclosure = jest.fn((...args: unknown[]) =>
  jest.requireActual('@agiworkforce/compliance').composeShortFirstRunDisclosure(...args),
);
const mockRecordDisclosureAcceptance = jest.fn().mockImplementation(async (args) => {
  args.ledger.write({
    version: 1,
    acceptedAt: new Date().toISOString(),
    surface: args.surface,
    disclosureCopyHash: 'fixture-disclosure-hash',
    managedCloudAccepted: args.managedCloudAccepted,
    chineseHqProvidersAccepted: [...args.chineseHqProvidersAccepted],
  });
});
jest.mock('@agiworkforce/compliance', () => ({
  ...jest.requireActual('@agiworkforce/compliance'),
  composeShortFirstRunDisclosure: (...args: unknown[]) =>
    mockComposeShortFirstRunDisclosure(...args),
  isDisclosureSatisfied: (...args: unknown[]) => mockIsDisclosureSatisfied(...args),
  recordDisclosureAcceptance: (...args: unknown[]) => mockRecordDisclosureAcceptance(...args),
  DISCLOSURE_LEDGER_KEY: 'disclosure_ledger',
}));

const mockOpenInAppBrowser = jest.fn().mockResolvedValue(true);
jest.mock('../lib/safeOpenURL', () => ({
  openInAppBrowser: (...args: unknown[]) => mockOpenInAppBrowser(...args),
}));

const mockDetectCapabilities = jest.fn(() => new Promise(() => {}));
const mockGetInstalledModel = jest.fn().mockResolvedValue(null);
const DEFAULT_LOCAL_MODEL_ID = 'fixture-default-local-model';
const LITE_LOCAL_MODEL_ID = 'fixture-lite-local-model';

jest.mock('../storage/installedModels', () => ({
  getInstalledModel: (...args: unknown[]) => mockGetInstalledModel(...args),
  recordInstalledModel: jest.fn().mockResolvedValue(undefined),
}));

// Declared as a hoisted function so the `@agiworkforce/local-llm` factory can
// build them: the model store is now imported at onboarding module scope and
// reads the catalogue during that import, before any `const` has run.
function mockMakeLocalModelFixtures() {
  const base = {
    id: DEFAULT_LOCAL_MODEL_ID,
    displayName: 'Fixture Standard',
    family: 'fixture-family',
    paramCountB: 1.5,
    fileSizeBytes: 1_073_741_824,
    supportedRuntimes: ['gguf'],
    contextWindow: 32768,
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
  };
  return [
    base,
    {
      ...base,
      id: LITE_LOCAL_MODEL_ID,
      displayName: 'AGI Lite',
      family: 'fixture-lite-family',
      paramCountB: 1,
      fileSizeBytes: 600_000_000,
      role: 'lite-mode',
    },
  ];
}

const [mockDefaultLocalModel, mockLiteLocalModel] = mockMakeLocalModelFixtures();

jest.mock('@agiworkforce/local-llm', () => ({
  detectCapabilities: (...args: unknown[]) => mockDetectCapabilities(...args),
  getDefaultModel: jest.fn(() => mockMakeLocalModelFixtures()[0]),
  getModelById: jest.fn((id: string) =>
    mockMakeLocalModelFixtures().find((model) => model.id === id),
  ),
  getShippableModels: jest.fn(() => mockMakeLocalModelFixtures()),
  getSystemModelForTier1Runtime: jest.fn(() => undefined),
  hasRunnableGgufArtifacts: jest.fn(() => true),
  tier2LoadModel: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    platform: {
      ios: { model: 'iPhone14', systemVersion: '18.0' },
    },
    deviceName: 'Test iPhone',
  },
}));

import OnboardingScreen from '../app/(public)/onboarding';
import { getDefaultModel } from '@agiworkforce/local-llm';
import {
  PRIVACY_POLICY_PATH,
  TERMS_OF_USE_PATH,
} from '../src/features/onboarding/components/FirstRunDisclosure';
import { SHORT_DISCLOSURE_SUMMARY } from '@agiworkforce/compliance';
import { webContentPageUrl } from '../src/platform/webContentPage';
import { CLOUD_PROVIDER_CONSENT_KEY } from '../services/providerConsent';
import {
  CLOUD_CHAT_POST_AUTH_INTENT,
  POST_AUTH_INTENT_PARAM,
} from '../src/features/auth/services/postAuthIntent';

async function reachDeviceTier(getByTestId: (id: string) => unknown) {
  await waitFor(() => expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy());
}

describe('Onboarding', () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockStoredValues.clear();
    mockModelPickerProps = null;
    mockIsDisclosureSatisfied.mockReturnValue(false);
    mockGetInstalledModel.mockResolvedValue(null);
  });

  describe('Hero screen (initial)', () => {
    it('renders with testID onboarding-root', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId('onboarding-root')).toBeTruthy();
    });

    it('shows hero screen testID', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId('onboarding-hero-screen')).toBeTruthy();
    });

    it('shows the logo symbol alone, named for screen readers, with no wordmark', () => {
      const { getByTestId, getByLabelText, queryByTestId, queryByText } = render(
        <OnboardingScreen />,
      );
      expect(getByTestId('hero-brand-mark')).toBeTruthy();
      expect(getByLabelText(PRODUCT_BRAND)).toBeTruthy();
      expect(queryByTestId('hero-wordmark')).toBeNull();
      expect(queryByText('AGI')).toBeNull();
    });

    it('makes the tagline the heading of the hero', () => {
      const { getByRole } = render(<OnboardingScreen />);
      expect(getByRole('header', { name: 'Your AI workspace for everyday work.' })).toBeTruthy();
    });

    it('shows the polished hero tagline', () => {
      const { getByText } = render(<OnboardingScreen />);
      expect(getByText('Your AI workspace for everyday work.')).toBeTruthy();
    });

    it('shows hero tagline testID', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId('hero-tagline')).toBeTruthy();
    });

    it('shows locked footer copy', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId('hero-footer')).toBeTruthy();
    });

    it('states the AI notice and what each mode keeps as plain rows, once each', () => {
      const { getByTestId, getAllByText } = render(<OnboardingScreen />);
      expect(getByTestId('hero-notice-ai')).toHaveTextContent(SHORT_DISCLOSURE_SUMMARY, {
        exact: false,
      });
      for (const id of ['local', 'cloud', 'tracking']) {
        expect(getByTestId(`hero-notice-${id}`)).toBeTruthy();
      }
      expect(getAllByText(/make mistakes/)).toHaveLength(1);
    });

    it('sets the notice text at 17 points and keeps it left-aligned', () => {
      const { getByText } = render(<OnboardingScreen />);
      const style = StyleSheet.flatten(getByText(SHORT_DISCLOSURE_SUMMARY).props.style);
      expect(style.fontSize).toBe(17);
      expect(style.textAlign).toBe('left');
    });

    it('holds every step to one centred form column that never exceeds an iPhone window', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      const style = StyleSheet.flatten(getByTestId('onboarding-column').props.style);
      expect(style.maxWidth).toBe(440);
      expect(style.width).toBe('100%');
      expect(style.alignSelf).toBe('center');
    });

    it('names this device, not a phone, in the local notice', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId('hero-notice-local')).not.toHaveTextContent(/phone/i);
    });

    it('shows the agreement line above the button with both links', () => {
      const { getByTestId, getByRole } = render(<OnboardingScreen />);
      expect(getByTestId('hero-legal-line')).toHaveTextContent(
        'By continuing, you agree to the Terms of Use and acknowledge the Privacy Policy.',
      );
      expect(getByRole('link', { name: 'Read the terms of use' })).toBeTruthy();
      expect(getByRole('link', { name: 'Read the privacy policy' })).toBeTruthy();
    });

    it('draws the two links at the size of the sentence around them', () => {
      const { getByTestId, getByText } = render(<OnboardingScreen />);
      for (const id of ['hero-terms-link', 'hero-privacy-link']) {
        const link = getByTestId(id);
        expect(link.props.className ?? '').not.toMatch(/\btext-(xs|sm)\b/);
        const fontSize = StyleSheet.flatten(link.props.style)?.fontSize;
        expect(fontSize === undefined || fontSize >= 16).toBe(true);
      }
      expect(getByText('Terms of Use')).toBe(getByTestId('hero-terms-link'));
      expect(getByText('Privacy Policy')).toBe(getByTestId('hero-privacy-link'));
    });

    it('opens the Terms and the Privacy Policy without starting onboarding', () => {
      const { getByTestId, queryByTestId } = render(<OnboardingScreen />);
      fireEvent.press(getByTestId('hero-terms-link'));
      expect(mockOpenInAppBrowser).toHaveBeenLastCalledWith(webContentPageUrl(TERMS_OF_USE_PATH));
      fireEvent.press(getByTestId('hero-privacy-link'));
      expect(mockOpenInAppBrowser).toHaveBeenLastCalledWith(webContentPageUrl(PRIVACY_POLICY_PATH));
      expect(mockOpenInAppBrowser).toHaveBeenCalledTimes(2);
      expect(queryByTestId('onboarding-device-tier-screen')).toBeNull();
    });

    it('asks for the acknowledgement on the welcome button itself', () => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId('hero-start-chatting-btn')).toHaveTextContent('I understand, continue');
    });

    it('shows Continue when the recommended model is already installed', async () => {
      mockIsDisclosureSatisfied.mockReturnValue(true);
      mockGetInstalledModel.mockResolvedValue({
        id: DEFAULT_LOCAL_MODEL_ID,
        display_name: mockDefaultLocalModel.displayName,
        runtime: 'local',
        format: 'pte',
        size_bytes: 1_073_741_824,
        sha256: null,
        local_path: null,
        installed_at: Date.now(),
        last_used_at: null,
        capabilities: null,
      });

      const { getByTestId, getByText } = render(<OnboardingScreen />);
      await act(async () => {
        fireEvent.press(getByTestId('hero-start-chatting-btn'));
        await Promise.resolve();
      });
      await reachDeviceTier(getByTestId);

      await waitFor(() => expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy());
      await waitFor(() => expect(getByText('Continue')).toBeTruthy());
    });

    it.each([
      ['an iPhone', { width: 393, height: 852 }, false],
      ['an iPad', { width: 1032, height: 1376 }, true],
    ])('centres the local model step vertically only on %s', async (_name, screen, centred) => {
      const realGet = Dimensions.get.bind(Dimensions);
      const screenSpy = jest
        .spyOn(Dimensions, 'get')
        .mockImplementation((dim) =>
          dim === 'screen' ? { ...screen, scale: 2, fontScale: 1 } : realGet(dim),
        );
      try {
        mockIsDisclosureSatisfied.mockReturnValue(true);
        const { getByTestId } = render(<OnboardingScreen />);
        await act(async () => {
          fireEvent.press(getByTestId('hero-start-chatting-btn'));
          await Promise.resolve();
        });
        await reachDeviceTier(getByTestId);

        const content = StyleSheet.flatten(
          getByTestId('onboarding-device-tier-screen').props.contentContainerStyle,
        );
        expect(content.paddingTop).toBe(56);
        if (centred) {
          expect(content).toMatchObject({ flexGrow: 1, justifyContent: 'center' });
        } else {
          expect(content.justifyContent).toBeUndefined();
          expect(content.flexGrow).toBeUndefined();
        }
      } finally {
        screenSpy.mockRestore();
      }
    });

    it('does NOT show device-tier screen on initial render', () => {
      const { queryByTestId } = render(<OnboardingScreen />);
      expect(queryByTestId('onboarding-device-tier-screen')).toBeNull();
    });

    it('does NOT show download screen on initial render', () => {
      const { queryByTestId } = render(<OnboardingScreen />);
      expect(queryByTestId('onboarding-download-screen')).toBeNull();
    });
  });

  describe('First-use acknowledgement', () => {
    async function acknowledge(getByTestId: (id: string) => unknown) {
      await act(async () => {
        fireEvent.press(getByTestId('hero-start-chatting-btn') as never);
        await Promise.resolve();
      });
    }

    it('records the acknowledgement and goes straight to local setup, with no second sheet or name step', async () => {
      const { getByTestId, queryByTestId } = render(<OnboardingScreen />);
      await acknowledge(getByTestId);
      await reachDeviceTier(getByTestId);
      expect(queryByTestId('disclosure-sheet')).toBeNull();
      expect(mockRecordDisclosureAcceptance).toHaveBeenCalledTimes(1);
    });

    it('records every China-headquartered provider as off and no Cloud acceptance', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByTestId } = render(<OnboardingScreen />);
      await acknowledge(getByTestId);
      expect(mockRecordDisclosureAcceptance).toHaveBeenCalledWith(
        expect.objectContaining({ chineseHqProvidersAccepted: [], managedCloudAccepted: false }),
      );
      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockStorageSet).not.toHaveBeenCalledWith(
        CLOUD_PROVIDER_CONSENT_KEY,
        expect.anything(),
      );
      alertSpy.mockRestore();
    });

    it('does not record the acknowledgement again once it is on file', async () => {
      mockIsDisclosureSatisfied.mockReturnValue(true);
      const { getByTestId } = render(<OnboardingScreen />);
      await acknowledge(getByTestId);
      await reachDeviceTier(getByTestId);
      expect(mockRecordDisclosureAcceptance).not.toHaveBeenCalled();
    });
  });

  describe('Device-tier screen', () => {
    async function renderAtDeviceTier() {
      mockIsDisclosureSatisfied.mockReturnValue(true);
      const utils = render(<OnboardingScreen />);
      await act(async () => {
        fireEvent.press(utils.getByTestId('hero-start-chatting-btn'));
        await Promise.resolve();
      });
      await reachDeviceTier(utils.getByTestId);
      expect(utils.getByTestId('onboarding-device-tier-screen')).toBeTruthy();
      return utils;
    }

    it('shows device-tier screen testID', async () => {
      const { getByTestId } = await renderAtDeviceTier();
      expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy();
    });

    it('shows device-tier headline testID', async () => {
      const { getByTestId } = await renderAtDeviceTier();
      expect(getByTestId('device-tier-headline')).toBeTruthy();
    });

    it('shows download button', async () => {
      const { getByTestId } = await renderAtDeviceTier();
      expect(getByTestId('device-tier-download-btn')).toBeTruthy();
    });

    it('offers model browsing and a skip path when the recommended download cannot run', async () => {
      const defaultModel = getDefaultModel();
      const unsupportedModel = {
        ...defaultModel,
        executorchPreset: {
          modelName: 'test-preset',
          modelSource: 'https://models.example.invalid/model.pte',
          tokenizerSource: 'https://models.example.invalid/tokenizer.json',
          tokenizerConfigSource: 'https://models.example.invalid/tokenizer_config.json',
        },
      };
      jest
        .mocked(getDefaultModel)
        .mockReturnValueOnce(unsupportedModel)
        .mockReturnValueOnce(unsupportedModel);
      mockDetectCapabilities.mockResolvedValueOnce({
        totalRAMMB: 3000,
        tier1Available: false,
        tier1Runtime: null,
        tier2Available: false,
      });

      const { getAllByRole, getByRole, getByTestId, getByText, queryByTestId } =
        await renderAtDeviceTier();
      expect(getByText(`${defaultModel.displayName} is unavailable on this device.`)).toBeTruthy();
      expect(queryByTestId('device-tier-download-btn')).toBeNull();
      expect(queryByTestId('device-tier-cellular-toggle')).toBeNull();
      expect(getByRole('button', { name: 'Browse local models' })).toBeTruthy();
      const cloud = getByTestId('device-tier-cloud-btn');
      expect(StyleSheet.flatten(cloud.props.style).borderRadius).toBe(9999);
      expect(
        getAllByRole('button').findIndex(
          (button) => button.props.testID === 'device-tier-cloud-btn',
        ),
      ).toBe(0);
      fireEvent.press(getByRole('button', { name: 'Continue without a local model' }));
      expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)' });
    });

    it('shows model size without claiming a fixed download time', async () => {
      const { getByText, queryByText } = await renderAtDeviceTier();
      expect(getByText('1 GB download · Wi-Fi recommended')).toBeTruthy();
      expect(getByText('Download time depends on your connection.')).toBeTruthy();
      expect(queryByText(/Estimated download/)).toBeNull();
    });

    it('shows pick-a-different-model button', async () => {
      const { getByTestId } = await renderAtDeviceTier();
      expect(getByTestId('device-tier-pick-model-btn')).toBeTruthy();
    });

    it('carries an explicit Cloud intent into sign-in without persisting a mode', async () => {
      const { getByTestId } = await renderAtDeviceTier();

      fireEvent.press(getByTestId('device-tier-cloud-btn'));

      expect(mockStorageSet).toHaveBeenCalledWith('onboarding-done', 'true');
      expect(mockStorageSet).not.toHaveBeenCalledWith('onboarding-mode', expect.anything());
      expect(mockStorageDelete).toHaveBeenCalledWith('onboarding-mode');
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/(auth)/login',
        params: { [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT },
      });
    });

    it('uses the selected picker model for the download card', async () => {
      const { getByTestId, getByText } = await renderAtDeviceTier();

      await act(async () => {
        fireEvent.press(getByTestId('device-tier-pick-model-btn'));
        mockModelPickerProps?.onSelect?.(LITE_LOCAL_MODEL_ID);
        await Promise.resolve();
      });

      expect(getByText('AGI Lite')).toBeTruthy();
      expect(getByText('Download AGI Lite')).toBeTruthy();
    });
  });

  describe('testID coverage (Detox acceptance gates)', () => {
    const heroIds = [
      'onboarding-root',
      'onboarding-hero-screen',
      'hero-brand-mark',
      'hero-tagline',
      'hero-start-chatting-btn',
      'hero-footer',
    ];

    it.each(heroIds)('testID "%s" exists on hero screen', (id) => {
      const { getByTestId } = render(<OnboardingScreen />);
      expect(getByTestId(id)).toBeTruthy();
    });
  });
});

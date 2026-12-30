/* eslint-disable @typescript-eslint/no-require-imports */

import { Alert, BackHandler, StyleSheet } from 'react-native';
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
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  const icon = () => <View />;
  return { ChevronDown: icon, ChevronLeft: icon, ChevronUp: icon, X: icon };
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

const DOWNLOAD_DEVICE = {
  totalRAMMB: 6144,
  tier1Available: false,
  tier1Runtime: null,
  tier2Available: true,
};
const mockDetectCapabilities = jest.fn();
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
    supportedRuntimes: ['llama-rn'],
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

import { sitsInColumn } from '../test-utils/sheetColumn';
import OnboardingScreen from '../app/(public)/onboarding';
import { getDefaultModel } from '@agiworkforce/local-llm';
import { PRIVACY_POLICY_PATH, TERMS_OF_USE_PATH } from '../src/ui/entry';
import { useModelStore } from '../src/features/model-picker/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { SHORT_DISCLOSURE_SUMMARY } from '@agiworkforce/compliance';
import { webContentPageUrl } from '../src/platform/webContentPage';
import { CLOUD_PROVIDER_CONSENT_KEY } from '../services/providerConsent';
import {
  CLOUD_CHAT_POST_AUTH_INTENT,
  POST_AUTH_INTENT_PARAM,
  consumePostAuthDestination,
  stagePostAuthDestination,
} from '../src/features/auth/services/postAuthIntent';

const mockSetModel = jest.fn();

async function press(target: unknown) {
  await act(async () => {
    fireEvent.press(target as never);
    await Promise.resolve();
  });
}

describe('Onboarding', () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockStoredValues.clear();
    mockModelPickerProps = null;
    mockIsDisclosureSatisfied.mockReturnValue(false);
    mockGetInstalledModel.mockResolvedValue(null);
    mockDetectCapabilities.mockResolvedValue(DOWNLOAD_DEVICE);
    useModelStore.setState({ setModel: mockSetModel });
  });

  async function renderWelcome() {
    const utils = render(<OnboardingScreen />);
    await act(async () => Promise.resolve());
    return utils;
  }

  describe('The welcome page', () => {
    it('is one page: a heading, the two ways to go on, and the notice', async () => {
      const { getByRole, getByTestId, queryByTestId } = await renderWelcome();
      expect(getByTestId('onboarding-hero-screen')).toBeTruthy();
      expect(getByRole('header', { name: 'Stop switching AI apps' })).toBe(
        getByTestId('hero-tagline'),
      );
      expect(getByRole('button', { name: 'Continue with AGI Cloud' })).toBeTruthy();
      expect(getByRole('button', { name: 'Chat on this device' })).toBeTruthy();
      expect(getByTestId('first-run-disclosure')).toBeTruthy();
      expect(queryByTestId('onboarding-device-tier-screen')).toBeNull();
      expect(queryByTestId('onboarding-download-screen')).toBeNull();
      expect(queryByTestId('onboarding-back-btn')).toBeNull();
    });

    it('shows the logo symbol alone, named for screen readers, with no wordmark', async () => {
      const { getByTestId, getByLabelText, queryByText } = await renderWelcome();
      expect(getByTestId('entry-brand-mark', { includeHiddenElements: true })).toBeTruthy();
      expect(getByLabelText(PRODUCT_BRAND)).toBeTruthy();
      expect(queryByText('AGI')).toBeNull();
    });

    it('says under each way where the chats go', async () => {
      const { getByTestId } = await renderWelcome();
      expect(getByTestId('hero-cloud-note')).toHaveTextContent(/AGI Cloud and the AI provider/);
      expect(getByTestId('hero-local-note')).toHaveTextContent(/No account needed/);
      expect(getByTestId('hero-local-note')).not.toHaveTextContent(/phone/i);
    });

    it('states once that this is an AI that can make mistakes', async () => {
      const { getByTestId, getAllByText } = await renderWelcome();
      expect(getByTestId('hero-notice-ai')).toHaveTextContent(SHORT_DISCLOSURE_SUMMARY);
      expect(getAllByText(/make mistakes/)).toHaveLength(1);
    });

    it('shows the agreement once, in view, with both links', async () => {
      const { getByTestId, getAllByText, getByRole } = await renderWelcome();
      expect(getByTestId('hero-legal-line')).toHaveTextContent(
        'By continuing, you agree to the Terms of Use and acknowledge the Privacy Policy.',
      );
      expect(getAllByText('Terms of Use')).toHaveLength(1);
      expect(getByRole('link', { name: 'Read the terms of use' })).toBeTruthy();
      expect(getByRole('link', { name: 'Read the privacy policy' })).toBeTruthy();
    });

    it('opens the Terms and the Privacy Policy without starting onboarding', async () => {
      const { getByTestId, queryByTestId } = await renderWelcome();
      fireEvent.press(getByTestId('hero-terms-link'));
      expect(mockOpenInAppBrowser).toHaveBeenLastCalledWith(webContentPageUrl(TERMS_OF_USE_PATH));
      fireEvent.press(getByTestId('hero-privacy-link'));
      expect(mockOpenInAppBrowser).toHaveBeenLastCalledWith(webContentPageUrl(PRIVACY_POLICY_PATH));
      expect(mockOpenInAppBrowser).toHaveBeenCalledTimes(2);
      expect(mockRecordDisclosureAcceptance).not.toHaveBeenCalled();
      expect(queryByTestId('onboarding-device-tier-screen')).toBeNull();
    });

    it('holds the page to one centred card that never exceeds an iPhone window', async () => {
      const { getByTestId } = await renderWelcome();
      expect(sitsInColumn(getByTestId('hero-tagline'), 'form')).toBe(true);
    });

    it('keeps the end of the page clear of the home bar', async () => {
      const { UNSAFE_getAllByType } = await renderWelcome();
      const { ScrollView } = require('react-native');
      const content = StyleSheet.flatten(
        UNSAFE_getAllByType(ScrollView)[0].props.contentContainerStyle,
      );
      expect(content.paddingBottom).toBeGreaterThan(34);
    });
  });

  describe('Going on is the agreement', () => {
    it.each([
      ['on this device', 'hero-start-chatting-btn'],
      ['with AGI Cloud', 'hero-cloud-btn'],
    ])('records it before anything else when going on %s', async (_way, button) => {
      mockGetInstalledModel.mockResolvedValue({ id: DEFAULT_LOCAL_MODEL_ID });
      let finish: () => void = () => undefined;
      mockRecordDisclosureAcceptance.mockImplementationOnce(
        () => new Promise<void>((resolve) => (finish = resolve)),
      );
      const { getByTestId } = await renderWelcome();
      await press(getByTestId(button));
      expect(mockRecordDisclosureAcceptance).toHaveBeenCalledTimes(1);
      expect(mockStorageSet).not.toHaveBeenCalledWith('onboarding-done', expect.anything());
      expect(mockReplace).not.toHaveBeenCalled();

      await act(async () => finish());
      await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
      expect(mockRecordDisclosureAcceptance).toHaveBeenCalledWith(
        expect.objectContaining({ chineseHqProvidersAccepted: [], managedCloudAccepted: false }),
      );
    });

    it('asks nothing about Cloud providers yet', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const { getByTestId } = await renderWelcome();
      await press(getByTestId('hero-cloud-btn'));
      expect(alertSpy).not.toHaveBeenCalled();
      expect(mockStorageSet).not.toHaveBeenCalledWith(
        CLOUD_PROVIDER_CONSENT_KEY,
        expect.anything(),
      );
      alertSpy.mockRestore();
    });

    it('does not record it again once it is on file', async () => {
      mockIsDisclosureSatisfied.mockReturnValue(true);
      const { getByTestId } = await renderWelcome();
      await press(getByTestId('hero-start-chatting-btn'));
      expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy();
      expect(mockRecordDisclosureAcceptance).not.toHaveBeenCalled();
    });

    it('ignores a second press while the first is still being recorded', async () => {
      let finish: () => void = () => undefined;
      mockRecordDisclosureAcceptance.mockImplementationOnce(
        () => new Promise<void>((resolve) => (finish = resolve)),
      );
      const { getByTestId } = await renderWelcome();
      await press(getByTestId('hero-cloud-btn'));
      await press(getByTestId('hero-cloud-btn'));
      await act(async () => finish());
      expect(mockRecordDisclosureAcceptance).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledTimes(1);
    });
  });

  describe('Continue with AGI Cloud', () => {
    it('goes straight to sign-in with the Cloud intent and without persisting a mode', async () => {
      const { getByTestId } = await renderWelcome();
      await press(getByTestId('hero-cloud-btn'));
      expect(mockStorageSet).toHaveBeenCalledWith('onboarding-done', 'true');
      expect(mockStorageSet).not.toHaveBeenCalledWith('onboarding-mode', expect.anything());
      expect(mockStorageDelete).toHaveBeenCalledWith('onboarding-mode');
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/(auth)/login',
        params: { [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT },
      });
    });
  });

  describe('Chat on this device', () => {
    it.each([
      ['a model on the device', { id: 'ready' }, null],
      ['the download put off', null, 'device-tier-skip-btn'],
    ])('leaves Cloud Mode that a sign-in link had opened, with %s', async (_case, ready, then) => {
      useChatAppModeStore.setState({ appMode: 'cloud' });
      stagePostAuthDestination('cloud-tasks');
      mockGetInstalledModel.mockResolvedValue(ready ? { id: DEFAULT_LOCAL_MODEL_ID } : null);
      const { getByTestId } = await renderWelcome();
      await press(getByTestId('hero-start-chatting-btn'));
      if (then) await press(getByTestId(then));

      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)' }));
      expect(useChatAppModeStore.getState().appMode).toBe('local');
      expect(consumePostAuthDestination()).toBeNull();
    });

    it('opens the chat at once when a model is already on the device', async () => {
      mockGetInstalledModel.mockResolvedValue({ id: DEFAULT_LOCAL_MODEL_ID });
      const { getByTestId, queryByTestId } = await renderWelcome();
      await press(getByTestId('hero-start-chatting-btn'));
      expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)' });
      expect(mockSetModel).toHaveBeenCalledWith(DEFAULT_LOCAL_MODEL_ID);
      expect(queryByTestId('onboarding-device-tier-screen')).toBeNull();
    });

    it('says before the press, and opens the app, when the device can run no model', async () => {
      const model = { ...getDefaultModel(), executorchPreset: { modelName: 'test-preset' } };
      jest.mocked(getDefaultModel).mockReturnValue(model as never);
      mockDetectCapabilities.mockResolvedValue({ ...DOWNLOAD_DEVICE, tier2Available: false });
      try {
        const { getByTestId } = await renderWelcome();
        await waitFor(() =>
          expect(getByTestId('hero-start-chatting-btn')).toHaveTextContent(
            'Continue without an account',
          ),
        );
        expect(getByTestId('hero-local-note')).toHaveTextContent(
          /This device can['’]t run an AI model, but you can look around\./,
        );
        await press(getByTestId('hero-start-chatting-btn'));
        expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)' });
      } finally {
        jest.mocked(getDefaultModel).mockImplementation(() => mockMakeLocalModelFixtures()[0]);
      }
    });

    it('goes on to the download page when the device never says what it can run', async () => {
      mockDetectCapabilities.mockReturnValue(new Promise(() => {}));
      const { getByTestId, queryByTestId } = await renderWelcome();
      jest.useFakeTimers();
      try {
        await press(getByTestId('hero-start-chatting-btn'));
        expect(getByTestId('hero-start-chatting-btn')).toBeBusy();
        expect(queryByTestId('onboarding-device-tier-screen')).toBeNull();
        await act(async () => {
          await jest.advanceTimersByTimeAsync(3000);
        });
        expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    });

    it('goes on to the download page when the device check fails', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockDetectCapabilities.mockRejectedValue(new Error('no native module'));
      const { getByTestId } = await renderWelcome();
      await press(getByTestId('hero-start-chatting-btn'));
      expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy();
      warn.mockRestore();
    });
  });

  describe('The model page', () => {
    async function renderAtModel() {
      mockIsDisclosureSatisfied.mockReturnValue(true);
      const utils = await renderWelcome();
      await press(utils.getByTestId('hero-start-chatting-btn'));
      expect(utils.getByTestId('onboarding-device-tier-screen')).toBeTruthy();
      return utils;
    }

    it('names one model and its size, without a promised download time', async () => {
      const { getByTestId, getByText, queryByText } = await renderAtModel();
      expect(getByTestId('device-tier-headline')).toHaveTextContent('Download a model');
      expect(getByText(mockDefaultLocalModel.displayName)).toBeTruthy();
      expect(getByText('1 GB, Wi-Fi recommended')).toBeTruthy();
      expect(queryByText(/minute|estimated/i)).toBeNull();
      expect(getByTestId('device-tier-download-btn')).toHaveTextContent(
        `Download ${mockDefaultLocalModel.displayName}`,
      );
    });

    it('keeps cellular downloads off until they are turned on', async () => {
      const { getByRole } = await renderAtModel();
      const toggle = () => getByRole('switch', { name: 'Download over cellular too' });
      expect(toggle()).not.toBeChecked();
      await press(toggle());
      expect(toggle()).toBeChecked();
    });

    it('uses the model chosen in the picker', async () => {
      const { getByTestId, getByText } = await renderAtModel();
      await act(async () => {
        fireEvent.press(getByTestId('device-tier-pick-model-btn'));
        mockModelPickerProps?.onSelect?.(LITE_LOCAL_MODEL_ID);
        await Promise.resolve();
      });
      expect(getByText(mockLiteLocalModel.displayName)).toBeTruthy();
      expect(getByText(`Download ${mockLiteLocalModel.displayName}`)).toBeTruthy();
    });

    it('offers to start at once when the chosen model is already on the device', async () => {
      mockGetInstalledModel.mockImplementation(async (id: string) =>
        id === LITE_LOCAL_MODEL_ID ? { id } : null,
      );
      const { getByTestId, queryByTestId } = await renderAtModel();
      await act(async () => {
        mockModelPickerProps?.onSelect?.(LITE_LOCAL_MODEL_ID);
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(getByTestId('device-tier-download-btn')).toHaveTextContent('Start chatting'),
      );
      expect(getByTestId('device-tier-headline')).toHaveTextContent('Your model is ready');
      expect(queryByTestId('device-tier-cellular-toggle')).toBeNull();
      await press(getByTestId('device-tier-download-btn'));
      expect(mockSetModel).toHaveBeenCalledWith(LITE_LOCAL_MODEL_ID);
      expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)' });
    });

    it('can be skipped', async () => {
      const { getByTestId } = await renderAtModel();
      await press(getByTestId('device-tier-skip-btn'));
      expect(mockStorageSet).toHaveBeenCalledWith('onboarding-done', 'true');
      expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)' });
    });

    it('goes back to the two ways with the page button and the system Back', async () => {
      let systemBack: (() => boolean | null | undefined) | undefined;
      const listen = jest
        .spyOn(BackHandler, 'addEventListener')
        .mockImplementation((_event, handler) => {
          systemBack = handler as typeof systemBack;
          return { remove: jest.fn() } as never;
        });
      try {
        const { getByTestId } = await renderAtModel();
        await press(getByTestId('onboarding-back-btn'));
        expect(getByTestId('onboarding-hero-screen')).toBeTruthy();
        await press(getByTestId('hero-start-chatting-btn'));
        expect(getByTestId('onboarding-device-tier-screen')).toBeTruthy();
        await act(async () => {
          expect(systemBack?.()).toBe(true);
        });
        expect(getByTestId('onboarding-hero-screen')).toBeTruthy();
      } finally {
        listen.mockRestore();
      }
    });
  });
});

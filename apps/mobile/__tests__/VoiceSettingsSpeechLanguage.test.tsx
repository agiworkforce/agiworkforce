/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
}));

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store?.persist?.rehydrate) store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('@react-native-community/slider', () => ({
  __esModule: true,
  default: ({ accessibilityLabel }: { accessibilityLabel?: string }) => {
    const { View } = require('react-native') as typeof import('react-native');
    return <View accessibilityLabel={accessibilityLabel} accessibilityRole="adjustable" />;
  },
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy(
    {},
    {
      get: (_target, name) => (name === '__esModule' ? true : icon),
    },
  );
});

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/src/features/voice/services/tts', () => ({
  ...jest.requireActual('@/src/features/voice/services/tts'),
  getVoicesForLanguage: jest.fn().mockResolvedValue([]),
}));

import VoiceSettingsScreen from '@/src/features/settings/voice';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { MENU_CARD_MAX_WIDTH } from '@/src/shared/layout/sheetPresentation';
import { useSettingsStore } from '../stores/settingsStore';
import { useLocalSettingsStore } from '../stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '../stores/settings/cloudSettingsStore';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { SPEECH_LANGUAGE_AUTO } from '@/src/features/voice/speechLanguage';

describe('Voice settings, speech language', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatAppModeStore.setState({ appMode: 'local' });
    useSettingsStore.setState({
      voiceEnabled: true,
      selectedPresetId: 'preset-crisp',
      selectedVoiceId: 'com.apple.voice.en',
      speechRate: 1,
      speechPitch: 1,
    });
    useLocalSettingsStore.setState({ speechLanguage: 'en', startWithVoice: false });
    useCloudSettingsStore.setState({ speechLanguage: 'en' });
  });

  it('shows Automatic for an account that never picked a language', async () => {
    useLocalSettingsStore.setState({ speechLanguage: SPEECH_LANGUAGE_AUTO });
    const { getByLabelText } = render(<VoiceSettingsScreen />);

    await waitFor(() => expect(getByLabelText('Speech language. Automatic')).toBeTruthy());
  });

  it('offers Automatic and the web dictation languages, and goes back to Automatic', async () => {
    const { getByLabelText, getByText } = render(<VoiceSettingsScreen />);

    fireEvent.press(await waitFor(() => getByLabelText('Speech language. English')));
    expect(getByText('Français')).toBeTruthy();
    expect(getByLabelText('Hindi speech language')).toBeTruthy();
    fireEvent.press(getByLabelText('Automatic speech language'));

    expect(useLocalSettingsStore.getState().speechLanguage).toBe(SPEECH_LANGUAGE_AUTO);
  });

  it('opens the language list as a bottom sheet in a compact window', async () => {
    const { getByLabelText, getByTestId } = render(<VoiceSettingsScreen />);

    fireEvent.press(await waitFor(() => getByLabelText('Speech language. English')));
    expect(StyleSheet.flatten(getByTestId('speech-language-panel').props.style)).toMatchObject(
      contentColumn('reading'),
    );
    expect(StyleSheet.flatten(getByTestId('speech-language-surface').props.style)).toMatchObject({
      borderTopLeftRadius: 20,
      maxHeight: '75%',
    });
  });

  it('opens the language list as a menu-width card on a full-screen iPad', async () => {
    const startingWindow = Dimensions.get('window');
    const startingScreen = Dimensions.get('screen');
    const ipad = { ...startingWindow, width: 1376, height: 1032 };
    act(() => Dimensions.set({ window: ipad, screen: ipad }));
    try {
      const { getByLabelText, getByTestId } = render(<VoiceSettingsScreen />);

      fireEvent.press(await waitFor(() => getByLabelText('Speech language. English')));
      expect(StyleSheet.flatten(getByTestId('speech-language-panel').props.style)).toMatchObject({
        width: MENU_CARD_MAX_WIDTH,
      });
      expect(StyleSheet.flatten(getByTestId('speech-language-surface').props.style)).toMatchObject({
        borderRadius: 20,
      });
    } finally {
      act(() => Dimensions.set({ window: startingWindow, screen: startingScreen }));
    }
  });

  it('shows the current speech language on a reachable row', async () => {
    const { getByLabelText } = render(<VoiceSettingsScreen />);

    await waitFor(() => expect(getByLabelText('Speech language. English')).toBeTruthy());
  });

  it('writes the picked language to the local store and clears the language-specific voice', async () => {
    const { getByLabelText } = render(<VoiceSettingsScreen />);

    fireEvent.press(await waitFor(() => getByLabelText('Speech language. English')));
    fireEvent.press(await waitFor(() => getByLabelText('French speech language')));

    expect(useLocalSettingsStore.getState().speechLanguage).toBe('fr');
    expect(useSettingsStore.getState().selectedVoiceId).toBeNull();
    expect(useSettingsStore.getState().selectedPresetId).toBeNull();
    expect(useCloudSettingsStore.getState().speechLanguage).toBe('en');
  });

  it('writes to the cloud store instead when the app is in cloud mode', async () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText } = render(<VoiceSettingsScreen />);

    fireEvent.press(await waitFor(() => getByLabelText('Speech language. English')));
    fireEvent.press(await waitFor(() => getByLabelText('French speech language')));

    expect(useCloudSettingsStore.getState().speechLanguage).toBe('fr');
    expect(useLocalSettingsStore.getState().speechLanguage).toBe('en');
  });

  it('lists Automatic first and the languages alphabetically by English name', async () => {
    const { getByLabelText, getAllByLabelText } = render(<VoiceSettingsScreen />);

    fireEvent.press(await waitFor(() => getByLabelText('Speech language. English')));

    const names = getAllByLabelText(/ speech language$/).map((node) =>
      String(node.props.accessibilityLabel).replace(/ speech language$/, ''),
    );
    expect(names[0]).toBe('Automatic');
    const languages = names.slice(1);
    expect(languages).toEqual([...languages].sort((a, b) => a.localeCompare(b, 'en')));
    expect(languages.length).toBeGreaterThan(1);
  });

  it('keeps Start with Voice off until it is switched on, on this device', async () => {
    const { getByLabelText } = render(<VoiceSettingsScreen />);

    const toggle = await waitFor(() => getByLabelText('Start with Voice'));
    expect(toggle.props.value).toBe(false);
    fireEvent(toggle, 'valueChange', true);

    expect(useLocalSettingsStore.getState().startWithVoice).toBe(true);
  });
});

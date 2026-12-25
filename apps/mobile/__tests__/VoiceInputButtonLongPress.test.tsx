import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('expo-speech-recognition', () => {
  const listenersByEvent: Record<string, Array<(...args: unknown[]) => void>> = {};
  const getListeners = (name: string) => (listenersByEvent[name] ||= []);
  return {
    __esModule: true,
    ExpoSpeechRecognitionModule: {
      start: jest.fn(),
      stop: jest.fn(() => {
        for (const fn of getListeners('end')) fn(null);
      }),
      abort: jest.fn(() => {
        for (const fn of getListeners('end')) fn(null);
      }),
      requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
      getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
      supportsOnDeviceRecognition: jest.fn().mockReturnValue(true),
      isRecognitionAvailable: jest.fn().mockReturnValue(true),
      addListener: jest.fn((name: string, fn: (...args: unknown[]) => void) => {
        getListeners(name).push(fn);
        return {
          remove: () => {
            listenersByEvent[name] = getListeners(name).filter((cb) => cb !== fn);
          },
        };
      }),
    },
  };
});

jest.mock('expo-localization', () => ({
  __esModule: true,
  getLocales: jest.fn().mockReturnValue([{ languageTag: 'en-US' }]),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return { Mic: icon, Loader: icon };
});

import { VoiceInputButton } from '@/src/features/voice/components/VoiceInputButton';
import * as VoiceInput from '@/src/features/voice/services/voiceInput';
import * as VoiceService from '@/src/features/voice/services/voice';
import { VOICE_UNAVAILABLE_MESSAGE } from '@/src/features/voice/services/voiceFailure';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { useSettingsStore } from '@/stores/settingsStore';

describe('VoiceInputButton held down', () => {
  const recognizerError = () =>
    new VoiceInput.VoiceCaptureError('recognition-error', 'Failed to initialize recognizer');

  beforeEach(async () => {
    await VoiceInput.cancelCapture();
    jest.restoreAllMocks();
    jest.clearAllMocks();
    useSettingsStore.setState({ dictationOnboardingSeen: true, voiceEnabled: true });
  });

  it('keeps recording however long it is held and transcribes on release', async () => {
    const onRecordingStart = jest.fn();
    const onRecordingStop = jest.fn();
    const { getByTestId } = render(
      <VoiceInputButton
        onTranscription={jest.fn()}
        onRecordingStart={onRecordingStart}
        onRecordingStop={onRecordingStop}
      />,
    );
    const button = getByTestId('voice-input-button');
    expect(button).toHaveStyle({ width: 44, height: 44 });
    expect(button.props.accessibilityLabel).toBe('Tap to record, hold for push-to-talk');
    expect(button.props.accessibilityHint).not.toMatch(/voice conversation/);

    await act(async () => {
      fireEvent(button, 'pressIn');
    });
    await waitFor(() => expect(onRecordingStart).toHaveBeenCalledTimes(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });

    expect(VoiceInput.isCapturing()).toBe(true);
    expect(button.props.accessibilityLabel).toBe('Release to transcribe');
    expect(onRecordingStop).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent(button, 'pressOut');
    });
    expect(ExpoSpeechRecognitionModule.stop).toHaveBeenCalledTimes(1);
    expect(onRecordingStop).toHaveBeenCalledTimes(1);
  });

  it('gives one notice when speech could not start, and none on release', async () => {
    jest.spyOn(VoiceService, 'startRecording').mockRejectedValue(recognizerError());
    const notices: string[] = [];
    const { getByTestId } = render(
      <VoiceInputButton
        onTranscription={jest.fn()}
        onError={(message) => notices.push(message)}
        onFailure={() => notices.push('missed')}
      />,
    );
    const button = getByTestId('voice-input-button');

    await act(async () => {
      fireEvent(button, 'pressIn');
    });
    await waitFor(() => expect(notices).toEqual([VOICE_UNAVAILABLE_MESSAGE]));
    await act(async () => {
      fireEvent(button, 'pressOut');
    });

    expect(notices).toEqual([VOICE_UNAVAILABLE_MESSAGE]);
  });
});

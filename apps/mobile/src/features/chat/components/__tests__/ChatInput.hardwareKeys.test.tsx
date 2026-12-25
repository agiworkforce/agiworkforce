/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { Alert, DeviceEventEmitter, NativeModules, TextInput } from 'react-native';
import { render, act, fireEvent } from '@testing-library/react-native';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium', Heavy: 'Heavy' },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        return (props: Record<string, unknown>) => (
          <View testID={`icon-${String(name)}`} {...props} />
        );
      },
    },
  );
});

jest.mock('@/lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('@/src/features/chat/draftStore', () => ({
  addToDraft: jest.fn(() => true),
  getDraft: jest.fn(() => ''),
  getDraftAttachments: jest.fn(() => []),
  setDraft: jest.fn(),
  clearDraft: jest.fn(),
}));

jest.mock('@/src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: Object.assign(
    (selector: (s: Record<string, unknown>) => unknown) => selector({ appMode: 'cloud' }),
    {
      getState: () => ({ appMode: 'cloud' }),
      subscribe: jest.fn(() => jest.fn()),
    },
  ),
}));

jest.mock('@/src/features/chat/components/AttachmentPreview', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { AttachmentPreview: () => <View testID="attachment-preview" /> };
});

jest.mock('@/src/features/model-picker/store', () => ({
  useModelStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ selectedModel: 'fixture-cloud-model', thinkingEnabledPerModel: {} }),
}));

jest.mock('@/src/features/model-picker/service', () => ({
  getShortDisplayName: (id: string) => id,
  isFreeQuotaTurnModelId: () => false,
}));

jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ isClerkSignedIn: true }),
}));

jest.mock('@/stores/chatStore', () => ({
  useChatStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      features: {
        webSearch: true,
        imageGen: true,
        health: false,
        codeExecution: false,
        research: false,
      },
    }),
}));

jest.mock('@/src/features/billing/store', () => ({
  useTierStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      tier: 'free',
      grantedCapabilities: [],
      codeExecutionAvailable: false,
      genericWebSearchAvailable: false,
    }),
}));

jest.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ hapticsEnabled: false, themeMode: 'dark' }),
}));

jest.mock('@/src/features/voice/services/voice', () => ({
  isRecording: jest.fn().mockReturnValue(false),
  cancelRecording: jest.fn().mockResolvedValue(undefined),
  stopRecording: jest.fn().mockResolvedValue('mock-uri'),
  transcribe: jest.fn().mockResolvedValue({ text: '' }),
}));

jest.mock('@/src/features/voice/components/VoiceInputButton', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { VoiceInputButton: () => <View testID="voice-input-button" /> };
});

jest.mock('@/services/docParser', () => ({
  isParseableDocument: () => true,
  PICKABLE_DOCUMENT_MIME_TYPES: [],
}));

import { ChatInput } from '@/src/features/chat/components/ChatInput';
import { KEY_COMMAND_EVENT } from '@/src/features/keyboard-commands';

const native = { update: jest.fn(), addListener: jest.fn(), removeListeners: jest.fn() };
const isFocused = TextInput.prototype.isFocused as jest.Mock;
let alertSpy: jest.SpyInstance;

beforeAll(() => {
  NativeModules.AGIKeyCommands = native;
});

afterAll(() => {
  delete NativeModules.AGIKeyCommands;
});

beforeEach(() => {
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  isFocused.mockReturnValue(true);
});

afterEach(() => {
  alertSpy.mockRestore();
  isFocused.mockReset();
});

const press = (command: string, text?: string) =>
  act(() => {
    DeviceEventEmitter.emit(KEY_COMMAND_EVENT, { command, text });
  });

describe('ChatInput with a hardware keyboard (CHAT-IPAD-01)', () => {
  it('sends the draft on Return, as the send button does', () => {
    const onSend = jest.fn().mockReturnValue(true);
    const view = render(<ChatInput onSend={onSend} />);
    expect(native.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ composer: 'chat.composer.input' }),
    );

    fireEvent.changeText(view.getByTestId('chat.composer.input'), 'hello there');
    press('send');
    expect(onSend).toHaveBeenCalledWith('hello there', undefined);
    view.unmount();
  });

  it('waits for the last keystroke when Return reaches JavaScript before it', () => {
    const onSend = jest.fn().mockReturnValue(true);
    const view = render(<ChatInput onSend={onSend} />);
    const input = view.getByTestId('chat.composer.input');

    fireEvent.changeText(input, 'Say y');
    press('send', 'Say yes');
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.changeText(input, 'Say yes');
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith('Say yes', undefined);
    view.unmount();
  });

  it('drops a waiting Return when the text moves on past what it was sent for', () => {
    const onSend = jest.fn().mockReturnValue(true);
    const view = render(<ChatInput onSend={onSend} />);
    const input = view.getByTestId('chat.composer.input');

    press('send', 'Say yes');
    fireEvent.changeText(input, 'Something else');
    fireEvent.changeText(input, 'Say yes');
    expect(onSend).not.toHaveBeenCalled();
    view.unmount();
  });

  it('sends at once when the composer text the key carried is already shown', () => {
    const onSend = jest.fn().mockReturnValue(true);
    const view = render(<ChatInput onSend={onSend} />);
    fireEvent.changeText(view.getByTestId('chat.composer.input'), 'hello there');
    press('send', 'hello there');
    expect(onSend).toHaveBeenCalledWith('hello there', undefined);
    view.unmount();
  });

  it('does nothing on Return in an empty composer, and never opens voice', () => {
    const onSend = jest.fn().mockReturnValue(true);
    const onOpenVoiceMode = jest.fn();
    const view = render(<ChatInput onSend={onSend} onOpenVoiceMode={onOpenVoiceMode} />);
    press('send');
    expect(onSend).not.toHaveBeenCalled();
    expect(onOpenVoiceMode).not.toHaveBeenCalled();
    view.unmount();
  });

  it('leaves Return to another composer when this one does not hold the focus', () => {
    isFocused.mockReturnValue(false);
    const onSend = jest.fn().mockReturnValue(true);
    const view = render(<ChatInput onSend={onSend} />);
    fireEvent.changeText(view.getByTestId('chat.composer.input'), 'not focused');
    press('send');
    expect(onSend).not.toHaveBeenCalled();
    view.unmount();
  });

  it('queues the draft on Return while a reply streams, and stops the reply only on Escape', () => {
    const onSend = jest.fn().mockReturnValue(true);
    const onStop = jest.fn();
    const view = render(<ChatInput onSend={onSend} onStop={onStop} isStreaming />);
    expect(native.update).toHaveBeenLastCalledWith(expect.objectContaining({ escape: 'stop' }));

    fireEvent.changeText(view.getByTestId('chat.composer.input'), 'and the pricing?');
    press('send');
    expect(onSend).not.toHaveBeenCalled();
    expect(onStop).not.toHaveBeenCalled();
    expect(view.getAllByTestId('chat.composer.queued-followup')).toHaveLength(1);

    press('escape');
    expect(onStop).toHaveBeenCalledTimes(1);

    view.rerender(<ChatInput onSend={onSend} onStop={onStop} isStreaming={false} />);
    expect(native.update).toHaveBeenLastCalledWith(expect.objectContaining({ escape: null }));
    view.unmount();
  });
});

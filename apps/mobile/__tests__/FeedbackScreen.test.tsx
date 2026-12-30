import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Dimensions, Linking, Platform, StyleSheet } from 'react-native';

const mockPost = jest.fn();
const mockStorage = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  ...jest.requireActual('@/lib/mmkv'),
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));
const mockFocusEffects: Array<{ blur: () => void; focus: () => void }> = [];
let mockSearchParams: Record<string, string> = {};

jest.mock('@/services/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}));

const mockLaunchImageLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchImageLibrary(...args),
}));

jest.mock('expo-image', () => ({ Image: () => null }));

const mockDiscardPickerCopy = jest.fn(async (_uri: string | undefined) => undefined);
jest.mock('@/src/features/media/pickerCache', () => ({
  discardPickerCopy: (uri: string | undefined) => mockDiscardPickerCopy(uri),
}));

jest.mock('expo-device', () => ({ modelName: 'iPhone Air', modelId: 'iPhone18,4' }));

jest.mock('expo', () => ({
  ...jest.requireActual('expo'),
  requireOptionalNativeModule: (name: string) => (name === 'ExpoDevice' ? {} : null),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { version: '0.0.1', ios: { buildNumber: '2' } },
    platform: { ios: { buildNumber: '42' } },
  },
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useLocalSearchParams: () => mockSearchParams,
  useFocusEffect: (callback: () => void | (() => void)) => {
    const { useEffect } = jest.requireActual<ImportedReact>('react');
    useEffect(() => {
      let cleanup: (() => void) | undefined;
      const blur = () => {
        cleanup?.();
        cleanup = undefined;
      };
      const focus = () => {
        blur();
        const next = callback();
        cleanup = typeof next === 'function' ? next : undefined;
      };
      const entry = { blur, focus };
      mockFocusEffects.push(entry);
      focus();
      return () => {
        blur();
        mockFocusEffects.splice(mockFocusEffects.indexOf(entry), 1);
      };
    }, [callback]);
  },
}));

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('@/src/ui/theme/tokens');
  return {
    ...tokens,
    useTheme: () => ({ statusBarStyle: 'dark', colors: tokens.lightColors }),
    useThemeColors: () => tokens.lightColors,
  };
});

import { router } from 'expo-router';
import '../src/i18n';
import { ApiHttpError } from '../services/apiErrors';
import { flushFeedbackQueue, resetFeedbackQueueForTests } from '../services/feedbackQueue';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import { clearUnsentFeedback } from '../src/features/feedback/draft';
import FeedbackScreen from '../src/features/feedback';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { SUPPORT_EMAIL } from '../src/features/support/contact';

function signInFresh() {
  mockStorage.clear();
  resetFeedbackQueueForTests();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('user_a');
}

function leaveAndReturn() {
  act(() => {
    for (const effect of mockFocusEffects) effect.blur();
  });
  act(() => {
    for (const effect of mockFocusEffects) effect.focus();
  });
}

describe('Report App Issue screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusEffects.length = 0;
    mockSearchParams = {};
    signInFresh();
    mockPost.mockResolvedValue({ success: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('titles the shared centred header Report App Issue and goes back through the router', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(true);
    render(<FeedbackScreen />);

    const header = screen.getByRole('header');
    expect(header).toHaveTextContent('Report App Issue');
    expect(StyleSheet.flatten(header.props.style)).toMatchObject({ textAlign: 'center' });

    fireEvent.press(screen.getByLabelText('Go back'));

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('titles the header Report an incorrect refusal for an appeal and returns to settings without history', () => {
    mockSearchParams = { appeal: 'safety_refusal', messageId: 'message-1' };
    (router.canGoBack as jest.Mock).mockReturnValue(false);
    render(<FeedbackScreen />);

    expect(screen.getByRole('header')).toHaveTextContent('Report an incorrect refusal');

    fireEvent.press(screen.getByLabelText('Go back'));

    expect(router.back).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith('/(app)/settings');
  });

  describe('a problem reported from a Cloud chat', () => {
    it('returns to that chat without history and refuses any other return path', () => {
      mockSearchParams = { conversationId: 'chat-7', returnTo: '/(app)/chat/chat-7' };
      (router.canGoBack as jest.Mock).mockReturnValue(false);
      const view = render(<FeedbackScreen />);
      fireEvent.press(screen.getByLabelText('Go back'));
      expect(router.navigate).toHaveBeenCalledWith('/(app)/chat/chat-7');
      view.unmount();

      mockSearchParams = { returnTo: 'https://example.com/elsewhere' };
      render(<FeedbackScreen />);
      fireEvent.press(screen.getByLabelText('Go back'));
      expect(router.navigate).toHaveBeenLastCalledWith('/(app)/settings');
    });

    it('goes back to the chat once the report is sent', async () => {
      mockSearchParams = { conversationId: 'chat-7', returnTo: '/(app)/chat/chat-7' };
      (router.canGoBack as jest.Mock).mockReturnValue(true);
      render(<FeedbackScreen />);

      fireEvent.changeText(screen.getByLabelText('Feedback message'), 'The answer cut off');
      fireEvent.press(screen.getByLabelText('Send feedback'));

      await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
      const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2] as Array<{
        onPress?: () => void;
      }>;
      buttons[0]?.onPress?.();
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(router.replace).not.toHaveBeenCalled();
    });
  });

  it('sends the build, platform, device class and app mode with the feedback', async () => {
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'The list froze');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost).toHaveBeenCalledWith(
      '/api/feedback',
      {
        report_id: expect.stringMatching(/^[A-Za-z0-9_-]{16,64}$/),
        occurred_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        subject: 'General Feedback: The list froze',
        message: 'The list froze',
        metadata: {
          source: 'mobile',
          type: 'general',
          platform: Platform.OS,
          version: '0.0.1',
          user_agent: expect.stringContaining('iPhone Air'),
          client: {
            appVersion: '0.0.1',
            ...(Platform.OS === 'ios' ? { appBuild: '42' } : {}),
            os: Platform.OS,
            osVersion: String(Platform.Version),
            deviceModel: 'iPhone Air',
          },
        },
        diagnostics: expect.objectContaining({
          surface: 'mobile',
          appMode: 'cloud',
          deviceClass: 'phone',
          pagePath: 'feedback',
          conversationId: null,
        }),
      },
      { accountEpoch: expect.objectContaining({ ownerId: 'user_a' }) },
    );
  });

  it('calls a tablet-sized screen a tablet', async () => {
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 1024, height: 1366, scale: 2, fontScale: 1 });
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Split view');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0]?.[1]).toMatchObject({ diagnostics: { deviceClass: 'tablet' } });
  });

  it('sends the kind the person chose', async () => {
    render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Bug'));
    fireEvent.changeText(screen.getByLabelText('Bug description'), 'It froze');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0]?.[1]).toMatchObject({
      subject: 'Bug Report: It froze',
      metadata: { type: 'bug' },
    });
  });

  it('names what goes with the report and leaves the diagnostics out when they are turned off', async () => {
    render(<FeedbackScreen />);

    expect(screen.getByText(/^Sent with your report: 0\.0\.1.*iPhone Air\.$/)).toBeOnTheScreen();
    const diagnostics = screen.getByRole('switch', { name: 'Attach diagnostics' });
    expect(diagnostics).toBeChecked();
    fireEvent(diagnostics, 'valueChange', false);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'No diagnostics');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0]?.[1]).not.toHaveProperty('diagnostics');
  });

  it('files an objection to a refused answer with the answer it is about', async () => {
    mockSearchParams = {
      appeal: 'safety_refusal',
      messageId: 'message-1',
      conversationId: 'chat-7',
      finishReason: 'content_filter',
    };
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'It was a cooking question');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0]?.[1]).toMatchObject({
      subject: 'Incorrect safety refusal · Mobile chat',
      metadata: {
        feedback_context: 'safety_refusal',
        message_id: 'message-1',
        conversation_id: 'chat-7',
        finish_reason: 'content_filter',
      },
    });
  });

  it('keeps the draft when the person leaves, and after the app is closed', () => {
    const view = render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Bug'));
    fireEvent.changeText(screen.getByLabelText('Bug description'), 'Half written');
    leaveAndReturn();
    expect(screen.getByDisplayValue('Half written')).toBeTruthy();

    view.unmount();
    render(<FeedbackScreen />);
    expect(screen.getByLabelText('Bug description').props.value).toBe('Half written');
    expect(screen.getByLabelText('Bug').props.accessibilityState).toMatchObject({ selected: true });
  });

  it('never shows one account the words of another', () => {
    render(<FeedbackScreen />);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Written by A');

    act(() => {
      activateCloudAccount('user_b');
    });
    expect(screen.getByLabelText('Feedback message').props.value).toBe('');

    act(() => {
      activateCloudAccount('user_a');
    });
    expect(screen.getByLabelText('Feedback message').props.value).toBe('Written by A');

    act(() => {
      invalidateCloudAccount();
      clearUnsentFeedback('user_a');
    });
    act(() => {
      activateCloudAccount('user_a');
    });
    expect(screen.getByLabelText('Feedback message').props.value).toBe('');
  });

  it('keeps an objection to one answer out of the next one and out of the draft', () => {
    mockSearchParams = { appeal: 'safety_refusal', messageId: 'message-1' };
    const view = render(<FeedbackScreen />);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'About the first answer');

    mockSearchParams = { appeal: 'safety_refusal', messageId: 'message-2' };
    view.rerender(<FeedbackScreen />);
    expect(screen.getByLabelText('Feedback message').props.value).toBe('');

    mockSearchParams = {};
    view.rerender(<FeedbackScreen />);
    expect(screen.getByLabelText('Feedback message').props.value).toBe('');
  });

  it('clears the form once the feedback is sent', async () => {
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Sent once');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Thank you',
        'Your feedback has been submitted.',
        expect.any(Array),
      ),
    );
    expect(screen.getByLabelText('Feedback message').props.value).toBe('');
  });

  it('gives the support address and a copy action when no mail app is set up in Local Mode', async () => {
    useChatAppModeStore.setState({ appMode: 'local' });
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No handler for mailto'));
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'By email');
    fireEvent.press(screen.getByLabelText('Email feedback'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    const [title, body, buttons] = (Alert.alert as jest.Mock).mock.calls[0] as [
      string,
      string,
      Array<{ text: string }>,
    ];
    expect(title).toBe('No mail app');
    expect(body).toBe(`No mail app is set up on this device. Write to ${SUPPORT_EMAIL}.`);
    expect(buttons.map((button) => button.text)).toEqual(['Copy address', 'Share address', 'OK']);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('says a report that could not go is saved on the device, and sends it later', async () => {
    mockPost.mockRejectedValue(new TypeError('Network request failed'));
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Written offline');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Saved on this device',
        expect.stringContaining("Couldn't send your report. It goes out when you're back online."),
        expect.any(Array),
      ),
    );
    expect(screen.getByLabelText('Feedback message').props.value).toBe('');
    expect(
      screen.getByText(/An earlier report is saved here and goes out by itself\./),
    ).toBeOnTheScreen();
  });

  it('names the hourly limit instead of blaming the connection', async () => {
    mockPost.mockRejectedValue(new ApiHttpError('Too many requests', 429));
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'One too many');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Hourly limit reached',
        expect.stringContaining('last hour'),
        expect.any(Array),
      ),
    );
  });

  it('keeps the id of a report that was not kept, so that the next press stores it once', async () => {
    mockPost.mockRejectedValue(new ApiHttpError('Invalid feedback payload', 400));
    render(<FeedbackScreen />);
    for (const text of ['Same words', 'Same words', 'Other words']) {
      const calls = mockPost.mock.calls.length;
      fireEvent.changeText(screen.getByLabelText('Feedback message'), text);
      fireEvent.press(screen.getByLabelText('Send feedback'));
      await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(calls + 1));
      await screen.findByLabelText('Send feedback');
    }
    const ids = mockPost.mock.calls.map((call) => (call[1] as { report_id: string }).report_id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('sends one report when the person goes back while it is sending and sends it again', async () => {
    let answer: (body: { success: boolean }) => void = () => undefined;
    mockPost.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const first = render(<FeedbackScreen />);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Still on its way');
    fireEvent.press(screen.getByLabelText('Send feedback'));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    first.unmount();

    render(<FeedbackScreen />);
    expect(screen.getByLabelText('Feedback message').props.value).toBe('Still on its way');
    fireEvent.press(screen.getByLabelText('Send feedback'));
    answer({ success: true });
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(2));
    const ids = mockPost.mock.calls.map((call) => (call[1] as { report_id: string }).report_id);
    expect(new Set(ids).size).toBe(1);
  });

  it('shows a report the server refused later, with its words and what can be done', async () => {
    mockPost.mockRejectedValueOnce(new TypeError('Network request failed'));
    render(<FeedbackScreen />);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Refused later');
    fireEvent.press(screen.getByLabelText('Send feedback'));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));

    mockPost.mockRejectedValue(new ApiHttpError('Invalid feedback payload', 422));
    await act(() => flushFeedbackQueue());

    expect(screen.getByText('Refused later')).toBeOnTheScreen();
    expect(
      screen.getByText(
        /^This report wasn['’]t accepted\. Copy what you need into a new one, then resend or delete it\./,
      ),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByLabelText('Delete'));
    expect(screen.getByText('Refused later')).toBeOnTheScreen();
    const [title, body, buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1) as [
      string,
      string,
      Array<{ text: string; onPress?: () => void }>,
    ];
    expect(title).toBe('Delete this report?');
    expect(body).toContain("can't be recovered");
    act(() => buttons.find((button) => button.text === 'Delete')?.onPress?.());
    expect(screen.queryByText('Refused later')).not.toBeOnTheScreen();
  });

  it('keeps an objection that is refused after its form was closed', async () => {
    mockSearchParams = { appeal: 'safety_refusal', messageId: 'message-1' };
    let refuse: (reason: unknown) => void = () => undefined;
    mockPost.mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)));
    const view = render(<FeedbackScreen />);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'It was a recipe');
    fireEvent.press(screen.getByLabelText('Send feedback'));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => refuse(new ApiHttpError('Invalid feedback payload', 400)));

    render(<FeedbackScreen />);
    expect(screen.getByText('It was a recipe')).toBeOnTheScreen();
  });

  it('says on an objection that the ids of the answer and its chat go too', () => {
    const view = render(<FeedbackScreen />);
    expect(
      screen.queryByText(
        /The IDs of the answer and its chat go with your report\. The chat itself isn['’]t attached\./,
      ),
    ).not.toBeOnTheScreen();
    view.unmount();

    mockSearchParams = { appeal: 'safety_refusal', messageId: 'm', conversationId: 'chat-7' };
    render(<FeedbackScreen />);
    expect(
      screen.getByText(
        /^The IDs of the answer and its chat go with your report\. The chat itself isn['’]t attached\./,
      ),
    ).toBeOnTheScreen();
  });

  it('keeps the words on the screen when the server refuses the report', async () => {
    mockPost.mockRejectedValue(new ApiHttpError('Invalid feedback payload', 400));
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Not accepted');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Feedback not sent',
        expect.stringContaining(
          'Report not accepted. Remove the picture or shorten the text, then try again.',
        ),
      ),
    );
    expect(screen.getByDisplayValue('Not accepted')).toBeTruthy();
  });

  it('sends nothing while no account can be confirmed', async () => {
    invalidateCloudAccount();
    render(<FeedbackScreen />);

    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'No account');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Feedback not sent',
        'Could not confirm your account. Try again.',
      ),
    );
    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('No account')).toBeTruthy();
  });
});

type ImportedReact = typeof import('react');

describe('feedback picture, device model and conversation', () => {
  const CONVERSATION_ID = '01a26f76-53ca-7000-91e4-dc96a868fb07';
  const CHOICE = { name: 'Send this conversation’s ID, not its messages' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusEffects.length = 0;
    mockSearchParams = {};
    signInFresh();
    mockPost.mockResolvedValue({ success: true });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('attaches a picked picture as a data URL', async () => {
    mockLaunchImageLibrary.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/shot.png', base64: 'aGVsbG8=', mimeType: 'image/png' }],
    });
    render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Add a screenshot or photo'));
    expect(await screen.findByLabelText('Remove picture')).toBeOnTheScreen();
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'With picture');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPost.mock.calls[0]?.[1]).toMatchObject({
      screenshot: { data_url: 'data:image/png;base64,aGVsbG8=' },
    });
  });

  it('refuses a picture that would not fit through the hosting', async () => {
    mockLaunchImageLibrary.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///tmp/big.jpg',
          base64: 'A'.repeat(4 * 1024 * 1024 + 4),
          mimeType: 'image/jpeg',
        },
      ],
    });
    render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Add a screenshot or photo'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith('Picture too large', 'Choose a picture under 3 MB.'),
    );
    expect(screen.queryByLabelText('Remove picture')).not.toBeOnTheScreen();
  });

  it('offers no conversation choice when the screen was not opened from a chat', () => {
    render(<FeedbackScreen />);

    expect(screen.queryByRole('switch', CHOICE)).not.toBeOnTheScreen();
  });

  it('sends no conversation unless the person turns the choice on', async () => {
    mockSearchParams = { conversationId: CONVERSATION_ID };
    render(<FeedbackScreen />);

    expect(screen.getByRole('switch', CHOICE)).not.toBeChecked();
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Left off');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPost.mock.calls[0]?.[1].metadata).not.toHaveProperty('conversation_id');
  });

  it('sends only a reference to the conversation once the person turns the choice on', async () => {
    mockSearchParams = { conversationId: CONVERSATION_ID };
    render(<FeedbackScreen />);

    fireEvent(screen.getByRole('switch', CHOICE), 'valueChange', true);
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Turned on');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPost.mock.calls[0]?.[1]).toMatchObject({
      metadata: { conversation_id: CONVERSATION_ID, client: { component: 'chat' } },
    });
  });

  it('does not carry the choice over to another conversation', () => {
    mockSearchParams = { conversationId: CONVERSATION_ID };
    const view = render(<FeedbackScreen />);
    fireEvent(screen.getByRole('switch', CHOICE), 'valueChange', true);
    expect(screen.getByRole('switch', CHOICE)).toBeChecked();

    mockSearchParams = { conversationId: '01a26f76-53ca-7000-91e4-dc96a868fb08' };
    view.rerender(<FeedbackScreen />);

    expect(screen.getByRole('switch', CHOICE)).not.toBeChecked();
  });

  it('offers neither a picture nor the conversation in Local Mode, which sends by email', () => {
    useChatAppModeStore.setState({ appMode: 'local' });
    mockSearchParams = { conversationId: CONVERSATION_ID };
    render(<FeedbackScreen />);

    expect(screen.queryByRole('switch', CHOICE)).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Add a screenshot or photo')).not.toBeOnTheScreen();
    expect(screen.queryByRole('switch', { name: 'Attach diagnostics' })).not.toBeOnTheScreen();
    expect(screen.queryByText(/Sent with your report/)).not.toBeOnTheScreen();
  });

  it('leaves the picture to the queue when the person goes back while it is being sent', async () => {
    const uri = 'file:///cache/ImagePicker/going.png';
    mockLaunchImageLibrary.mockResolvedValue({
      canceled: false,
      assets: [{ uri, base64: 'aGVsbG8=', mimeType: 'image/png' }],
    });
    let fail: (reason: unknown) => void = () => undefined;
    mockPost.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    const view = render(<FeedbackScreen />);
    fireEvent.press(screen.getByLabelText('Add a screenshot or photo'));
    await screen.findByLabelText('Remove picture');
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'In a hurry');
    fireEvent.press(screen.getByLabelText('Send feedback'));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));

    view.unmount();
    await act(async () => fail(new TypeError('Network request failed')));

    expect(mockDiscardPickerCopy).not.toHaveBeenCalledWith(uri);
    expect(mockStorage.get('feedback-queue:v1')).toContain(uri);
  });

  it('says that the picture could not be stored', async () => {
    mockLaunchImageLibrary.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///tmp/shot.png', base64: 'aGVsbG8=', mimeType: 'image/png' }],
    });
    mockPost.mockResolvedValue({ success: true, screenshot_stored: false });
    render(<FeedbackScreen />);
    fireEvent.press(screen.getByLabelText('Add a screenshot or photo'));
    await screen.findByLabelText('Remove picture');
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'With picture');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        'Thank you',
        expect.stringContaining('Report sent, but without its picture.'),
        expect.any(Array),
      ),
    );
  });

  it('deletes the picker copy of a picture once it is sent or removed', async () => {
    mockLaunchImageLibrary.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: 'file:///cache/ImagePicker/a.png', base64: 'aGVsbG8=', mimeType: 'image/png' },
      ],
    });
    render(<FeedbackScreen />);

    fireEvent.press(screen.getByLabelText('Add a screenshot or photo'));
    fireEvent.press(await screen.findByLabelText('Remove picture'));
    expect(mockDiscardPickerCopy).toHaveBeenCalledWith('file:///cache/ImagePicker/a.png');

    mockDiscardPickerCopy.mockClear();
    fireEvent.press(screen.getByLabelText('Add a screenshot or photo'));
    await screen.findByLabelText('Remove picture');
    fireEvent.changeText(screen.getByLabelText('Feedback message'), 'Sent with picture');
    fireEvent.press(screen.getByLabelText('Send feedback'));

    await waitFor(() =>
      expect(mockDiscardPickerCopy).toHaveBeenCalledWith('file:///cache/ImagePicker/a.png'),
    );
  });
});

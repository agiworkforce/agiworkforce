import React from 'react';
import { Alert, Dimensions, StyleSheet, type AlertButton } from 'react-native';
jest.mock('@/services/fileCreation', () => ({
  downloadGeneratedFile: jest.fn(),
  shareFile: jest.fn().mockResolvedValue(undefined),
}));

const mockSentinelProviderLabel = 'Sentinel Voice Provider';
jest.mock('@agiworkforce/types', () => ({
  ...jest.requireActual('@agiworkforce/types'),
  getProviderDisplayLabel: () => mockSentinelProviderLabel,
}));

const HIDDEN_OK = { includeHiddenElements: true } as const;

let mockAccountOwned = true;
jest.mock('@/src/features/auth/services/accountScopedUiState', () => ({
  captureAccountScopedUiState: () => ({ scope: 'cloud', account: { ownerId: 'user_a', epoch: 1 } }),
  isAccountScopedUiStateOwned: () => mockAccountOwned,
}));

jest.mock('@/src/features/image/hooks/useGeneratedImageSource', () => ({
  useGeneratedImageSource: (uri: string) => ({
    source: { uri: `https://api.test${uri}`, headers: { Authorization: 'Bearer t' } },
    status: 'ready',
  }),
}));

import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { router } from 'expo-router';
import '@/src/i18n';
import { downloadGeneratedFile, shareFile } from '@/services/fileCreation';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';
import { LiveVoiceBar, liveVoiceOrbSize } from '@/src/features/voice/components/LiveVoiceBar';
import { VoiceInlineBar } from '@/src/features/voice/components/VoiceInlineBar';
import {
  LIVE_VOICE_LOCAL_MODE_REASON,
  LIVE_VOICE_MESSAGE,
} from '@/src/features/voice/services/liveVoiceAvailability';
import { useSettingsStore } from '@/stores/settingsStore';
import { contentColumn } from '@/src/shared/layout/contentColumn';

const METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function renderLiveBar(props: Partial<React.ComponentProps<typeof LiveVoiceBar>> = {}) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <LiveVoiceBar
        visible
        status="live"
        muted={false}
        assistantSpeaking={false}
        backendBusy={false}
        interrupted={false}
        turns={[]}
        error={null}
        approvals={[]}
        toolActivity={[]}
        toolOutcomes={[]}
        onDecideApproval={jest.fn()}
        onToggleMute={jest.fn()}
        onTogglePause={jest.fn()}
        onStopTask={jest.fn()}
        reconnecting={false}
        paused={false}
        onSwitchToText={jest.fn()}
        onRetry={jest.fn()}
        onExit={jest.fn()}
        {...props}
      />
    </SafeAreaProvider>,
  );
}

describe('LiveVoiceBar', () => {
  beforeEach(() => {
    useSettingsStore.setState({ hapticsEnabled: false });
    mockAccountOwned = true;
    (shareFile as jest.Mock).mockClear();
  });

  it('renders nothing when it is not the active composer', () => {
    const { queryByTestId } = renderLiveBar({ visible: false });
    expect(queryByTestId('live-voice-bar')).toBeNull();
  });

  it('names who receives the audio on the live call itself, whatever was acknowledged before', () => {
    useSettingsStore.setState({ voiceOnboardingSeen: true });
    const { getByTestId } = renderLiveBar();

    expect(getByTestId('live-voice-destination').props.children).toBe(
      `Audio streams to ${mockSentinelProviderLabel}`,
    );
    expect(getByTestId('live-voice-destination').props.numberOfLines).toBe(1);
  });

  it('shows the audio route notice only while no error is showing', () => {
    const notice = 'Could not switch audio to speaker. This call may use a different output.';
    const shown = renderLiveBar({ routeNotice: notice });
    expect(shown.getByTestId('live-voice-route-notice').props.children).toBe(notice);
    shown.unmount();

    const withError = renderLiveBar({ routeNotice: notice, error: 'Connection failed' });
    expect(withError.queryByTestId('live-voice-route-notice')).toBeNull();
    withError.unmount();

    const none = renderLiveBar();
    expect(none.queryByTestId('live-voice-route-notice')).toBeNull();
  });

  it('fills the transcript area with a stage and centres the orb in it', () => {
    const { getByTestId } = renderLiveBar();

    const bar = getByTestId('live-voice-bar');
    expect(StyleSheet.flatten(bar.props.style).flex).toBe(1);
    const stage = StyleSheet.flatten(getByTestId('live-voice-stage').props.style);
    expect(stage).toMatchObject({ flex: 1, alignItems: 'center', justifyContent: 'center' });
  });

  it('keeps the call controls and captions in the reading column while the glow spans the pane', () => {
    const { getByTestId } = renderLiveBar();

    const bar = StyleSheet.flatten(getByTestId('live-voice-bar').props.style);
    expect(bar.paddingHorizontal).toBeUndefined();
    expect(StyleSheet.flatten(getByTestId('live-voice-column').props.style)).toMatchObject({
      flex: 1,
      ...contentColumn('reading'),
      paddingHorizontal: 16,
    });
    expect(getByTestId('live-voice-column')).toContainElement(getByTestId('live-voice-exit'));
    expect(getByTestId('live-voice-column')).toContainElement(getByTestId('live-voice-header'));
  });

  it('sizes the orb to about half the window width and never past its stage', () => {
    const { width } = Dimensions.get('window');
    const { getByTestId } = renderLiveBar();

    expect(StyleSheet.flatten(getByTestId('voice-orb').props.style).width).toBe(
      liveVoiceOrbSize(width, 0),
    );
    expect(liveVoiceOrbSize(390, 0)).toBe(203);
    expect(liveVoiceOrbSize(390, 200)).toBe(140);

    fireEvent(getByTestId('live-voice-stage'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 200 } },
    });
    expect(StyleSheet.flatten(getByTestId('voice-orb').props.style).width).toBe(
      liveVoiceOrbSize(width, 200),
    );
  });

  it('says it is connecting before the session starts', () => {
    const { getByTestId } = renderLiveBar({ status: 'connecting' });
    expect(getByTestId('live-voice-status').props.children).toBe('Connecting live voice...');
  });

  it('shows a failed connection with a retry and a way back to the keyboard', () => {
    const onRetry = jest.fn();
    const onSwitchToText = jest.fn();
    const { getByTestId, getByLabelText, queryByTestId } = renderLiveBar({
      status: 'error',
      error: LIVE_VOICE_MESSAGE.connectionFailed,
      onRetry,
      onOpenSettings: jest.fn(),
      onSwitchToText,
    });

    expect(getByTestId('live-voice-error')).toBeTruthy();
    expect(queryByTestId('live-voice-open-settings')).toBeNull();
    fireEvent.press(getByTestId('live-voice-retry'));
    expect(onRetry).toHaveBeenCalled();
    fireEvent.press(getByLabelText('Type a message instead'));
    expect(onSwitchToText).toHaveBeenCalled();
  });

  it('offers Settings instead of a retry when the microphone is denied', () => {
    const onRetry = jest.fn();
    const onOpenSettings = jest.fn();
    const onSwitchToText = jest.fn();
    const { getByRole, getByText, queryByTestId } = renderLiveBar({
      status: 'error',
      error: LIVE_VOICE_MESSAGE.microphoneDenied,
      microphoneDenied: true,
      onRetry,
      onOpenSettings,
      onSwitchToText,
    });

    expect(getByText(LIVE_VOICE_MESSAGE.microphoneDenied)).toBeTruthy();
    expect(queryByTestId('live-voice-retry')).toBeNull();
    fireEvent.press(getByRole('button', { name: 'Open Settings to allow the microphone' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    fireEvent.press(getByRole('button', { name: 'Type a message instead' }));
    expect(onSwitchToText).toHaveBeenCalled();
  });

  it('tells the user they can talk over the assistant while it speaks', () => {
    const { getByTestId, rerender } = renderLiveBar({ assistantSpeaking: true });
    expect(getByTestId('live-voice-status').props.children).toBe(
      'Speaking, talk any time to interrupt',
    );

    rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <LiveVoiceBar
          visible
          status="live"
          muted={false}
          assistantSpeaking={false}
          backendBusy={false}
          interrupted
          turns={[]}
          error={null}
          approvals={[]}
          toolActivity={[]}
          toolOutcomes={[]}
          onDecideApproval={jest.fn()}
          onToggleMute={jest.fn()}
          onTogglePause={jest.fn()}
          onStopTask={jest.fn()}
          reconnecting={false}
          paused={false}
          onSwitchToText={jest.fn()}
          onRetry={jest.fn()}
          onExit={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(getByTestId('live-voice-status').props.children).toBe('Go ahead');
  });

  it('says in one line that a quiet call is standing by until someone speaks', () => {
    const { getByTestId } = renderLiveBar({ status: 'live', standby: true });
    expect(getByTestId('live-voice-status').props.children).toBe(
      'Standing by. Speak to pick up where you left off.',
    );
  });

  it('shows the mute state rather than standby while the microphone is off', () => {
    const { getByTestId } = renderLiveBar({ status: 'live', standby: true, muted: true });
    expect(getByTestId('live-voice-status').props.children).toBe('Muted, tap the mic to talk');
  });

  it('shows both sides of the live transcript', () => {
    const { getByText } = renderLiveBar({
      turns: [
        { turnId: 'a', role: 'user', text: 'what is on my calendar', final: true },
        { turnId: 'b', role: 'assistant', text: 'Two meetings', final: false },
      ],
    });
    getByText('what is on my calendar');
    getByText('Two meetings');
    getByText('YOU');
    getByText('AGI');
  });

  it('shows the delegated backend as running work', () => {
    const { getByTestId, queryByTestId, rerender } = renderLiveBar({ backendBusy: true });
    expect(getByTestId('live-voice-activity')).toBeTruthy();

    rerender(
      <SafeAreaProvider initialMetrics={METRICS}>
        <LiveVoiceBar
          visible
          status="live"
          muted={false}
          assistantSpeaking={false}
          backendBusy={false}
          interrupted={false}
          turns={[]}
          error={null}
          approvals={[]}
          toolActivity={[]}
          toolOutcomes={[]}
          onDecideApproval={jest.fn()}
          onToggleMute={jest.fn()}
          onStopTask={jest.fn()}
          reconnecting={false}
          onSwitchToText={jest.fn()}
          onRetry={jest.fn()}
          onExit={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(queryByTestId('live-voice-activity')).toBeNull();
  });

  it('names the running tool and says when it is slow', () => {
    const { getByText, queryByText } = renderLiveBar({
      backendBusy: true,
      toolActivity: [
        {
          delegationId: 'del_1',
          toolId: 'calendar',
          label: 'Checking your calendar',
          state: 'running',
          startedAt: 0,
        },
        {
          delegationId: 'del_2',
          toolId: 'web_search',
          label: 'Searching the web',
          state: 'timed_out',
          startedAt: 0,
        },
      ],
    });
    getByText('Checking your calendar');
    getByText('Searching the web is taking longer than usual');
    expect(queryByText('Working on your request')).toBeNull();
  });

  it('shows what the actions returned, and marks one that failed', () => {
    const { getAllByTestId, getByText } = renderLiveBar({
      toolOutcomes: [
        {
          callId: 'a',
          label: 'Checking your calendar',
          output: 'Two meetings today',
          isError: false,
          files: [],
        },
        {
          callId: 'b',
          label: 'Sending the email',
          output: 'The mailbox refused it',
          isError: true,
          files: [],
        },
      ],
    });
    expect(getAllByTestId('live-voice-tool-result')).toHaveLength(2);
    getByText('What the actions returned');
    getByText('Two meetings today');
    getByText('Sending the email · Did not complete');
  });

  it('opens a document the voice turn created, and only files the API serves', async () => {
    (downloadGeneratedFile as jest.Mock).mockResolvedValue('file:///exports/plan.docx');
    const { getAllByTestId, getByLabelText } = renderLiveBar({
      toolOutcomes: [
        {
          callId: 'doc',
          label: 'Creating a document',
          output: 'Saved',
          isError: false,
          files: [
            { name: 'plan.docx', uri: '/api/files/gf_plan' },
            { name: 'elsewhere.pdf', uri: 'https://example.com/elsewhere.pdf' },
          ],
        },
      ],
    });
    expect(getAllByTestId('live-voice-tool-file')).toHaveLength(1);
    fireEvent.press(getByLabelText('Open plan.docx'));
    await waitFor(() =>
      expect(shareFile).toHaveBeenCalledWith('file:///exports/plan.docx', {
        isCurrent: expect.any(Function),
      }),
    );
    expect(downloadGeneratedFile).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/files\/gf_plan$/),
      'plan.docx',
    );
  });

  it('does not hand a downloaded file to the share sheet after the account changed', async () => {
    let finishDownload: (uri: string) => void = () => undefined;
    (downloadGeneratedFile as jest.Mock).mockReturnValue(
      new Promise<string>((resolve) => {
        finishDownload = resolve;
      }),
    );
    const { getByLabelText } = renderLiveBar({
      toolOutcomes: [
        {
          callId: 'doc',
          label: 'Creating a document',
          output: 'Saved',
          isError: false,
          files: [{ name: 'plan.docx', uri: '/api/files/gf_plan' }],
        },
      ],
    });
    fireEvent.press(getByLabelText('Open plan.docx'));
    mockAccountOwned = false;
    await act(async () => {
      finishDownload('file:///exports/plan.docx');
    });
    expect(shareFile).not.toHaveBeenCalled();
  });

  it('sends the on-screen approval decision for that call', () => {
    const onDecideApproval = jest.fn();
    const { getByTestId } = renderLiveBar({
      onDecideApproval,
      approvals: [
        {
          callId: 'call_1',
          name: 'gmail_send',
          summary: 'Send an email to Sam',
          input: null,
          deciding: false,
        },
      ],
    });
    fireEvent.press(getByTestId('live-voice-deny'));
    expect(onDecideApproval).toHaveBeenCalledWith('call_1', 'rejected');
    fireEvent.press(getByTestId('live-voice-approve'));
    expect(onDecideApproval).toHaveBeenCalledWith('call_1', 'approved');
  });

  it('keeps mute and end apart, and ending is not a mute', () => {
    const onToggleMute = jest.fn();
    const onExit = jest.fn();
    const { getByLabelText } = renderLiveBar({ muted: true, onToggleMute, onExit });

    fireEvent.press(getByLabelText('Unmute microphone'));
    expect(onToggleMute).toHaveBeenCalledTimes(1);
    fireEvent.press(getByLabelText('End live voice'));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onToggleMute).toHaveBeenCalledTimes(1);
  });
});

describe('LiveVoiceBar call controls', () => {
  beforeEach(() => {
    useSettingsStore.setState({ hapticsEnabled: false });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('counts the call time while the call is live', () => {
    jest.useFakeTimers();
    const { getByTestId } = renderLiveBar();
    expect(getByTestId('live-voice-call-time').props.children).toBe('00:00');

    act(() => {
      jest.advanceTimersByTime(65_000);
    });
    const clock = getByTestId('live-voice-call-time');
    expect(clock.props.children).toBe('01:05');
    expect(clock.props.accessibilityLabel).toBe('Call time 01:05');
  });

  it('shows no clock or pause while the call is still connecting', () => {
    const { queryByTestId, getByTestId } = renderLiveBar({ status: 'connecting' });
    expect(queryByTestId('live-voice-call-time')).toBeNull();
    expect(queryByTestId('live-voice-pause')).toBeNull();
    expect(getByTestId('live-voice-settings')).toBeTruthy();
  });

  it('pauses from the header, says it is paused and offers resume', () => {
    const onTogglePause = jest.fn();
    const live = renderLiveBar({ onTogglePause });
    fireEvent.press(live.getByLabelText('Pause call'));
    expect(onTogglePause).toHaveBeenCalledTimes(1);
    live.unmount();

    const paused = renderLiveBar({ status: 'idle', paused: true, onTogglePause });
    expect(paused.getByTestId('live-voice-status').props.children).toBe('Paused');
    fireEvent.press(paused.getByLabelText('Resume call'));
    expect(onTogglePause).toHaveBeenCalledTimes(2);
  });

  it('asks before the gear leaves a call in progress, and opens voice settings only on Continue', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { getByLabelText } = renderLiveBar();
    fireEvent.press(getByLabelText('Voice settings'));

    expect(router.push).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      'Changing voice settings ends this call.',
      'New settings apply to your next call.',
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0]![2] as AlertButton[];
    buttons.find((button) => button.text === 'Cancel')?.onPress?.();
    expect(router.push).not.toHaveBeenCalled();
    buttons.find((button) => button.text === 'Continue')?.onPress?.();
    expect(router.push).toHaveBeenCalledWith('/(app)/settings/voice');
    alert.mockRestore();
  });

  it('opens voice settings from the gear straight away when no call is running', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { getByLabelText } = renderLiveBar({ status: 'error', error: 'Live voice stopped' });
    fireEvent.press(getByLabelText('Voice settings'));
    expect(alert).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/(app)/settings/voice');
    alert.mockRestore();
  });

  it('hides and shows the captions from the header while the call keeps going', () => {
    const turns = [
      { turnId: 'a', role: 'user' as const, text: 'what is on my calendar', final: true },
      { turnId: 'b', role: 'assistant' as const, text: 'Two meetings', final: true },
    ];
    const { getByLabelText, queryByTestId, queryByText, getByTestId } = renderLiveBar({ turns });
    expect(queryByTestId('live-voice-transcript')).not.toBeNull();

    fireEvent.press(getByLabelText('Hide captions'));
    expect(queryByTestId('live-voice-transcript')).toBeNull();
    expect(queryByText('Two meetings')).toBeNull();
    expect(getByTestId('live-voice-status').props.children).toBe('Listening');

    fireEvent.press(getByLabelText('Show captions'));
    expect(queryByText('Two meetings')).not.toBeNull();
    expect(queryByText('what is on my calendar')).not.toBeNull();
  });

  it('lets a caption be selected and copied, and keeps the header controls bare', () => {
    const { getByText, getByTestId } = renderLiveBar({
      turns: [{ turnId: 'a', role: 'user', text: 'call my sister', final: true }],
    });
    expect(getByText('call my sister').props.selectable).toBe(true);
    for (const id of ['live-voice-captions', 'live-voice-pause', 'live-voice-settings']) {
      const style = StyleSheet.flatten(getByTestId(id).props.style);
      expect(style.backgroundColor).toBeUndefined();
      expect(style.width).toBe(44);
      expect(style.height).toBe(44);
    }
  });

  it('shows an image a tool returned in the results, beside the file link', () => {
    const { getByTestId, getAllByTestId } = renderLiveBar({
      toolOutcomes: [
        {
          callId: 'chart',
          label: 'Running code',
          output: 'Saved chart.png',
          isError: false,
          files: [
            {
              name: 'chart.png',
              uri: '/api/files/0190a000-0000-7000-8000-000000000001',
              mimeType: 'image/png',
            },
            { name: 'data.csv', uri: '/api/files/gf_data', mimeType: 'text/csv' },
          ],
        },
      ],
    });
    const image = getByTestId('live-voice-tool-image');
    expect(image.props.accessibilityLabel).toBe('chart.png');
    expect(getAllByTestId('live-voice-tool-image')).toHaveLength(1);
  });

  it('warns on a high-risk approval with the label a typed approval uses', () => {
    const { getByTestId, getByText } = renderLiveBar({
      approvals: [
        {
          callId: 'call_2',
          name: 'mcp__github__post_issue_comment',
          summary: 'Comment on issue 12',
          input: null,
          deciding: false,
          review: { risk_tier: 'critical', destructive: true, approval_scopes: ['once'] },
        },
      ],
    });
    expect(getByTestId('live-voice-approval-risk')).toBeTruthy();
    getByText('Allow');
    getByText('Deny');
  });

  it('shows no risk warning for a low-risk approval', () => {
    const { queryByTestId } = renderLiveBar({
      approvals: [
        {
          callId: 'call_3',
          name: 'url_fetch',
          summary: 'Read a page',
          input: null,
          deciding: false,
          review: { risk_tier: 'low', destructive: false, approval_scopes: ['once'] },
        },
      ],
    });
    expect(queryByTestId('live-voice-approval-risk')).toBeNull();
  });
});

describe('the turn-based fallback states why it is not live', () => {
  it('renders the reason above the bar', () => {
    const { getByTestId } = render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoiceInlineBar
          visible
          phase="idle"
          notice={LIVE_VOICE_LOCAL_MODE_REASON}
          onToggleMic={jest.fn()}
          onExit={jest.fn()}
        />
      </SafeAreaProvider>,
    );
    expect(getByTestId('voice-inline-notice').props.children).toBe(LIVE_VOICE_LOCAL_MODE_REASON);
  });

  it('renders no notice line when voice is live-capable', () => {
    const { queryByTestId } = render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <VoiceInlineBar visible phase="idle" onToggleMic={jest.fn()} onExit={jest.fn()} />
      </SafeAreaProvider>,
    );
    expect(queryByTestId('voice-inline-notice')).toBeNull();
  });
});

describe('the live bar shows its state by glow and takes no attachments', () => {
  it('glows in the listening colour while the microphone is open', () => {
    const { queryByTestId, getByTestId } = renderLiveBar();
    expect(queryByTestId('voice-state-glow-listening', HIDDEN_OK)).toBeTruthy();
    expect(queryByTestId('voice-state-glow-speaking', HIDDEN_OK)).toBeNull();
    expect(getByTestId('live-voice-status').props.children).toBe('Listening');
  });

  it('glows in a different colour while the assistant speaks', () => {
    const { queryByTestId, getByTestId } = renderLiveBar({ assistantSpeaking: true });
    expect(queryByTestId('voice-state-glow-speaking', HIDDEN_OK)).toBeTruthy();
    expect(queryByTestId('voice-state-glow-listening', HIDDEN_OK)).toBeNull();
    expect(getByTestId('live-voice-status').props.children).toBe(
      'Speaking, talk any time to interrupt',
    );
  });

  it('does not glow while muted, paused, reconnecting or stopped', () => {
    for (const props of [
      { muted: true },
      { paused: true },
      { reconnecting: true },
      { status: 'error' as const },
    ]) {
      const view = renderLiveBar(props);
      expect(view.queryByTestId('voice-state-glow-listening', HIDDEN_OK)).toBeNull();
      expect(view.queryByTestId('voice-state-glow-speaking', HIDDEN_OK)).toBeNull();
      view.unmount();
    }
  });

  it('offers no add control, because the live session carries audio only from here', () => {
    const { queryByLabelText } = renderLiveBar();
    expect(queryByLabelText('Add attachment')).toBeNull();
  });
});

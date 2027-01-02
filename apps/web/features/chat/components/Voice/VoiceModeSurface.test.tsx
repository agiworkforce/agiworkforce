import { onAppCommand } from '@shared/lib/app-commands';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { VISUAL_SOURCE_MESSAGE, getModels, isAutoModeModelId } from '@agiworkforce/types';
import { useModelStore } from '@shared/stores/model-store';

import {
  VOICE_SESSION_EVENT,
  VOICE_SESSION_STATUS,
  INITIAL_VOICE_SESSION_STATE,
} from '@agiworkforce/unified-chat';
import { LIVE_SESSION_MESSAGE } from '@features/chat/lib/live-voice-session';
import { useVoiceSessionStore } from '@features/chat/stores/voice-session-store';
import { hostBridgeStub } from '@/test/host-bridge-stub';
type ScanModule0 = typeof import('@/lib/visual/use-visual-session');

const controller = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const settingsModal = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
const visual = vi.hoisted(() => ({
  current: null as ReturnType<
    typeof import('@/lib/visual/use-visual-session').useVisualSession
  > | null,
}));

vi.mock('@features/chat/hooks/use-voice-session', () => ({
  liveVoiceOutputRef: { current: null },
  useVoiceSession: () => controller.current,
}));
vi.mock('@/lib/visual/use-visual-session', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    useVisualSession: (options: Parameters<typeof actual.useVisualSession>[0]) =>
      visual.current ?? actual.useVisualSession(options),
  };
});
vi.mock('./VoiceOrb', () => ({
  VoiceOrbPreview: () => null,
  VoiceOrb: () => <div data-testid="voice-orb" />,
}));
vi.mock('./VoiceComposer', () => ({ VoiceComposer: () => <div data-testid="voice-composer" /> }));
vi.mock('./VoiceChatDock', () => ({ VoiceChatDock: () => null }));
vi.mock('./VoiceSettingsModal', () => ({
  VoiceSettingsModal: (props: Record<string, unknown>) => {
    settingsModal.props = props;
    return null;
  },
}));

import { VoiceModeSurface, VOICE_SURFACE_VARIANT } from './VoiceModeSurface';

function session(overrides: Record<string, unknown> = {}) {
  return {
    state: INITIAL_VOICE_SESSION_STATE,
    active: true,
    reducedMotion: false,
    deviceName: 'Built-in Microphone',
    backendBusy: false,
    toolApprovals: [],
    toolActivity: [],
    toolOutcomes: [],
    audioLevel: { current: 0 },
    pause: vi.fn(),
    resume: vi.fn(),
    paused: false,
    callElapsedMs: 0,
    rejoinOffer: null,
    answerRejoin: vi.fn(),
    decideToolApproval: vi.fn(),
    reconnecting: false,
    reconnectAttempt: 0,
    reconnectMaxAttempts: 3,
    mutedHint: 'Muted, tap the mic to talk',
    enter: vi.fn(),
    exit: vi.fn(),
    toggleMute: vi.fn(),
    cancelPending: vi.fn(),
    submitTyped: vi.fn(),
    retry: vi.fn(),
    ...overrides,
  };
}

function renderSurface(overrides: Partial<Record<string, unknown>> = {}) {
  return render(
    <VoiceModeSurface
      managed={true}
      variant={VOICE_SURFACE_VARIANT.chat}
      turnActive={false}
      conversationId={null}
      onSend={() => true}
      onEnsureConversation={async () => null}
      onTranscript={() => undefined}
      onNewChat={() => undefined}
      onOpenLibrary={() => undefined}
      onOpenConnectors={() => undefined}
      {...overrides}
    />,
  );
}

function sharingCamera(overrides: { stop: () => void }) {
  return {
    status: {
      source: 'camera' as const,
      state: 'active' as const,
      sampledFrames: 3,
      droppedFrames: 0,
      startedAtMs: 0,
      lastFrameAtMs: 0,
      error: null,
    },
    capturing: true,
    frames: [],
    latestFrame: null,
    mediaStream: null,
    start: vi.fn(async () => undefined),
    pause: vi.fn(),
    resume: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  controller.current = session();
  visual.current = null;
  settingsModal.props = null;
});

afterEach(() => {
  cleanup();
});

describe('VoiceModeSurface utterance in flight', () => {
  it('shows what is about to be sent and lets the speaker take it back', async () => {
    const cancelPending = vi.fn();
    controller.current = session({
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.listening,
        pendingUtterance: 'Book the flight for Tuesday',
      },
      cancelPending,
    });

    renderSurface();

    expect(screen.getByTestId('voice-sending-chip').textContent).toContain(
      'Book the flight for Tuesday',
    );
    await act(async () => {
      screen.getByRole('button', { name: /do not send that/i }).click();
    });
    expect(cancelPending).toHaveBeenCalledTimes(1);
  });

  it('shows no cancel control when nothing is waiting to be sent', () => {
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
    });

    renderSurface();

    expect(screen.queryByTestId('voice-sending-chip')).toBeNull();
    expect(screen.queryByRole('button', { name: /do not send that/i })).toBeNull();
  });
});

describe('VoiceModeSurface reconnect state', () => {
  it('announces the reconnect attempt instead of the error and its manual retry', () => {
    controller.current = session({
      reconnecting: true,
      reconnectAttempt: 2,
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.error,
        error: LIVE_SESSION_MESSAGE.connectionDropped,
      },
    });
    renderSurface();

    const notice = screen.getByTestId('voice-reconnecting');
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain('2 of 3');
    expect(screen.queryByTestId('voice-error')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('falls back to the error and a manual retry once reconnection is spent', () => {
    controller.current = session({
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.error,
        error: LIVE_SESSION_MESSAGE.reconnectFailed,
      },
    });
    renderSurface();

    expect(screen.queryByTestId('voice-reconnecting')).toBeNull();
    expect(screen.getByTestId('voice-error').textContent).toContain(
      LIVE_SESSION_MESSAGE.reconnectFailed,
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('does not promise captions beside an error', () => {
    renderSurface({ variant: VOICE_SURFACE_VARIANT.empty });
    expect(screen.getByText(/Captions will appear here/)).toBeTruthy();
    cleanup();

    controller.current = session({
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.error,
        error: LIVE_SESSION_MESSAGE.reconnectFailed,
      },
    });
    renderSurface({ variant: VOICE_SURFACE_VARIANT.empty });
    expect(screen.queryByText(/Captions will appear here/)).toBeNull();
  });
});

describe('VoiceModeSurface orb layout', () => {
  afterEach(() => {
    useVoiceSessionStore.setState({ focusMode: false });
  });

  it('keeps the focused orb in its own slot, below the error row and resting on the composer', () => {
    useVoiceSessionStore.setState({ focusMode: true });
    controller.current = session({
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.error,
        error: LIVE_SESSION_MESSAGE.reconnectFailed,
      },
    });
    renderSurface({ variant: VOICE_SURFACE_VARIANT.empty });

    const slot = screen.getByTestId('voice-orb-slot');
    expect(slot.className).not.toMatch(/\bfixed\b/);
    expect(slot.className).not.toMatch(/\binset-0\b/);
    expect(slot.contains(screen.getByTestId('voice-orb'))).toBe(true);
    const position = (node: Node) => slot.compareDocumentPosition(node);
    expect(
      position(screen.getByTestId('voice-error')) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    expect(
      position(screen.getByTestId('voice-composer')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByTestId('voice-orb-state')).toBeNull();
  });
});

describe('VoiceModeSurface paused call', () => {
  it('says the call is paused and resumes it from the same line', async () => {
    const resume = vi.fn();
    controller.current = session({ paused: true, resume });
    renderSurface({ variant: VOICE_SURFACE_VARIANT.chat });

    const hint = screen.getByTestId('voice-paused-hint');
    expect(hint).toHaveTextContent('Paused.');
    fireEvent.click(within(hint).getByRole('button', { name: 'Resume' }));
    expect(resume).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('voice-pause-toggle')).toBeNull();
  });
});

describe('VoiceModeSurface call notices', () => {
  afterEach(() => {
    useVoiceSessionStore.setState({ playbackBlocked: false, providerNotice: null });
  });

  it('offers a tap to hear the assistant when the browser blocked its audio', async () => {
    const resumePlayback = vi.fn();
    useVoiceSessionStore.setState({ playbackBlocked: true });
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
      resumePlayback,
    });
    renderSurface();

    await act(async () => {
      screen.getByRole('button', { name: 'Tap to hear the assistant' }).click();
    });
    expect(resumePlayback).toHaveBeenCalledTimes(1);
  });

  it('shows a provider error as a plain notice while the call keeps running', () => {
    useVoiceSessionStore.setState({ providerNotice: LIVE_SESSION_MESSAGE.providerError });
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
    });
    renderSurface();

    expect(screen.getByTestId('voice-provider-notice').textContent).toBe(
      LIVE_SESSION_MESSAGE.providerError,
    );
    expect(screen.queryByTestId('voice-error')).toBeNull();
  });
});

describe('VoiceModeSurface cards', () => {
  it('shows tool results with the chat timeline and leaves sources to the answer they belong to', async () => {
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
      toolOutcomes: [
        {
          callId: 'call_1',
          label: 'Checking your calendar',
          output: 'Two meetings today',
          isError: false,
          files: [],
        },
      ],
    });
    renderSurface();

    expect(screen.queryByTestId('voice-sources')).toBeNull();
    const results = screen.getByTestId('voice-tool-results');
    expect(results.textContent).toContain('Tool run complete');
    await act(async () => {
      (results.querySelector('button') as HTMLButtonElement).click();
    });
    expect(results.textContent).toContain('Checking your calendar');
  });
});

describe('VoiceModeSurface standby', () => {
  afterEach(() => {
    useVoiceSessionStore.setState({ standby: false });
  });

  it('says in one line that a quiet call is standing by until someone speaks', () => {
    useVoiceSessionStore.setState({ standby: true });
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
    });
    renderSurface();
    expect(screen.getByTestId('voice-standby-hint').textContent).toBe(
      'Standing by. Speak to pick up where you left off.',
    );
  });
});

describe('VoiceModeSurface usage limit', () => {
  afterEach(() => {
    useVoiceSessionStore.setState({ usageLimited: false });
  });

  it('presents a usage limit as a limit with a way back to text, not as a broken voice mode', async () => {
    const exit = vi.fn();
    const message = "Your plan doesn't include more voice. Upgrade, or continue in text.";
    useVoiceSessionStore.setState({ usageLimited: true });
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.error, error: message },
      exit,
    });
    renderSurface();

    expect(screen.getByTestId('voice-usage-limit').textContent).toContain(message);
    expect(screen.queryByTestId('voice-error')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await act(async () => {
      screen.getByRole('button', { name: 'Continue in text' }).click();
    });
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('offers Upgrade, opening the plan dialog, beside the way back to text', () => {
    useVoiceSessionStore.setState({ usageLimited: true });
    controller.current = session({
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.error,
        error: 'This month’s voice minutes are used up.',
      },
    });
    renderSurface();

    const upgrade = screen.getByTestId('voice-usage-upgrade');
    expect(upgrade.textContent).toBe('Upgrade');
    const openDialog = vi.fn();
    const stop = onAppCommand('open-upgrade', openDialog);
    fireEvent.click(upgrade);
    stop();
    expect(openDialog).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Continue in text' })).toBeTruthy();
  });

  it('shows no Upgrade link for an error that is not a usage limit', () => {
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.error, error: 'x' },
    });
    renderSurface();

    expect(screen.queryByTestId('voice-usage-upgrade')).toBeNull();
  });

  it('forgets the usage limit once the session leaves the error state', () => {
    useVoiceSessionStore.setState({
      usageLimited: true,
      session: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.error, error: 'x' },
    });
    useVoiceSessionStore.getState().dispatch({ type: VOICE_SESSION_EVENT.exit });
    expect(useVoiceSessionStore.getState().usageLimited).toBe(false);
  });
});

describe('VoiceModeSurface on a chat voice cannot run in', () => {
  const message = "Voice mode isn't available in this chat.";

  it('offers the way back to text instead of a retry that cannot succeed', async () => {
    const exit = vi.fn();
    const retry = vi.fn();
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.error, error: message },
      exit,
      retry,
    });
    renderSurface({ managed: false });

    expect(screen.getByTestId('voice-unavailable').textContent).toContain(message);
    expect(screen.queryByTestId('voice-error')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByTestId('voice-usage-upgrade')).toBeNull();
    await act(async () => {
      screen.getByRole('button', { name: 'Continue in text' }).click();
    });
    expect(exit).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
  });

  it('keeps the retry for a managed chat whose voice failed for another reason', () => {
    controller.current = session({
      state: {
        ...INITIAL_VOICE_SESSION_STATE,
        status: VOICE_SESSION_STATUS.error,
        error: LIVE_SESSION_MESSAGE.connectionFailed,
      },
    });
    renderSurface();

    expect(screen.queryByTestId('voice-unavailable')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('VoiceModeSurface chat intelligence', () => {
  it('hands the routing profile control to the voice settings', () => {
    const chatIntelligence = { choice: 'quality' as const, onChange: vi.fn() };
    renderSurface({ chatIntelligence });

    expect(settingsModal.props?.['chatIntelligence']).toBe(chatIntelligence);
  });

  it('gives the voice settings no intelligence control when the chat cannot use one', () => {
    renderSurface();

    expect(settingsModal.props).not.toBeNull();
    expect(settingsModal.props?.['chatIntelligence']).toBeUndefined();
  });
});

describe('VoiceModeSurface live camera', () => {
  it('offers no camera control when no frame sink is wired', () => {
    renderSurface();

    expect(screen.queryByTestId('voice-camera-toggle')).toBeNull();
  });

  it('offers no camera control in the desktop shell, which grants only the microphone', () => {
    window.agiHost = hostBridgeStub();
    try {
      renderSurface({ onVisualFrame: () => undefined });

      expect(screen.queryByTestId('voice-camera-toggle')).toBeNull();
    } finally {
      delete window.agiHost;
    }
  });

  it('offers the control, unpressed and without a preview, until the camera is shared', () => {
    renderSurface({ onVisualFrame: () => undefined });

    const toggle = screen.getByTestId('voice-camera-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('voice-camera-preview')).toBeNull();
  });

  it('reports the refusal from the visual session rather than failing silently', async () => {
    renderSurface({ onVisualFrame: () => undefined });

    await act(async () => {
      screen.getByTestId('voice-camera-toggle').click();
    });

    expect(screen.getByRole('alert').textContent).toBe(VISUAL_SOURCE_MESSAGE.unavailable);
    expect(screen.queryByTestId('voice-camera-preview')).toBeNull();
  });

  it('says the camera is live, shows what it is sending, and stops on the same control', async () => {
    const stop = vi.fn();
    visual.current = sharingCamera({ stop });

    renderSurface({ onVisualFrame: () => undefined });

    const toggle = screen.getByTestId('voice-camera-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.textContent).toContain('Stop sharing your camera');
    expect(screen.getByText('Your camera is being shared with this call.')).toBeTruthy();
    expect(screen.getByTestId('voice-camera-preview')).toBeTruthy();

    await act(async () => {
      toggle.click();
    });

    expect(stop).toHaveBeenCalledTimes(1);
    expect(visual.current?.start).not.toHaveBeenCalled();
  });
});

describe('VoiceModeSurface call clock and agent status', () => {
  const live = {
    ...INITIAL_VOICE_SESSION_STATE,
    status: VOICE_SESSION_STATUS.listening,
    connected: true,
  };

  it('shows the elapsed call time, labelled, once the call is connected', () => {
    controller.current = session({ state: live, callElapsedMs: 83_000 });
    renderSurface();

    const timer = screen.getByRole('timer');
    expect(timer.textContent).toBe('Call time 1:23');
    expect(timer).toHaveAccessibleName('Call time 1:23');
  });

  it('shows no clock when no call started, even once a typed turn leaves the view listening', () => {
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
      callElapsedMs: 18_000,
    });
    renderSurface();

    expect(screen.queryByTestId('voice-call-time')).toBeNull();
  });

  it('shows no clock while the call is still connecting', () => {
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.entering },
    });
    renderSurface();

    expect(screen.queryByTestId('voice-call-time')).toBeNull();
  });

  it('names the step the agent is on in one line, with a way to stop it', () => {
    const cancelBackendWork = vi.fn();
    controller.current = session({
      state: live,
      backendBusy: true,
      cancelBackendWork,
      toolActivity: [
        {
          delegationId: 'd1',
          toolId: 'web_search',
          label: 'Searching the web',
          state: 'running',
          startedAt: 0,
        },
        {
          delegationId: 'd2',
          toolId: 'url_fetch',
          label: 'Fetching a page',
          state: 'timed_out',
          startedAt: 0,
        },
      ],
    });
    renderSurface();

    const status = screen.getByTestId('voice-agent-status');
    expect(status.textContent).toContain('Fetching a page is taking longer than usual');
    expect(status.textContent).not.toContain('Searching the web');
    fireEvent.click(within(status).getByRole('button', { name: 'Stop the task' }));
    expect(cancelBackendWork).toHaveBeenCalledOnce();
  });

  it('says it is working while the backend is busy before a step is named', () => {
    controller.current = session({ state: live, backendBusy: true });
    renderSurface();

    expect(screen.getByTestId('voice-agent-status').textContent).toContain(
      'Working on your request',
    );
  });

  it('shows no agent status when nothing is running', () => {
    controller.current = session({ state: live });
    renderSurface();

    expect(screen.queryByTestId('voice-agent-status')).toBeNull();
  });
});

describe('VoiceModeSurface tool approvals and results', () => {
  const live = { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening };

  it('asks on the same approval card a typed turn uses, with two answers', () => {
    const decideToolApproval = vi.fn();
    controller.current = session({
      state: live,
      decideToolApproval,
      toolApprovals: [
        {
          callId: 'call-1',
          name: 'mcp__gmail__send_draft',
          summary: 'Send the draft to Sam',
          input: '{"draft_id":"d-1"}',
          deciding: false,
          review: { risk_tier: 'critical', destructive: true, approval_scopes: ['once'] },
        },
      ],
    });
    renderSurface();

    const card = screen.getByTestId('voice-tool-approval');
    expect(card).toHaveTextContent(
      'This tool can change or delete data, and you may not be able to undo it.',
    );
    expect(card).not.toHaveTextContent(/risk/i);
    expect(within(card).getByText('Draft id')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Always allow' })).toBeNull();

    fireEvent.click(within(card).getByRole('button', { name: 'Allow' }));
    expect(decideToolApproval).toHaveBeenCalledWith('call-1', 'approved');
    fireEvent.click(within(card).getByRole('button', { name: 'Deny' }));
    expect(decideToolApproval).toHaveBeenCalledWith('call-1', 'rejected');
  });

  it('treats an approval with no review as one that cannot be undone', () => {
    controller.current = session({
      state: live,
      toolApprovals: [
        {
          callId: 'call-2',
          name: 'write_file',
          summary: 'Write notes.md',
          input: null,
          deciding: false,
        },
      ],
    });
    renderSurface();

    const card = screen.getByTestId('voice-tool-approval');
    expect(card).toHaveTextContent(
      'This tool can change or delete data, and you may not be able to undo it.',
    );
    expect(card).not.toHaveTextContent(/risk/i);
  });

  it('shows an image a tool returned in place, and other files as links', () => {
    controller.current = session({
      state: live,
      toolOutcomes: [
        {
          callId: 'call-3',
          label: 'Running code',
          output: 'Saved chart.png',
          isError: false,
          files: [
            { name: 'chart.png', uri: '/api/files/file_1', mimeType: 'image/png' },
            { name: 'data.csv', uri: '/api/files/file_2', mimeType: 'text/csv' },
          ],
        },
      ],
    });
    renderSurface();

    const image = within(screen.getByTestId('voice-tool-image')).getByRole('img', {
      name: 'chart.png',
    });
    expect(image).toHaveAttribute('src', '/api/files/file_1');
    expect(screen.getByRole('link', { name: 'Open data.csv' })).toHaveAttribute(
      'href',
      '/api/files/file_2',
    );
  });
});

describe('VoiceModeSurface model note', () => {
  const [picked, inUse] = getModels({ modelTypes: ['chat'] })
    .filter((model) => !isAutoModeModelId(model.id))
    .slice(0, 2);
  const callOnVoiceModel = () => {
    controller.current = session({
      state: { ...INITIAL_VOICE_SESSION_STATE, status: VOICE_SESSION_STATUS.listening },
    });
  };

  afterEach(() => {
    useVoiceSessionStore.setState({ backendModel: null });
  });

  it('says which model the call runs on when the picked one cannot take it', () => {
    useModelStore.setState({ selectedModelId: picked!.id });
    useVoiceSessionStore.setState({ backendModel: inUse!.id });
    callOnVoiceModel();
    renderSurface();

    expect(screen.getByTestId('voice-backend-note')).toHaveTextContent(
      `This call runs on ${inUse!.name}. ${picked!.name} answers typed turns.`,
    );
  });

  it('stays silent when the call runs on the model that was picked', () => {
    useModelStore.setState({ selectedModelId: picked!.id });
    useVoiceSessionStore.setState({ backendModel: picked!.id });
    callOnVoiceModel();
    renderSurface();

    expect(screen.queryByTestId('voice-backend-note')).toBeNull();
  });
});

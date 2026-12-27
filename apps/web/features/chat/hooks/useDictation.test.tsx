import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  TEAM_SEAT_PLAN_TIERS,
  type BillingPlanTier,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@agiworkforce/types');

vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getRoutingSlotModel: () => 'catalog-voice-transcription-model',
}));

const toastMocks = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn(), success: vi.fn() }));
type SonnerModule = typeof import('sonner');
vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<SonnerModule>()),
  toast: toastMocks,
}));

vi.mock('@/lib/identity/useSessionSnapshot', () => ({
  useSessionSnapshot: () => () => ({
    userId: 'user-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'session-token',
  }),
}));

import { RECORDING_LIMIT_MESSAGE, useDictation } from './use-dictation';
import { clearCsrfToken } from '@/lib/client/csrf';
import {
  DICTATION_RECORDING_LIMIT_BYTES,
  useVoiceInputStore,
  _resetRuntimeRefs,
} from '@features/chat/stores/voice-input-store';
import { DICTATION_STATUS } from '@features/chat/lib/dictation-machine';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { ACCOUNT_COVERED_ATTRIBUTE } from '@shared/lib/account-cover';

const TRANSCRIPT = 'ship the dictation bar';

class MockMediaRecorder {
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  start = vi.fn(() => {
    this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) });
  });
  stop = vi.fn(() => {
    this.onstop?.();
  });

  static isTypeSupported(): boolean {
    return true;
  }
}

let currentRecorder: MockMediaRecorder;

function RecorderCtor(this: MockMediaRecorder) {
  return currentRecorder;
}
(RecorderCtor as unknown as { isTypeSupported: () => boolean }).isTypeSupported =
  MockMediaRecorder.isTypeSupported;

function grantMicrophone() {
  const stream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    writable: true,
    configurable: true,
  });
  return stream;
}

function denyMicrophone() {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')),
    },
    writable: true,
    configurable: true,
  });
}

const CSRF_ENDPOINT = '/api/csrf';

function stubFetch(transcribe: () => unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === CSRF_ENDPOINT) {
        return {
          ok: true,
          json: async () => ({ token: 'csrf-token-fixture', expiresIn: 3_600_000 }),
        };
      }
      return transcribe();
    }),
  );
}

function transcribes(text: string) {
  stubFetch(() => ({ ok: true, json: async () => ({ text }), text: async () => '' }));
}

function mount() {
  const onInsert = vi.fn();
  const onSend = vi.fn();
  const view = renderHook(() =>
    useDictation({ scope: 'composer-a', isAvailable: () => true, onInsert, onSend }),
  );
  return { ...view, onInsert, onSend };
}

describe('useDictation', () => {
  it('keeps the idle announcement empty through strict mode setup replay', () => {
    const { result } = renderHook(
      () =>
        useDictation({
          scope: 'empty-composer',
          isAvailable: () => true,
          onInsert: vi.fn(),
          onSend: vi.fn(),
        }),
      { reactStrictMode: true },
    );
    expect(result.current.status).toBe(DICTATION_STATUS.idle);
    expect(result.current.announcement).toBe('');
    expect(useVoiceInputStore.getState().mode).toBe('idle');
  });

  beforeEach(() => {
    useSettingsStore.setState({ dictationEnabled: true });
    useBillingStore.setState({ disabledFeatures: [], subscription: null });
    _resetRuntimeRefs();
    clearCsrfToken();
    useVoiceInputStore.setState({
      mode: 'idle',
      transcript: '',
      error: null,
      language: 'en-US',
      captureStream: null,
      canRetryTranscription: false,
      allowanceRefusal: null,
      recordingLimitReached: false,
    });
    currentRecorder = new MockMediaRecorder();
    Object.defineProperty(window, 'MediaRecorder', {
      value: RecorderCtor,
      writable: true,
      configurable: true,
    });
    grantMicrophone();
    transcribes(TRANSCRIPT);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('closes the microphone when the account is covered, and keeps what was said', async () => {
    const { result, onInsert, onSend } = mount();
    await act(async () => result.current.start());
    expect(currentRecorder.stop).not.toHaveBeenCalled();

    document.documentElement.setAttribute(ACCOUNT_COVERED_ATTRIBUTE, '');
    try {
      await waitFor(() => expect(onInsert).toHaveBeenCalledWith(TRANSCRIPT, expect.anything()));
      expect(currentRecorder.stop).toHaveBeenCalledOnce();
      expect(onSend).not.toHaveBeenCalled();
    } finally {
      document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
    }
  });

  it('drops an in-flight transcript when its destination changes', async () => {
    let resolveText!: (body: unknown) => void;
    let began!: () => void;
    const requested = new Promise<void>((resolve) => {
      began = resolve;
    });
    stubFetch(() => ({
      ok: true,
      json: () => {
        began();
        return new Promise((resolve) => {
          resolveText = resolve;
        });
      },
    }));
    const onInsert = vi.fn();
    const view = renderHook(
      ({ scope }) =>
        useDictation({
          scope,
          isAvailable: () => true,
          onInsert,
          onSend: vi.fn(),
        }),
      { initialProps: { scope: 'conversation-a' } },
    );
    await act(async () => {
      view.result.current.start();
    });
    await act(async () => {
      view.result.current.stop();
      await requested;
    });
    view.rerender({ scope: 'conversation-b' });
    await act(async () => {
      resolveText({ text: 'old conversation speech' });
    });
    expect(onInsert).not.toHaveBeenCalled();
    expect(useVoiceInputStore.getState().transcript).toBe('');
  });

  it('uses current draft callbacks without changing the original send intent', async () => {
    let resolveText!: (body: unknown) => void;
    let began!: () => void;
    const requested = new Promise<void>((resolve) => {
      began = resolve;
    });
    stubFetch(() => ({
      ok: true,
      json: () => {
        began();
        return new Promise((resolve) => {
          resolveText = resolve;
        });
      },
    }));
    const sent: string[] = [];
    const view = renderHook(
      ({ draft }) =>
        useDictation({
          scope: 'conversation-a',
          isAvailable: () => true,
          onInsert: vi.fn(),
          onSend: (text) => {
            sent.push(`${draft} ${text}`);
          },
        }),
      { initialProps: { draft: 'before' } },
    );
    await act(async () => {
      view.result.current.start();
    });
    await act(async () => {
      view.result.current.send();
      await requested;
    });
    view.rerender({ draft: 'typed while transcribing' });
    await act(async () => {
      resolveText({ text: 'speech' });
    });
    expect(sent).toEqual(['typed while transcribing speech']);
  });

  it('is idle and inactive before the microphone is pressed', () => {
    const { result } = mount();
    expect(result.current.status).toBe(DICTATION_STATUS.idle);
    expect(result.current.isActive).toBe(false);
  });

  it('does not request capture when dictation is disabled, including retry', () => {
    useSettingsStore.setState({ dictationEnabled: false });
    const { result } = mount();
    act(() => {
      result.current.start();
      result.current.retry();
    });
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(result.current.isActive).toBe(false);
  });

  it('refuses to record while the server holds dictation off, and says so', () => {
    useBillingStore.setState({ disabledFeatures: [{ capability: 'dictation', reason: null }] });
    const { result } = mount();

    act(() => result.current.start());

    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(result.current.status).toBe(DICTATION_STATUS.error);
    expect(result.current.error).toBe(
      'Dictation is temporarily switched off while we investigate a problem with it.',
    );
  });

  it('names the reason when the switch closes only this version', () => {
    useBillingStore.setState({
      disabledFeatures: [
        { capability: 'dictation', reason: 'Recordings from this version arrive silent.' },
      ],
    });
    const { result } = mount();

    act(() => result.current.start());

    expect(result.current.error).toBe(
      'Dictation is switched off for this version. Recordings from this version arrive silent.',
    );
  });

  it('records normally when another capability is switched off', async () => {
    useBillingStore.setState({ disabledFeatures: [{ capability: 'screen_share', reason: null }] });
    const { result } = mount();

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe(DICTATION_STATUS.recording);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
  });

  it('releases a pending microphone grant after dictation is disabled', async () => {
    let grant!: (stream: MediaStream) => void;
    const pending = new Promise<MediaStream>((resolve) => {
      grant = resolve;
    });
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValue(pending);
    const stop = vi.fn();
    const { result } = mount();
    act(() => result.current.start());
    act(() => useSettingsStore.setState({ dictationEnabled: false }));
    await act(async () => {
      grant({ getTracks: () => [{ stop }] } as unknown as MediaStream);
      await pending;
    });
    expect(stop).toHaveBeenCalledOnce();
    expect(currentRecorder.start).not.toHaveBeenCalled();
    expect(useVoiceInputStore.getState().captureStream).toBeNull();
    expect(result.current.isActive).toBe(false);
  });

  it('says it is waiting while the microphone has not answered, and that nothing was recorded on cancel', async () => {
    const pending = new Promise<MediaStream>(() => undefined);
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValue(pending);
    const { result } = mount();
    act(() => result.current.start());

    expect(result.current.status).toBe(DICTATION_STATUS.recording);
    expect(result.current.waitingForMicrophone).toBe(true);
    expect(result.current.announcement).toBe('Waiting for the microphone');
    expect(result.current.announcement).not.toContain('Recording started');

    act(() => result.current.cancel());
    expect(result.current.announcement).toContain('Nothing was recorded');
  });

  it('records once capture starts and announces it', async () => {
    const { result } = mount();

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe(DICTATION_STATUS.recording);
    expect(result.current.isActive).toBe(true);
    expect(result.current.announcement).toContain('Recording started');
    expect(result.current.waitingForMicrophone).toBe(false);
    expect(useVoiceInputStore.getState().captureStream).not.toBeNull();
  });

  it('discards a running recording on interrupt, releases the microphone and says why', async () => {
    const { result, onInsert } = mount();
    await act(async () => {
      result.current.start();
    });
    expect(useVoiceInputStore.getState().captureStream).not.toBeNull();

    act(() => result.current.interrupt('Recording stopped when the window closed.'));

    expect(result.current.status).toBe(DICTATION_STATUS.error);
    expect(result.current.error).toBe('Recording stopped when the window closed.');
    expect(useVoiceInputStore.getState().captureStream).toBeNull();
    expect(currentRecorder.stop).toHaveBeenCalled();

    act(() => result.current.stop());
    await act(async () => {
      await Promise.resolve();
    });
    expect(onInsert).not.toHaveBeenCalled();
    expect(useVoiceInputStore.getState().transcript).toBe('');
  });

  it('ignores an interrupt when nothing is recording', () => {
    const { result } = mount();
    act(() => result.current.interrupt('Recording stopped.'));
    expect(result.current.status).toBe(DICTATION_STATUS.idle);
    expect(result.current.error).toBeNull();
  });

  it('starts a fresh recording when retry follows an interrupt', async () => {
    const { result } = mount();
    await act(async () => {
      result.current.start();
    });
    act(() => result.current.interrupt('Recording stopped.'));
    await act(async () => {
      result.current.retry();
    });
    expect(result.current.status).toBe(DICTATION_STATUS.recording);
    expect(result.current.error).toBeNull();
  });

  it('hands the transcript to the field on stop and returns to idle', async () => {
    const { result, onInsert, onSend } = mount();

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      result.current.stop();
    });

    await waitFor(() =>
      expect(onInsert).toHaveBeenCalledWith(
        TRANSCRIPT,
        expect.objectContaining({ isCurrent: expect.any(Function) }),
      ),
    );
    expect(onSend).not.toHaveBeenCalled();
    expect(result.current.status).toBe(DICTATION_STATUS.idle);
  });

  it('stops at the request limit by itself, transcribes what was said and says why', async () => {
    const { result, onInsert, onSend } = mount();

    await act(async () => {
      result.current.start();
    });
    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.recording));

    await act(async () => {
      currentRecorder.ondataavailable?.({
        data: new Blob([new Uint8Array(DICTATION_RECORDING_LIMIT_BYTES)], { type: 'audio/webm' }),
      });
    });

    await waitFor(() =>
      expect(onInsert).toHaveBeenCalledWith(
        TRANSCRIPT,
        expect.objectContaining({ isCurrent: expect.any(Function) }),
      ),
    );
    expect(currentRecorder.stop).toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(toastMocks.info).toHaveBeenCalledWith(RECORDING_LIMIT_MESSAGE);
    expect(result.current.status).toBe(DICTATION_STATUS.idle);
  });

  it('hands the transcript to the send path on send', async () => {
    const { result, onInsert, onSend } = mount();

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      result.current.send();
    });

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith(
        TRANSCRIPT,
        expect.objectContaining({ isCurrent: expect.any(Function) }),
      ),
    );
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('surfaces a denied microphone as an inline error', async () => {
    denyMicrophone();
    const { result } = mount();

    await act(async () => {
      result.current.start();
    });

    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.error));
    expect(result.current.error).toContain('denied');
    expect(result.current.isActive).toBe(true);
    // The strip shows the error; no stale "waiting" line stays in the live region.
    expect(result.current.announcement).toBe('');
  });

  it('surfaces a transcription failure as an inline error and keeps nothing', async () => {
    const { result, onInsert } = mount();

    await act(async () => {
      result.current.start();
    });
    stubFetch(() => ({ ok: false, status: 500 }));
    await act(async () => {
      result.current.stop();
    });

    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.error));
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('reports an empty transcript rather than inserting nothing', async () => {
    const { result, onInsert } = mount();

    await act(async () => {
      result.current.start();
    });
    transcribes('   ');
    await act(async () => {
      result.current.stop();
    });

    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.error));
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('cancels without delivering anything and releases the microphone', async () => {
    const { result, onInsert, onSend } = mount();

    await act(async () => {
      result.current.start();
    });
    act(() => {
      result.current.cancel();
    });

    expect(result.current.status).toBe(DICTATION_STATUS.cancelled);
    expect(result.current.isActive).toBe(false);
    expect(onInsert).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(useVoiceInputStore.getState().captureStream).toBeNull();
    expect(result.current.announcement).toContain('discarded');
  });

  it('restarts capture from the error state on retry', async () => {
    denyMicrophone();
    const { result } = mount();

    await act(async () => {
      result.current.start();
    });
    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.error));

    grantMicrophone();
    await act(async () => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.recording));
    expect(result.current.error).toBeNull();
  });

  it('ignores a transcript that lands after the run was cancelled', async () => {
    const { result, onInsert } = mount();

    await act(async () => {
      result.current.start();
    });
    act(() => {
      result.current.stop();
      result.current.cancel();
    });

    await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.cancelled));
    expect(onInsert).not.toHaveBeenCalled();
  });

  describe('a refused recording', () => {
    const lowestPaidTier = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];
    const topSelfServeTier = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.at(-1)!;

    function subscribe(tier: BillingPlanTier) {
      useBillingStore.setState({
        subscription: {
          tier,
          display_name: tier,
          status: 'active',
          current_period_end: null,
          plan_name: tier,
        },
      });
    }

    async function refuse(status: number, code?: string) {
      const view = mount();
      await act(async () => {
        view.result.current.start();
      });
      stubFetch(() => ({
        ok: false,
        status,
        json: async () => (code ? { error: { code } } : {}),
      }));
      await act(async () => {
        view.result.current.stop();
      });
      await waitFor(() => expect(view.result.current.status).toBe(DICTATION_STATUS.error));
      return view;
    }

    it('offers an upgrade when a free account has used its voice minutes', async () => {
      const { result, onInsert } = await refuse(429, 'voice_minutes_monthly_limit_reached');

      expect(result.current.usageLimited).toBe('upgradable');
      expect(result.current.error).toBe('This month’s voice minutes are used up. Type instead.');
      expect(onInsert).not.toHaveBeenCalled();
    });

    it('offers an upgrade when a lower paid plan reaches its usage limit', async () => {
      subscribe(lowestPaidTier);
      const { result } = await refuse(429, 'rolling_five_hour_limit_reached');

      expect(result.current.usageLimited).toBe('upgradable');
    });

    it.each([
      ['the top self-serve plan', topSelfServeTier],
      ['a team plan', TEAM_SEAT_PLAN_TIERS.standard],
    ])('offers no upgrade on %s, where no higher plan exists', async (_label, tier) => {
      subscribe(tier);
      const { result } = await refuse(429, 'rolling_weekly_limit_reached');

      expect(result.current.usageLimited).toBe('not_upgradable');
      expect(result.current.error).toBe(
        'You’ve reached your usage limit. Type instead, or try again later.',
      );
    });

    it('offers no upgrade when the organization spend cap refuses the recording', async () => {
      subscribe(lowestPaidTier);
      const { result } = await refuse(402, 'organization_spend_cap_reached');

      expect(result.current.usageLimited).toBe('not_upgradable');
      expect(result.current.error).toBe(
        'Your organization has reached its usage limit. Type instead.',
      );
    });

    it('reports no limit for a passing failure, so it stays retryable', async () => {
      const { result } = await refuse(503);

      expect(result.current.usageLimited).toBeNull();
      expect(useVoiceInputStore.getState().canRetryTranscription).toBe(true);
    });

    it('records afresh rather than resending when retry follows a spent limit', async () => {
      const { result } = await refuse(429, 'voice_minutes_monthly_limit_reached');
      transcribes(TRANSCRIPT);

      await act(async () => {
        result.current.retry();
      });

      await waitFor(() => expect(result.current.status).toBe(DICTATION_STATUS.recording));
      expect(result.current.usageLimited).toBeNull();
      expect(result.current.error).toBeNull();
    });
  });
});

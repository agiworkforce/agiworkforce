import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const withdrawGrant = vi.fn();
const revokePermission = vi.fn();
const stopComputerUseHelper = vi.fn();
const setClipboardAside = vi.fn(async () => undefined);
const restoreClipboard = vi.fn(async () => undefined);
const getPermissionState = vi.fn((capability: string) => {
  void capability;
  return 'denied';
});

vi.mock('electron', () => ({
  Notification: { isSupported: () => false },
  app: { focus: vi.fn(), hide: vi.fn() },
  globalShortcut: { register: vi.fn(() => true), unregister: vi.fn() },
  powerMonitor: { getSystemIdleTime: vi.fn(() => 0) },
  screen: { getCursorScreenPoint: vi.fn(() => ({ x: 0, y: 0 })) },
}));
vi.mock('../settingsStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPreferences: () => ({ computerUseEnabled: true }),
  saveSettings: vi.fn(),
}));
vi.mock('../runtime/computerUseService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  computerUseSupport: () => ({ supported: true }),
  forgetLastFrame: vi.fn(),
  restoreClipboard,
  setClipboardAside,
  stopComputerUseHelper,
}));
vi.mock('../runtime/desktopTelemetryService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordDesktopEvent: vi.fn(),
}));
vi.mock('../runtime/permissionManager', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPermissionState,
  revokePermission,
  withdrawGrant,
}));
vi.mock('../runtime/systemPermissions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listForAccessibility: vi.fn(),
  systemPermissionStatus: vi.fn(() => 'granted'),
}));

const electron = await import('electron');
const {
  closeScreenToAgents,
  computerUsePhase,
  configureComputerUse,
  confirmScreenStepStillWanted,
  enterScreenStep,
  finishComputerUse,
  handBackComputerUse,
  holdScreenWhileAsking,
  stopComputerUse,
  takeOverComputerUse,
} = await import('../runtime/computerUseSession');

beforeEach(() => {
  vi.clearAllMocks();
  getPermissionState.mockImplementation(() => 'denied');
});

describe('the clipboard while a run is active', () => {
  afterEach(() => {
    handBackComputerUse();
    finishComputerUse(null);
  });

  it('a menu paste finds an empty clipboard without the grant, and the clipboard comes back on pause and at the end', async () => {
    getPermissionState.mockImplementation((capability) =>
      capability === 'computer.use' ? 'granted' : 'prompt',
    );

    await enterScreenStep(null, 'computer_click');
    expect(setClipboardAside).toHaveBeenCalledOnce();
    expect(restoreClipboard).not.toHaveBeenCalled();

    takeOverComputerUse();
    expect(restoreClipboard).toHaveBeenCalledOnce();

    handBackComputerUse();
    await enterScreenStep(null, 'computer_screenshot');
    expect(setClipboardAside).toHaveBeenCalledTimes(2);

    stopComputerUseHelper.mockClear();
    finishComputerUse(null);
    expect(stopComputerUseHelper).toHaveBeenCalledOnce();
  });

  it('leaves the clipboard in place while the grant stands, and gives it back once it is granted mid-run', async () => {
    await enterScreenStep(null, 'computer_click');
    expect(setClipboardAside).toHaveBeenCalledOnce();

    getPermissionState.mockImplementation(() => 'granted');
    await enterScreenStep(null, 'computer_click');
    expect(restoreClipboard).toHaveBeenCalledOnce();
    expect(setClipboardAside).toHaveBeenCalledOnce();
  });

  it('runs no step when the clipboard cannot be set aside', async () => {
    setClipboardAside.mockRejectedValueOnce(new Error('could not be set aside'));

    await expect(enterScreenStep(null, 'computer_click')).rejects.toThrow('could not be set aside');
  });
});

describe('stopping computer use', () => {
  it('withdraws the grant so the next step cannot simply restart it', () => {
    stopComputerUse();

    expect(withdrawGrant).toHaveBeenCalledWith('computer.use', { kind: 'global' });
    expect(stopComputerUseHelper).toHaveBeenCalledOnce();
  });

  // A refusal is the user's answer. Stopping takes access away; clearing a no
  // would let whatever asked raise the same prompt until it was allowed.
  it('never clears a refusal, so stopping cannot bring the prompt back', () => {
    const onChange = vi.fn();
    configureComputerUse({ onChange, onNotificationClick: vi.fn(), onResumeOwed: vi.fn() });

    stopComputerUse();

    expect(revokePermission).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe('a question about the run while it works', () => {
  const stopKeyHeld = (): boolean => {
    const { register, unregister } = electron.globalShortcut;
    const last = (calls: number[]): number => calls.at(-1) ?? 0;
    return (
      last(vi.mocked(register).mock.invocationCallOrder) >
      last(vi.mocked(unregister).mock.invocationCallOrder)
    );
  };
  /** The state of a step once everything that could settle it has run. */
  const watch = (step: Promise<unknown>) => {
    const seen = { state: 'waiting' };
    step.then(
      () => (seen.state = 'admitted'),
      (error: Error) => (seen.state = error.message),
    );
    return seen;
  };
  const openQuestion = (
    onConfirm: () => void = () => undefined,
    window: BrowserWindow | null = null,
  ) => {
    let answer = (_confirmed: boolean): void => undefined;
    const closed = holdScreenWhileAsking(window, async () => {
      const confirmed = await new Promise<boolean>((resolve) => (answer = resolve));
      if (confirmed) onConfirm();
      return confirmed;
    });
    return {
      answer: async (confirmed: boolean) => {
        await vi.advanceTimersByTimeAsync(0);
        answer(confirmed);
        await vi.advanceTimersByTimeAsync(300);
        await closed;
        await vi.advanceTimersByTimeAsync(0);
      },
    };
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    finishComputerUse(null);
    await enterScreenStep(null, 'computer_click');
  });
  afterEach(() => {
    handBackComputerUse();
    finishComputerUse(null);
    vi.useRealTimers();
  });

  it('lets no step through until it is answered, and Cancel keeps the run and its stop key', async () => {
    const question = openQuestion();
    const click = watch(enterScreenStep(null, 'computer_click'));
    const look = watch(enterScreenStep(null, 'computer_screenshot'));
    const approved = watch(confirmScreenStepStillWanted('computer_type'));

    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect([click.state, look.state, approved.state]).toEqual(['waiting', 'waiting', 'waiting']);
    expect(stopKeyHeld()).toBe(false);
    expect(computerUsePhase()).toBe('active');

    await question.answer(false);
    expect(computerUsePhase()).toBe('active');
    expect(stopKeyHeld()).toBe(true);
    expect(look.state).toBe('admitted');
    expect(click.state).toContain('Take a fresh screenshot');
    expect(approved.state).toContain('Take a fresh screenshot');
    await expect(enterScreenStep(null, 'computer_click')).resolves.toBeUndefined();
  });

  it('keeps waiting steps out when the answer takes the screen back or ends the run', async () => {
    const question = openQuestion(takeOverComputerUse);
    const look = watch(enterScreenStep(null, 'computer_screenshot'));
    await question.answer(true);
    expect(computerUsePhase()).toBe('paused');
    expect(look.state).toBe('waiting');
    expect(stopKeyHeld()).toBe(false);

    finishComputerUse(null);
    stopComputerUse();
    await vi.advanceTimersByTimeAsync(0);
    expect(look.state).toContain('stopped computer use');
  });

  it('waits for the last of two questions, also when the screen is handed back between them', async () => {
    const first = openQuestion();
    const second = openQuestion();
    const look = watch(enterScreenStep(null, 'computer_screenshot'));
    await second.answer(false);
    takeOverComputerUse();
    handBackComputerUse();
    await vi.advanceTimersByTimeAsync(0);
    expect(look.state).toBe('waiting');
    expect(stopKeyHeld()).toBe(false);
    await first.answer(false);
    expect(look.state).toBe('admitted');
  });

  it('starts no run behind the question either', async () => {
    finishComputerUse(null);
    const question = openQuestion();
    const look = watch(enterScreenStep(null, 'computer_screenshot'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(computerUsePhase()).toBe('idle');
    await question.answer(false);
    expect(look.state).toBe('admitted');
    expect(computerUsePhase()).toBe('active');
  });

  it('gives a step that waited to start a run the same yes, whatever a second question gets', async () => {
    finishComputerUse(null);
    const quit = openQuestion();
    const other = openQuestion();
    const look = watch(enterScreenStep(null, 'computer_screenshot'));
    await quit.answer(true);
    expect(look.state).toContain('stopped computer use');
    await other.answer(false);
    expect(computerUsePhase()).toBe('idle');
  });

  it('lets no step start while the app closes, and lets them again when it does not', async () => {
    finishComputerUse(null);
    const giveUp = closeScreenToAgents();
    await expect(enterScreenStep(null, 'computer_screenshot')).rejects.toThrow(/chose to close/);
    expect(computerUsePhase()).toBe('idle');
    giveUp();
    await expect(enterScreenStep(null, 'computer_screenshot')).resolves.toBeUndefined();
  });

  it('tells a step that waited too long about the question, not to ask for the screen back', async () => {
    const question = openQuestion();
    const look = watch(enterScreenStep(null, 'computer_screenshot'));
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(look.state).toContain('answer a question');
    expect(look.state).not.toContain('hand control back');
    await question.answer(false);
  });

  describe('asked in a window nobody can see', () => {
    const calls: string[] = [];
    const window = {
      isDestroyed: () => false,
      isFocused: () => calls.includes('show'),
      isMinimized: () => true,
      restore: () => calls.push('restore'),
      show: () => calls.push('show'),
    } as unknown as BrowserWindow;
    beforeEach(() => {
      calls.length = 0;
      vi.mocked(electron.app.focus).mockImplementation(() => void calls.push('focus'));
      vi.mocked(electron.app.hide).mockImplementation(() => void calls.push('hide'));
    });

    it('brings it to the front first, and Cancel gives the agent its app back before a step', async () => {
      const question = holdScreenWhileAsking(window, async () => {
        calls.push('ask');
        return false;
      });
      const look = enterScreenStep(null, 'computer_screenshot').then(() => calls.push('step'));
      await vi.advanceTimersByTimeAsync(300);
      await Promise.all([question, look]);
      const giveBack = process.platform === 'darwin' ? ['hide'] : [];
      expect(calls).toEqual(['restore', 'show', 'focus', 'ask', ...giveBack, 'step']);
    });

    it.each([
      ['after a yes', true, true],
      ['when no run goes on behind it', false, false],
    ])('leaves it there %s', async (_name, confirmed, active) => {
      if (!active) finishComputerUse(null);
      const question = openQuestion(takeOverComputerUse, window);
      await question.answer(confirmed);
      expect(calls).toEqual(['restore', 'show', 'focus']);
    });
  });
});

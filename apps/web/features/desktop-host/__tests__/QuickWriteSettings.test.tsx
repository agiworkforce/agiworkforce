import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  MAX_QUICK_WRITE_WORDS,
  MAX_QUICK_WRITE_WORD_LENGTH,
  QUICK_WRITE_CHORD_CHOICES,
  QUICK_WRITE_OFF,
  describeQuickWriteChord,
  normalizeQuickWritePreferences,
  type HostPreferences,
  type HostPreferencesState,
  type HostQuickWriteSettings,
  type QuickWriteContextRule,
  type QuickWritePreferences,
  type QuickWriteStatus,
} from '@agiworkforce/local-runtime-contract';
import { SettingsSectionNavigationProvider } from '@/features/settings/components/SettingsSectionLink';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { DesktopSettingsSection } from '../components/DesktopSettingsSection';

const LISTENING: QuickWriteStatus = {
  state: 'listening',
  deviceSpeech: 'ready',
  keySeen: true,
  systemDictationKeys: [],
};
const UNTRIED: QuickWriteStatus = { ...LISTENING, keySeen: false };
const REFUSAL = 'The setting could not be saved on this computer, so it was not changed.';
const [DICTATE_KEY] = QUICK_WRITE_CHORD_CHOICES.dictate as [string];
const RULES: QuickWriteContextRule[] = [
  { kind: 'app', subject: 'com.example.notes', label: 'Example Notes', allow: true },
  { kind: 'site', subject: 'mail.example.com', label: 'mail.example.com', allow: false },
];

function model(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    displayName: `Name of ${id}`,
    developer: 'fixture',
    developerLabel: 'Fixture Labs',
    admitted: true,
    temporarilyUnavailable: false,
    availability: 'live',
    requiresEnvironment: null,
    ...overrides,
  };
}

function answerCatalogue(models: unknown[], status = 200) {
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify({ models, count: 0 }), { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

interface Shell {
  enabled?: boolean;
  quickWrite?: Partial<QuickWritePreferences>;
  status?: QuickWriteStatus;
  settings?: Partial<HostQuickWriteSettings> | null;
  opensSystemSettings?: boolean;
}

function installShell({
  enabled = true,
  quickWrite = {},
  status = LISTENING,
  settings,
  opensSystemSettings = true,
}: Shell = {}) {
  const state: HostPreferencesState = {
    preferences: {
      launchAtLogin: false,
      quickAskShortcut: '',
      screenshotShortcut: '',
      windowShotShortcut: '',
      voiceShortcut: '',
      showInMenuBar: true,
      cliPath: '',
      sessionCompletionAlerts: 'background',
      sessionApprovalAlerts: true,
      quickWriteEnabled: enabled,
      quickWrite: { ...DEFAULT_QUICK_WRITE_PREFERENCES, ...quickWrite },
    },
    shortcutStatus: {},
  };
  const writePreferences = vi.fn(async (patch: Partial<HostPreferences>) => {
    state.preferences = {
      ...state.preferences,
      ...patch,
      ...(patch.quickWrite ? { quickWrite: normalizeQuickWritePreferences(patch.quickWrite) } : {}),
    };
    return { ...state } as HostPreferencesState;
  });
  // The neighbouring sections ask the runtime too; unanswered, they stay quiet.
  const invokeRuntime = vi.fn((command: string) =>
    command === 'system_permission_open'
      ? Promise.resolve({ ok: true, value: opensSystemSettings })
      : new Promise<never>(() => undefined),
  );
  const readStatus = vi.fn(async () => status);
  const bridge = {
    status: readStatus,
    applications: vi.fn(async () => [
      { bundleId: 'com.example.notes', name: 'Example Notes' },
      { bundleId: 'com.example.draw', name: 'Example Draw' },
      { bundleId: 'com.example.terminal', name: 'Example Terminal' },
    ]),
    builtInExclusions: vi.fn(async () => [
      { bundleId: 'com.example.terminal', name: 'Example Terminal' },
      { bundleId: 'com.example.passwords', name: 'Example Passwords' },
    ]),
    history: vi.fn(async () => []),
    deleteRecord: vi.fn(async () => undefined),
    clearHistory: vi.fn(async () => undefined),
    exportHistory: vi.fn(async () => ({ saved: true })),
    installDeviceSpeech: vi.fn(async () => undefined),
    ...settings,
  };
  Object.assign(window, {
    agiHost: {
      platform: 'electron-darwin',
      shell: 'electron',
      appVersion: '1.2.0',
      readPreferences: vi.fn(async () => ({ ...state })),
      writePreferences,
      invokeRuntime,
      onRuntimeEvent: vi.fn(() => () => undefined),
      onHostCommand: vi.fn(() => () => undefined),
      ...(settings === null ? {} : { quickWrite: bridge }),
    },
  });
  const written = () => writePreferences.mock.lastCall?.[0].quickWrite;
  return { state, writePreferences, invokeRuntime, bridge, readStatus, written };
}

async function openMore() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Show more Quick Write settings' }),
  );
}

const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');

beforeEach(() => {
  scrollIntoView.mockImplementation(() => undefined);
  answerCatalogue([model('fixture-writer'), model('fixture-other')]);
  useVoiceInputStore.setState({ language: 'en-US' });
});

afterEach(() => {
  Reflect.deleteProperty(window, 'agiHost');
  vi.unstubAllGlobals();
});

describe('Quick Write in the desktop settings', () => {
  it('shows nothing in a shell without Quick Write', async () => {
    installShell({ settings: null });
    render(<DesktopSettingsSection />);

    await waitFor(() => expect(screen.getByLabelText('Menu bar')).toBeEnabled());
    expect(screen.queryByRole('region', { name: 'Quick Write' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Write anywhere')).not.toBeInTheDocument();
  });

  it('shows only the switch while it is off, and asks the shell nothing about keys', async () => {
    const { writePreferences, bridge } = installShell({ enabled: false });
    render(<DesktopSettingsSection />);

    const toggle = await screen.findByRole('switch', { name: 'Write anywhere' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(screen.queryByLabelText('Dictate key')).not.toBeInTheDocument();
    expect(bridge.status).not.toHaveBeenCalled();

    await userEvent.click(toggle);
    expect(writePreferences).toHaveBeenCalledWith({ quickWriteEnabled: true });
    expect(await screen.findByLabelText('Dictate key')).toBeInTheDocument();
    await waitFor(() => expect(bridge.status).toHaveBeenCalledWith('en-US'));
  });

  it('offers each key with the names the contract gives them, and Off', async () => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);

    const select = await screen.findByRole('combobox', { name: 'Dictate key' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([...QUICK_WRITE_CHORD_CHOICES.dictate.map(describeQuickWriteChord), 'Off']);
    expect(select).toHaveValue(DICTATE_KEY);

    await userEvent.selectOptions(select, 'Off');
    expect(written()).toEqual({
      ...DEFAULT_QUICK_WRITE_PREFERENCES,
      chords: { ...DEFAULT_QUICK_WRITE_PREFERENCES.chords, dictate: QUICK_WRITE_OFF },
    });
    await waitFor(() => expect(select).toHaveValue(QUICK_WRITE_OFF));
  });

  it.each([
    ['Speak key', 'speak'],
    ['Type key', 'type'],
  ] as const)('writes the %s', async (label, mode) => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);

    const next = QUICK_WRITE_CHORD_CHOICES[mode][1] as string;
    await userEvent.selectOptions(await screen.findByLabelText(label), next);
    expect(written()?.chords[mode]).toBe(next);
  });

  it('says a key is taken beside its row and does not send it', async () => {
    const { writePreferences } = installShell({
      quickWrite: {
        chords: { ...DEFAULT_QUICK_WRITE_PREFERENCES.chords, dictate: 'right-control' },
      },
    });
    render(<DesktopSettingsSection />);

    const select = await screen.findByLabelText('Type key');
    await userEvent.selectOptions(select, 'right-control');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Right Control is already the key for Dictate.',
    );
    expect(select).toHaveValue(DEFAULT_QUICK_WRITE_PREFERENCES.chords.type);
    expect(writePreferences).not.toHaveBeenCalled();

    await userEvent.selectOptions(select, 'right-shift');
    await waitFor(() => expect(select).toHaveValue('right-shift'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['Tap twice to keep listening', 'handsFree', false],
    ['Clean up dictation', 'cleanUp', false],
    ['Show words as you speak', 'showWords', false],
  ] as const)('writes %s', async (label, key, next) => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);

    const toggle = await screen.findByRole('switch', { name: label });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(written()?.[key]).toBe(next);
    await waitFor(() => expect(toggle).not.toBeChecked());
  });

  it('turns Show words off, with the reason, when this Mac cannot recognize the language', async () => {
    installShell({ status: { ...LISTENING, deviceSpeech: 'unavailable' } });
    render(<DesktopSettingsSection />);

    const toggle = await screen.findByRole('switch', { name: 'Show words as you speak' });
    await waitFor(() => expect(toggle).toBeDisabled());
    expect(toggle).not.toBeChecked();
    expect(screen.getByText('This Mac cannot recognize your dictation language.')).toBeVisible();
  });

  it('cannot keep listening by taps while Dictate has no key', async () => {
    installShell({
      quickWrite: {
        chords: { ...DEFAULT_QUICK_WRITE_PREFERENCES.chords, dictate: QUICK_WRITE_OFF },
      },
    });
    render(<DesktopSettingsSection />);
    expect(
      await screen.findByRole('switch', { name: 'Tap twice to keep listening' }),
    ).toBeDisabled();
  });

  it('says that macOS uses the Globe key too, only when that key is chosen', async () => {
    installShell();
    render(<DesktopSettingsSection />);
    const select = await screen.findByLabelText('Dictate key');
    expect(screen.queryByText(/set the Globe key to Do Nothing/u)).not.toBeInTheDocument();
    await userEvent.selectOptions(select, 'fn');
    expect(await screen.findByText(/set the Globe key to Do Nothing/u)).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows why the shell refused a change, in the Quick Write group', async () => {
    const { writePreferences, state } = installShell();
    writePreferences.mockResolvedValueOnce({ ...state, refusal: REFUSAL });
    render(<DesktopSettingsSection />);

    const toggle = await screen.findByRole('switch', { name: 'Clean up dictation' });
    await userEvent.click(toggle);

    const group = screen.getByRole('region', { name: 'Quick Write' });
    const alert = await within(group).findByRole('alert');
    expect(alert).toHaveTextContent(REFUSAL);
    expect(scrollIntoView.mock.contexts).toContain(alert);
    expect(toggle).toBeChecked();
  });

  it('shows why turning it on was refused, and that a failed write was not saved', async () => {
    const { writePreferences, state } = installShell({ enabled: false });
    writePreferences.mockResolvedValueOnce({ ...state, refusal: REFUSAL });
    writePreferences.mockRejectedValueOnce(new Error(''));
    render(<DesktopSettingsSection />);

    const toggle = await screen.findByRole('switch', { name: 'Write anywhere' });
    await waitFor(() => expect(toggle).toBeEnabled());
    await userEvent.click(toggle);
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSAL);
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('That setting was not saved.'),
    );
    expect(toggle).not.toBeChecked();
  });

  it('keeps an answer the shell saved while the page was open', async () => {
    const { state, written } = installShell();
    render(<DesktopSettingsSection />);
    const toggle = await screen.findByRole('switch', { name: 'Clean up dictation' });

    state.preferences = {
      ...state.preferences,
      quickWrite: { ...DEFAULT_QUICK_WRITE_PREFERENCES, contextRules: RULES },
    };
    await userEvent.click(toggle);

    expect(written()).toMatchObject({ cleanUp: false, contextRules: RULES });
  });

  it('works from the keyboard', async () => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);

    const toggle = await screen.findByRole('switch', { name: 'Clean up dictation' });
    toggle.focus();
    await userEvent.keyboard(' ');
    expect(written()?.cleanUp).toBe(false);

    const more = screen.getByRole('button', { name: 'Show more Quick Write settings' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    more.focus();
    await userEvent.keyboard('{Enter}');
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(more).toHaveAccessibleName('Hide more Quick Write settings');
    expect(screen.getByLabelText('Recognize speech')).toBeInTheDocument();
  });
});

describe('what is wrong with the listener', () => {
  it('says nothing while it is listening', async () => {
    const { bridge } = installShell();
    render(<DesktopSettingsSection />);

    await waitFor(() => expect(bridge.status).toHaveBeenCalled());
    expect(screen.queryByText('macOS does not allow it yet')).not.toBeInTheDocument();
    expect(screen.queryByText('Quick Write is not listening')).not.toBeInTheDocument();
  });

  it('opens Accessibility from the row that says it is off, and reads again on focus', async () => {
    const { invokeRuntime, readStatus } = installShell({
      status: { ...UNTRIED, state: 'no-accessibility' },
    });
    render(<DesktopSettingsSection />);

    expect(await screen.findByText('macOS does not allow it yet')).toBeVisible();
    expect(
      screen.getByText(
        /in System Settings, Privacy & Security, Accessibility\. macOS 27\.3 also needs System & App Protection Override for all apps\./u,
      ),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: /Open System Settings for Accessibility, for Quick/u }),
    );
    expect(invokeRuntime).toHaveBeenCalledWith('system_permission_open', {
      permission: 'accessibility',
    });

    readStatus.mockResolvedValue(LISTENING);
    window.dispatchEvent(new Event('focus'));
    await waitFor(() =>
      expect(screen.queryByText('macOS does not allow it yet')).not.toBeInTheDocument(),
    );
  });

  it('says when System Settings could not be opened', async () => {
    installShell({
      status: { ...UNTRIED, state: 'no-accessibility' },
      opensSystemSettings: false,
    });
    render(<DesktopSettingsSection />);

    await userEvent.click(
      await screen.findByRole('button', { name: /Open System Settings for Accessibility, for Q/u }),
    );
    expect(await screen.findByText('System Settings could not be opened.')).toBeVisible();
  });

  it('offers to try again when the listener failed or could not be read', async () => {
    const { readStatus } = installShell({ status: { ...UNTRIED, state: 'failed' } });
    render(<DesktopSettingsSection />);

    expect(await screen.findByText('Quick Write is not listening')).toBeVisible();
    readStatus.mockRejectedValueOnce(new Error('gone'));
    const retry = screen.getByRole('button', { name: /^Try again: start listening/u });
    await userEvent.click(retry);
    expect(screen.getByText('Quick Write is not listening')).toBeVisible();

    readStatus.mockResolvedValue(LISTENING);
    await userEvent.click(retry);
    await waitFor(() =>
      expect(screen.queryByText('Quick Write is not listening')).not.toBeInTheDocument(),
    );
  });
});

describe('a key that was not held yet', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks to try it, and stops asking the shell once the key works', async () => {
    const { readStatus } = installShell({ status: UNTRIED });
    render(<DesktopSettingsSection />);
    expect(
      await screen.findByText(
        `Hold ${describeQuickWriteChord(DICTATE_KEY)}. This line goes away when the key works.`,
      ),
    ).toBeVisible();

    readStatus.mockResolvedValue(LISTENING);
    await vi.advanceTimersByTimeAsync(1_600);
    await waitFor(() => expect(screen.queryByText('Try it now')).not.toBeInTheDocument());
    const reads = readStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(readStatus).toHaveBeenCalledTimes(reads);
  });

  it('says when two taps of the key also start the dictation of macOS', async () => {
    installShell({ status: { ...LISTENING, systemDictationKeys: ['right-command'] } });
    render(<DesktopSettingsSection />);
    expect(await screen.findByText(/macOS starts its own dictation with two taps/u)).toBeVisible();
  });

  it.each([
    ['another key does', { systemDictationKeys: ['right-control' as const] }, true],
    ['taps are off', { systemDictationKeys: ['right-command' as const] }, false],
  ])('says nothing about the dictation of macOS when %s', async (_when, status, handsFree) => {
    installShell({ status: { ...LISTENING, ...status }, quickWrite: { handsFree } });
    render(<DesktopSettingsSection />);
    await screen.findByLabelText('Dictate key');
    expect(screen.queryByText(/macOS starts its own dictation/u)).not.toBeInTheDocument();
  });

  it('does not ask to try a key that is off', async () => {
    const { readStatus } = installShell({
      status: UNTRIED,
      quickWrite: {
        chords: { ...DEFAULT_QUICK_WRITE_PREFERENCES.chords, dictate: QUICK_WRITE_OFF },
      },
    });
    render(<DesktopSettingsSection />);
    await screen.findByLabelText('Dictate key');
    await vi.advanceTimersByTimeAsync(1_600);
    expect(readStatus.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByText('Try it now')).not.toBeInTheDocument();
  });

  it.each(['the pane closes', 'Quick Write is turned off'])(
    'stops asking the shell when %s',
    async (how) => {
      const { readStatus } = installShell({ status: UNTRIED });
      const { unmount } = render(<DesktopSettingsSection />);
      await screen.findByText('Try it now');
      const first = readStatus.mock.calls.length;
      await vi.advanceTimersByTimeAsync(3_100);
      expect(readStatus.mock.calls.length).toBeGreaterThanOrEqual(first + 2);

      if (how === 'the pane closes') unmount();
      else {
        screen.getByRole('switch', { name: 'Write anywhere' }).click();
        await waitFor(() => expect(screen.queryByLabelText('Dictate key')).not.toBeInTheDocument());
      }
      const reads = readStatus.mock.calls.length;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(readStatus).toHaveBeenCalledTimes(reads);
    },
  );
});

describe('words to recognize', () => {
  const field = () => screen.findByRole('textbox', { name: 'Word or name to recognize' });

  it('adds a name of several words with Return, newest last in what is saved', async () => {
    const { written } = installShell({ quickWrite: { words: ['Example'] } });
    render(<DesktopSettingsSection />);

    await userEvent.type(await field(), '  Ada   Lovelace {Enter}');
    expect(written()?.words).toEqual(['Example', 'Ada Lovelace']);
    await waitFor(async () => expect(await field()).toHaveValue(''));
    const saved = screen.getByRole('list', { name: 'Saved words' });
    expect(
      within(saved)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Ada Lovelace', 'Example']);
  });

  it.each([
    ['a word it has, in any case', ['Example'], 'EXAMPLE', 'Example is already in the list.'],
    [
      'a word that is too long',
      [],
      'x'.repeat(MAX_QUICK_WRITE_WORD_LENGTH + 1),
      `Use up to ${MAX_QUICK_WRITE_WORD_LENGTH} characters.`,
    ],
    [
      'one word too many',
      Array.from({ length: MAX_QUICK_WRITE_WORDS }, (_, index) => `word${index}`),
      'another',
      `The list is full at ${MAX_QUICK_WRITE_WORDS} words. Remove one to add another.`,
    ],
  ])('refuses %s, with the reason', async (_case, words, typed, reason) => {
    const { writePreferences } = installShell({ quickWrite: { words } });
    render(<DesktopSettingsSection />);

    const input = await field();
    await userEvent.click(input);
    await userEvent.paste(typed);
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByRole('alert')).toHaveTextContent(reason);
    expect(input).toHaveAccessibleDescription(reason);
    expect(input).toBeInvalid();
    expect(writePreferences).not.toHaveBeenCalled();
  });

  it('removes a word and leaves the reader in the field', async () => {
    const { written } = installShell({ quickWrite: { words: ['Example', 'Sample'] } });
    render(<DesktopSettingsSection />);

    await userEvent.click(await screen.findByRole('button', { name: 'Remove Example' }));
    expect(written()?.words).toEqual(['Sample']);
    expect(await field()).toHaveFocus();
  });

  it('keeps what was typed when the shell refuses it', async () => {
    const { writePreferences, state } = installShell();
    writePreferences.mockResolvedValueOnce({ ...state, refusal: REFUSAL });
    render(<DesktopSettingsSection />);

    await userEvent.type(await field(), 'Example{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSAL);
    expect(await field()).toHaveValue('Example');
  });
});

describe('the model', () => {
  it('offers Default and the models this person may use, and writes the choice', async () => {
    answerCatalogue([
      model('fixture-writer'),
      model('fixture-locked', { admitted: false }),
      model('fixture-down', { temporarilyUnavailable: true }),
      model('fixture-soon', { availability: 'coming_soon' }),
    ]);
    const { written } = installShell();
    render(<DesktopSettingsSection />);
    await openMore();

    const select = await screen.findByRole('combobox', { name: 'Model' });
    await within(select).findByRole('option', { name: 'Name of fixture-writer' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Default', 'Name of fixture-writer']);

    await userEvent.selectOptions(select, 'fixture-writer');
    expect(written()?.model).toBe('fixture-writer');
    await waitFor(() => expect(select).toHaveValue('fixture-writer'));
    await userEvent.selectOptions(select, 'Default');
    expect(written()?.model).toBe('');
  });

  it('shows a saved model that is gone as unavailable, with Default offered', async () => {
    const { written } = installShell({ quickWrite: { model: 'fixture-gone' } });
    render(<DesktopSettingsSection />);
    await openMore();

    expect(
      await screen.findByText(/^The saved model is not available to you now\./u),
    ).toBeVisible();
    const select = screen.getByRole('combobox', { name: 'Model' });
    expect(select).toHaveDisplayValue('The saved model (unavailable)');
    await userEvent.selectOptions(select, 'Default');
    expect(written()?.model).toBe('');
  });

  it('says the list could not be loaded, keeps the choice and loads again', async () => {
    answerCatalogue([], 500);
    installShell({ quickWrite: { model: 'fixture-writer' } });
    render(<DesktopSettingsSection />);
    await openMore();

    expect(await screen.findByText('The model list could not be loaded.')).toBeVisible();
    expect(screen.getByLabelText('Model')).toHaveValue('fixture-writer');
    expect(screen.queryByText(/is not available to you now/u)).not.toBeInTheDocument();

    answerCatalogue([model('fixture-writer')]);
    await userEvent.click(screen.getByRole('button', { name: 'Try again: model list' }));
    expect(
      await screen.findByRole('option', { name: 'Name of fixture-writer' }),
    ).toBeInTheDocument();
  });

  it('asks for the catalogue only once More is open', async () => {
    const fetchMock = answerCatalogue([]);
    installShell();
    render(<DesktopSettingsSection />);
    await screen.findByLabelText('Dictate key');
    expect(fetchMock).not.toHaveBeenCalled();
    await openMore();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  });
});

describe('reading windows', () => {
  it('writes Ask or Never', async () => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);
    await openMore();

    const select = screen.getByRole('combobox', { name: 'Read the window for context' });
    expect(select).toHaveDisplayValue('Ask for each app and site');
    await userEvent.selectOptions(select, 'Never');
    expect(written()?.windowText).toBe('never');
  });

  it('removes an answer or turns it into Never, and never offers Always', async () => {
    const { written } = installShell({ quickWrite: { contextRules: RULES } });
    render(<DesktopSettingsSection />);
    await openMore();
    await userEvent.click(
      screen.getByRole('button', { name: 'Manage answers about reading windows' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Reading windows' });
    expect(within(dialog).getByText('App, always read')).toBeVisible();
    expect(within(dialog).getByText('Site, never read')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: /always/iu })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('button', { name: /^Change to Never/u })).toHaveLength(1);

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Change to Never: Example Notes' }),
    );
    expect(written()?.contextRules).toEqual([{ ...RULES[0], allow: false }, RULES[1]]);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove: mail.example.com' }));
    expect(written()?.contextRules).toEqual([{ ...RULES[0], allow: false }]);
    await waitFor(() =>
      expect(within(dialog).queryByText('mail.example.com')).not.toBeInTheDocument(),
    );
  });

  it('says when no answer is saved, and shows a refusal in the dialog', async () => {
    const { writePreferences, state } = installShell({ quickWrite: { contextRules: [RULES[0]!] } });
    render(<DesktopSettingsSection />);
    await openMore();
    await userEvent.click(
      screen.getByRole('button', { name: 'Manage answers about reading windows' }),
    );
    const dialog = await screen.findByRole('dialog');

    writePreferences.mockResolvedValueOnce({ ...state, refusal: REFUSAL });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove: Example Notes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(REFUSAL);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove: Example Notes' }));
    expect(await within(dialog).findByText(/^None yet\./u)).toBeVisible();
  });
});

describe('speech', () => {
  it('writes where speech is recognized', async () => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);
    await openMore();

    const select = screen.getByRole('combobox', { name: 'Recognize speech' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Automatic', 'On this Mac only', 'AGI Cloud']);
    await userEvent.selectOptions(select, 'On this Mac only');
    expect(written()?.engine).toBe('device');
    expect(screen.queryByRole('button', { name: 'Download' })).not.toBeInTheDocument();
  });

  it('downloads speech, says while it does, and asks the shell again', async () => {
    let finish = () => {};
    const { bridge, readStatus } = installShell({
      status: { ...LISTENING, deviceSpeech: 'downloadable' },
      settings: {
        installDeviceSpeech: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
      },
    });
    render(<DesktopSettingsSection />);
    await openMore();

    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    expect(bridge.installDeviceSpeech).toHaveBeenCalledWith('en-US');
    expect(screen.getByRole('button', { name: 'Downloading…' })).toBeDisabled();

    readStatus.mockResolvedValue(LISTENING);
    finish();
    await waitFor(() => expect(screen.queryByText('Speech on this Mac')).not.toBeInTheDocument());
  });

  it('says when the download failed, and offers it again', async () => {
    installShell({
      status: { ...LISTENING, deviceSpeech: 'downloadable' },
      quickWrite: { engine: 'device' },
      settings: { installDeviceSpeech: vi.fn(async () => Promise.reject(new Error(''))) },
    });
    render(<DesktopSettingsSection />);
    await openMore();

    expect(
      await screen.findByText('Download speech for your dictation language first.'),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The download did not finish.');
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled();
  });

  it('keeps a download going, and its failure, while More is hidden', async () => {
    let fail: (cause: Error) => void = () => undefined;
    const { bridge } = installShell({
      status: { ...LISTENING, deviceSpeech: 'downloadable' },
      settings: {
        installDeviceSpeech: vi.fn(() => new Promise<void>((_resolve, reject) => (fail = reject))),
      },
    });
    render(<DesktopSettingsSection />);
    const hide = () =>
      userEvent.click(screen.getByRole('button', { name: 'Hide more Quick Write settings' }));
    await openMore();
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));

    await hide();
    await openMore();
    expect(screen.getByRole('button', { name: 'Downloading…' })).toBeDisabled();
    expect(bridge.installDeviceSpeech).toHaveBeenCalledOnce();

    await hide();
    fail(new Error(''));
    await openMore();
    expect(await screen.findByText('The download did not finish.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled();
  });

  it('shows a download that was already running, and follows it to its end', async () => {
    const { bridge, readStatus } = installShell({
      status: { ...LISTENING, deviceSpeech: 'downloading' },
    });
    render(<DesktopSettingsSection />);
    await openMore();
    expect(await screen.findByRole('button', { name: 'Downloading…' })).toBeDisabled();
    expect(bridge.installDeviceSpeech).not.toHaveBeenCalled();

    readStatus.mockResolvedValue(LISTENING);
    await waitFor(() => expect(screen.queryByText('Speech on this Mac')).not.toBeInTheDocument(), {
      timeout: 3_000,
    });
  });

  it('leads to Voice for the language and microphone', async () => {
    installShell();
    const onNavigate = vi.fn();
    render(
      <SettingsSectionNavigationProvider onNavigate={onNavigate}>
        <DesktopSettingsSection />
      </SettingsSectionNavigationProvider>,
    );
    await openMore();
    await userEvent.click(screen.getByRole('button', { name: 'Open Voice' }));
    expect(onNavigate).toHaveBeenCalledWith('voice');
  });
});

describe('the rest of More', () => {
  it.each([
    ['Mute other audio while you speak', 'muteOthers', true],
    ['Keep a list of requests', 'keepHistory', false],
  ] as const)('writes %s', async (label, key, next) => {
    const { written } = installShell();
    render(<DesktopSettingsSection />);
    await openMore();

    await userEvent.click(screen.getByRole('switch', { name: label }));
    expect(written()?.[key]).toBe(next);
  });

  it('adds an app from the search and removes it, with the built-in ones fixed', async () => {
    const { written } = installShell({
      quickWrite: { excludedApps: [{ bundleId: 'com.example.notes', name: 'Example Notes' }] },
    });
    render(<DesktopSettingsSection />);
    await openMore();

    const group = screen.getByRole('region', { name: 'Apps Quick Write never types into' });
    expect(await within(group).findByText('Example Terminal, Example Passwords')).toBeVisible();
    expect(within(group).getAllByRole('button', { name: /^Remove/u })).toHaveLength(1);

    await userEvent.click(within(group).getByRole('button', { name: 'Add app' }));
    const search = await screen.findByRole('combobox', { name: 'Search apps' });
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(
      expect.arrayContaining(['Example Draw']),
    );
    const installed = screen.getByRole('listbox', { name: 'Installed apps' });
    expect(within(installed).queryByText('Example Notes')).not.toBeInTheDocument();
    expect(within(installed).queryByText('Example Terminal')).not.toBeInTheDocument();
    await userEvent.type(search, 'draw{Enter}');

    await waitFor(() =>
      expect(written()?.excludedApps).toEqual([
        { bundleId: 'com.example.notes', name: 'Example Notes' },
        { bundleId: 'com.example.draw', name: 'Example Draw' },
      ]),
    );
    await userEvent.click(
      await within(group).findByRole('button', { name: 'Remove: Example Notes' }),
    );
    expect(written()?.excludedApps).toEqual([
      { bundleId: 'com.example.draw', name: 'Example Draw' },
    ]);
  });

  it('says when the shell kept no room for another app', async () => {
    const { writePreferences, state } = installShell();
    writePreferences.mockResolvedValueOnce({ ...state });
    render(<DesktopSettingsSection />);
    await openMore();

    await userEvent.click(screen.getByRole('button', { name: 'Add app' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Example Draw' }));
    expect(
      await screen.findByText('That app was not added, because the list is full.'),
    ).toBeInTheDocument();
  });

  it('says when the built-in apps could not be read', async () => {
    installShell({
      settings: { builtInExclusions: vi.fn(async () => Promise.reject(new Error('gone'))) },
    });
    render(<DesktopSettingsSection />);
    await openMore();
    expect(await screen.findByText(/^The built-in list could not be read\./u)).toBeVisible();
  });
});

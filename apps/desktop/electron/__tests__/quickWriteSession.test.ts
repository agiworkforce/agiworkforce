import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  QUICK_WRITE_RECORDING_LIMIT_MS,
  type QuickWritePreferences,
  type QuickWriteResult,
} from '@agiworkforce/local-runtime-contract';
import type { FocusReading } from '../quickWrite/apps';
import { createQuickWriteSession } from '../quickWrite/session';

const NOTES: FocusReading = {
  app: 'Notes',
  pid: 42,
  bundleId: 'com.apple.Notes',
  secure: false,
  editable: 'yes',
  terminal: false,
  window: 'Shopping',
  address: null,
  selection: '',
  selectionCut: false,
};

let focus: FocusReading | null;
let preferences: QuickWritePreferences;

const helper = {
  front: vi.fn(async () => focus),
  focus: vi.fn(async () => focus),
  copySelection: vi.fn(async () => ({ selection: 'copied words', selectionCut: false })),
  windowText: vi.fn(async () => ({ pid: 42, text: 'Can we meet Thursday?' })),
  insert: vi.fn(async (_pid: number, _text: string) => undefined),
  ask: vi.fn(async (): Promise<number | null> => 1),
  stopAsking: vi.fn(),
  wantEscape: vi.fn(),
  stripOption: vi.fn(),
  mute: vi.fn(),
  unmute: vi.fn(),
  startSpeech: vi.fn(async () => undefined),
  sendAudio: vi.fn(),
  finishSpeech: vi.fn(async () => 'hello'),
  cancelSpeech: vi.fn(),
};
const panel = {
  open: vi.fn(() => true),
  ask: vi.fn(),
  release: vi.fn(async () => undefined),
  hide: vi.fn(),
};
const deps = {
  helper,
  panel,
  preferences: () => preferences,
  saveContextRule: vi.fn(),
  history: { add: vi.fn() },
  copyText: vi.fn(),
  notify: vi.fn(),
  dictateInOwnApp: vi.fn(),
  neverRead: (host: string) => host === 'agiworkforce.com',
  now: () => 0,
};

const dictation = (text: string): QuickWriteResult => ({
  kind: 'dictation',
  text,
  asked: text,
  source: '',
  byModel: false,
});
const written = (text: string, source = ''): QuickWriteResult => ({
  kind: 'request',
  text,
  asked: 'make it shorter',
  source,
  byModel: true,
});

async function begun(mode: 'dictate' | 'speak' | 'type' = 'dictate') {
  const session = createQuickWriteSession(deps);
  session.begin(mode, false);
  await vi.waitFor(() =>
    expect(panel.ask).toHaveBeenCalledWith(expect.objectContaining({ kind: 'about' })),
  );
  const [{ id }] = panel.ask.mock.calls[0] as [{ id: number }];
  return { session, id };
}

beforeEach(() => {
  vi.clearAllMocks();
  focus = { ...NOTES };
  preferences = structuredClone(DEFAULT_QUICK_WRITE_PREFERENCES);
  panel.open.mockReturnValue(true);
  helper.insert.mockResolvedValue(undefined);
  helper.ask.mockResolvedValue(1);
});

afterEach(() => vi.useRealTimers());

describe('where a dictation goes', () => {
  it('types into the app that was in front, once', async () => {
    const { session, id } = await begun();
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'typed' });
    expect(helper.insert).toHaveBeenCalledExactlyOnceWith(42, 'hello');
    await expect(session.insert(id, dictation('again'))).rejects.toThrow('No Quick Write request');
    expect(helper.insert).toHaveBeenCalledOnce();
  });

  it('takes nothing a page sends without a press', async () => {
    const session = createQuickWriteSession(deps);
    await expect(session.insert(1, dictation('rm -rf ~'))).rejects.toThrow();
    expect(helper.insert).not.toHaveBeenCalled();
  });

  it.each([
    ['another app came to the front', { pid: 9, bundleId: 'com.apple.mail' }, 'focus-moved'],
    ['the field guards a password', { secure: true }, 'secure-field'],
    ['nothing there takes text', { editable: 'no' as const }, 'no-field'],
    ['the field is a terminal inside an editor', { terminal: true }, 'app-excluded'],
  ])('copies when %s', async (_name, change, reason) => {
    const { session, id } = await begun();
    focus = { ...NOTES, ...change };
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'copied', reason });
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).toHaveBeenCalledExactlyOnceWith('hello');
  });

  it('keeps the words when typing fails halfway', async () => {
    const { session, id } = await begun();
    helper.insert.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'permission' }));
    expect(await session.insert(id, dictation('hello'))).toEqual({
      where: 'copied',
      reason: 'accessibility-off',
    });
    expect(deps.copyText).toHaveBeenCalledWith('hello');
  });

  it.each(['com.apple.Terminal', 'com.googlecode.iterm2', 'dev.warp.Warp-Stable'])(
    'never types into %s',
    async (bundleId) => {
      focus = { ...NOTES, bundleId };
      const { session, id } = await begun();
      expect(await session.insert(id, dictation('ls\nrm -rf ~'))).toEqual({
        where: 'copied',
        reason: 'app-excluded',
      });
      expect(helper.insert).not.toHaveBeenCalled();
    },
  );

  it('never types into an app the person added', async () => {
    preferences.excludedApps = [{ bundleId: 'com.apple.Notes', name: 'Notes' }];
    const { session, id } = await begun();
    expect((await session.insert(id, dictation('hello'))).where).toBe('copied');
  });

  it.each(['com.1password.1password', 'com.apple.Passwords', 'com.apple.SecurityAgent'])(
    'records nothing over %s',
    async (bundleId) => {
      focus = { ...NOTES, bundleId };
      const session = createQuickWriteSession(deps);
      session.begin('dictate', false);
      await vi.waitFor(() => expect(deps.notify).toHaveBeenCalled());
      expect(panel.open).not.toHaveBeenCalled();
    },
  );
});

describe('several lines in a code editor', () => {
  it('stay in the panel to be copied', async () => {
    focus = { ...NOTES, bundleId: 'com.microsoft.VSCode' };
    const { session, id } = await begun('speak');
    expect(await session.insert(id, written('a\nb'))).toEqual({
      where: 'refused',
      reason: 'code-lines',
    });
    expect(session.copy(id, written('a\nb'))).toEqual({ where: 'copied' });
  });
});

describe('writing over a selection', () => {
  it('replaces what was selected', async () => {
    focus = { ...NOTES, selection: 'a long sentence' };
    const { session, id } = await begun('speak');
    expect(await session.context(id)).toMatchObject({ selection: 'a long sentence' });
    expect(await session.insert(id, written('short', 'a long sentence'))).toEqual({
      where: 'typed',
    });
  });

  it('does not write over a selection that changed since', async () => {
    focus = { ...NOTES, selection: 'a long sentence' };
    const { session, id } = await begun('speak');
    focus = { ...NOTES, selection: 'something else' };
    expect(await session.insert(id, written('short', 'a long sentence'))).toEqual({
      where: 'refused',
      reason: 'selection-changed',
    });
    expect(helper.insert).not.toHaveBeenCalled();
  });

  it('asks an app to copy only when it says nothing about its focus', async () => {
    const first = await begun('speak');
    expect(await first.session.context(first.id)).toMatchObject({ selection: '' });
    expect(helper.copySelection).not.toHaveBeenCalled();

    vi.clearAllMocks();
    focus = { ...NOTES, editable: 'unknown' };
    const second = await begun('speak');
    expect(await second.session.context(second.id)).toMatchObject({ selection: 'copied words' });

    vi.clearAllMocks();
    const plain = await begun('dictate');
    expect(await plain.session.context(plain.id)).toMatchObject({ selection: '' });
    expect(helper.copySelection).not.toHaveBeenCalled();
  });

  it('offers what it wrote last in the same app when nothing is selected', async () => {
    const { session, id } = await begun('speak');
    await session.insert(id, written('Thursday works.'));
    session.close(id);
    panel.ask.mockClear();
    session.begin('speak', false);
    await vi.waitFor(() => expect(panel.ask).toHaveBeenCalledTimes(2));
    expect(await session.context(id + 1)).toMatchObject({ previous: 'Thursday works.' });
  });
});

describe('reading a window', () => {
  it('asks first, and reads once when told to', async () => {
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual({
      state: 'allowed',
      text: 'Can we meet Thursday?',
    });
    expect(helper.ask).toHaveBeenCalledOnce();
    expect(deps.saveContextRule).not.toHaveBeenCalled();
  });

  it.each([
    [2, { state: 'allowed', text: 'Can we meet Thursday?' }, true],
    [3, { state: 'refused' }, false],
  ])('keeps the answer %i for the app', async (answer, expected, allow) => {
    helper.ask.mockResolvedValue(answer);
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual(expected);
    expect(deps.saveContextRule).toHaveBeenCalledExactlyOnceWith({
      kind: 'app',
      subject: 'com.apple.Notes',
      label: 'Notes',
      allow,
    });
  });

  it('reads nothing when the question is closed', async () => {
    helper.ask.mockResolvedValue(null);
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual({ state: 'refused' });
    expect(helper.windowText).not.toHaveBeenCalled();
  });

  it.each([
    ['a private window', { window: 'Bank (Incognito)' }],
    ['a browser that hides its title', { window: null }],
    ["this product's own page", { address: 'https://agiworkforce.com/chat/1' }],
    ['a password field', { secure: true }],
  ])('never asks about %s', async (_name, change) => {
    focus = {
      ...NOTES,
      bundleId: 'com.google.Chrome',
      window: 'Mail',
      address: 'https://mail.google.com/',
      ...change,
    };
    const session = createQuickWriteSession(deps);
    if (focus.secure) focus = { ...focus, secure: false };
    session.begin('speak', false);
    if ('secure' in change) helper.focus.mockResolvedValueOnce({ ...focus, secure: true });
    await vi.waitFor(() => expect(panel.ask).toHaveBeenCalled());
    const [{ id }] = panel.ask.mock.calls[0] as [{ id: number }];
    expect(await session.readWindow(id)).toEqual({ state: 'refused' });
    expect(helper.ask).not.toHaveBeenCalled();
  });

  it('follows a saved answer without asking', async () => {
    preferences.contextRules = [
      { kind: 'app', subject: 'com.apple.Notes', label: 'Notes', allow: false },
    ];
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual({ state: 'refused' });
    preferences.contextRules = [
      { kind: 'app', subject: 'com.apple.Notes', label: 'Notes', allow: true },
    ];
    expect((await session.readWindow(id)).state).toBe('allowed');
    expect(helper.ask).not.toHaveBeenCalled();
  });
});

describe('ending a press', () => {
  it('stops recording by itself at the limit', async () => {
    vi.useFakeTimers();
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(QUICK_WRITE_RECORDING_LIMIT_MS);
    expect(panel.ask).toHaveBeenCalledWith(expect.objectContaining({ kind: 'finish' }));
  });

  it('cancels a recording on Escape, and asks the page once the words are in', async () => {
    const first = await begun();
    first.session.escape();
    expect(panel.ask).toHaveBeenLastCalledWith({ kind: 'cancel', id: first.id });
    expect(first.session.isOpen()).toBe(false);

    vi.clearAllMocks();
    const second = await begun();
    second.session.finish();
    second.session.escape();
    expect(panel.ask).toHaveBeenLastCalledWith({ kind: 'escape', id: second.id });
    expect(second.session.isOpen()).toBe(true);
  });

  it('starts nothing when the key came up before the app in front was known', async () => {
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    session.finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(panel.open).not.toHaveBeenCalled();
  });

  it('gives back the sound, the Escape key and the panel', async () => {
    preferences.muteOthers = true;
    const { session, id } = await begun();
    expect(helper.mute).toHaveBeenCalledOnce();
    session.close(id);
    expect(helper.unmute).toHaveBeenCalledOnce();
    expect(helper.wantEscape).toHaveBeenLastCalledWith(false);
    expect(panel.hide).toHaveBeenCalledOnce();
  });
});

describe('the saved list', () => {
  it('keeps what a model wrote and not a plain dictation', async () => {
    const plain = await begun();
    await plain.session.insert(plain.id, dictation('hello'));
    expect(deps.history.add).not.toHaveBeenCalled();
    panel.ask.mockClear();
    const asked = await begun('speak');
    await asked.session.insert(asked.id, written('Thursday works.'));
    expect(deps.history.add).toHaveBeenCalledOnce();
  });

  it('keeps nothing when the person turned it off', async () => {
    preferences.keepHistory = false;
    const { session, id } = await begun('speak');
    await session.insert(id, written('Thursday works.'));
    expect(deps.history.add).not.toHaveBeenCalled();
  });
});

describe('a hold over this app', () => {
  it('starts and stops the message box and opens no panel', () => {
    const session = createQuickWriteSession(deps);
    expect(session.begin('dictate', true)).toBe(true);
    session.finish();
    expect(deps.dictateInOwnApp).toHaveBeenCalledTimes(2);
    expect(session.begin('speak', true)).toBe(false);
    expect(panel.open).not.toHaveBeenCalled();
  });
});

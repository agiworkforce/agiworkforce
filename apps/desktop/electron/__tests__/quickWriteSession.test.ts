import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  QUICK_WRITE_LIMIT_WARNING_MS,
  QUICK_WRITE_RECORDING_LIMIT_MS,
  type QuickWriteMode,
  type QuickWritePanelRequest,
  type QuickWritePhase,
  type QuickWritePreferences,
  type QuickWriteResult,
} from '@agiworkforce/local-runtime-contract';
import type { FocusReading } from '../quickWrite/apps';
import { createQuickWriteSession, type QuickWriteSession } from '../quickWrite/session';

const NOTES: FocusReading = {
  app: 'Notes',
  pid: 42,
  bundleId: 'com.apple.Notes',
  secure: false,
  editable: 'yes',
  terminal: false,
  browser: false,
  window: 'Shopping',
  address: null,
  selection: '',
  selectionCut: false,
  before: null,
  after: null,
};
const CHROME: FocusReading = {
  ...NOTES,
  app: 'Chrome',
  bundleId: 'com.google.Chrome',
  browser: true,
  window: 'Inbox',
  address: 'https://mail.google.com/mail/1',
};
const WINDOW_WORDS = 'Can we meet Thursday?';

let focus: FocusReading | null;
let preferences: QuickWritePreferences;
let keyboardInPanel: boolean;
let savedText: string | null;

const helper = {
  front: vi.fn(async () => focus),
  focus: vi.fn(async () => focus),
  copySelection: vi.fn(async () => ({ selection: 'copied words', selectionCut: false })),
  windowText: vi.fn(async () => ({ focus, text: WINDOW_WORDS })),
  insert: vi.fn(async (_pid: number, _text: string): Promise<void> => undefined),
  ask: vi.fn(async (): Promise<number | null> => 1),
  stopAsking: vi.fn(),
  wantEscape: vi.fn(),
  stripHeld: vi.fn(),
  mute: vi.fn(),
  unmute: vi.fn(),
  startSpeech: vi.fn(async () => undefined),
  sendAudio: vi.fn(),
  finishSpeech: vi.fn(async () => 'hello'),
  cancelSpeech: vi.fn(),
};
const panel = {
  open: vi.fn((_mode: QuickWriteMode) => true),
  ask: vi.fn((_request: QuickWritePanelRequest) => undefined),
  setLayout: vi.fn(),
  hasKeyboard: vi.fn(() => keyboardInPanel),
  release: vi.fn(async () => undefined),
  hide: vi.fn(),
};
const list = { add: vi.fn() };
const deps = {
  helper,
  panel,
  preferences: () => preferences,
  saveContextRule: vi.fn(),
  history: () => list,
  copyText: vi.fn(),
  notify: vi.fn(),
  dictateInOwnApp: vi.fn(async () => true),
  neverRead: (host: string) => host === 'agiworkforce.com',
  lastText: () => savedText,
  ended: vi.fn(),
  now: () => 0,
};

const dictation = (text: string): QuickWriteResult => ({
  kind: 'dictation',
  text,
  asked: text,
  source: '',
});
const written = (text: string, source = ''): QuickWriteResult => ({
  kind: 'request',
  text,
  asked: 'make it shorter',
  source,
});

/** The requests of one kind the page was sent, in order. */
const sent = <K extends QuickWritePanelRequest['kind']>(kind: K) =>
  panel.ask.mock.calls
    .map(([request]) => request)
    .filter(
      (request): request is Extract<QuickWritePanelRequest, { kind: K }> => request.kind === kind,
    );

/** Starts a press in a session and answers with its id once the page knows all about it. */
async function press(
  session: QuickWriteSession,
  mode: QuickWriteMode = 'dictate',
  handsFree = false,
): Promise<number> {
  const known = sent('about').length;
  expect(session.begin(mode, false, handsFree)).toBe(true);
  await vi.waitFor(() => expect(sent('about')).toHaveLength(known + 1), { interval: 1 });
  return sent('about').at(-1)?.id ?? 0;
}

async function begun(mode: QuickWriteMode = 'dictate') {
  const session = createQuickWriteSession(deps);
  return { session, id: await press(session, mode) };
}

/** A dictation whose words are being tidied, as the page reports it. */
async function tidied() {
  const { session, id } = await begun();
  session.finish();
  session.setPhase(id, 'tidying');
  return { session, id };
}

beforeEach(() => {
  vi.clearAllMocks();
  focus = { ...NOTES };
  preferences = structuredClone(DEFAULT_QUICK_WRITE_PREFERENCES);
  keyboardInPanel = false;
  savedText = null;
  panel.open.mockReturnValue(true);
  helper.insert.mockResolvedValue(undefined);
  helper.ask.mockResolvedValue(1);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  helper.front.mockReset().mockImplementation(async () => focus);
  helper.focus.mockReset().mockImplementation(async () => focus);
  helper.windowText.mockReset().mockImplementation(async () => ({ focus, text: WINDOW_WORDS }));
  helper.insert.mockReset();
  helper.ask.mockReset();
  helper.finishSpeech.mockReset().mockImplementation(async () => 'hello');
});

describe('where a dictation goes', () => {
  it('types into the app that was in front, once', async () => {
    const { session, id } = await begun();
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'typed' });
    expect(helper.insert).toHaveBeenCalledExactlyOnceWith(42, 'hello');
    await expect(session.insert(id, dictation('again'))).rejects.toThrow('No Quick Write request');
    expect(helper.insert).toHaveBeenCalledOnce();
  });

  it('types once when the page answers twice at the same moment', async () => {
    const { session, id } = await begun();
    const answers = await Promise.allSettled([
      session.insert(id, dictation('hello')),
      session.insert(id, dictation('hello')),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual(['fulfilled', 'rejected']);
    expect(helper.insert).toHaveBeenCalledOnce();
  });

  it('takes nothing a page sends without a press', async () => {
    const session = createQuickWriteSession(deps);
    await expect(session.insert(1, dictation('rm -rf ~'))).rejects.toThrow();
    expect(helper.insert).not.toHaveBeenCalled();
  });

  it('fits the words to the cursor', async () => {
    const { session, id } = await begun();
    focus = { ...NOTES, before: 'd', after: 'n' };
    await session.insert(id, dictation('hello'));
    expect(helper.insert).toHaveBeenCalledWith(42, ' hello ');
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

  it.each([
    ['answers nothing', async () => null],
    ['fails', async () => Promise.reject(new Error('slow'))],
  ])('copies and never types when the focus %s', async (_name, unreadable) => {
    const { session, id } = await begun();
    helper.focus.mockImplementation(unreadable);
    expect(await session.insert(id, dictation('hello'))).toEqual({
      where: 'copied',
      reason: 'failed',
    });
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).toHaveBeenCalledExactlyOnceWith('hello');
  });

  it('tells the page beforehand that an unreadable app only gets a copy', async () => {
    helper.focus.mockImplementation(async () => null);
    await begun();
    expect(sent('about')[0]).toMatchObject({ typesHere: false });
  });

  it('copies when the page in front is on another site than at the press', async () => {
    focus = { ...CHROME };
    const { session, id } = await begun();
    focus = { ...CHROME, address: 'https://chat.example/' };
    expect(await session.insert(id, dictation('hello'))).toEqual({
      where: 'copied',
      reason: 'focus-moved',
    });
    expect(helper.insert).not.toHaveBeenCalled();
    session.close(id);

    focus = { ...CHROME };
    const next = await press(session);
    focus = { ...CHROME, address: 'https://mail.google.com/mail/2' };
    expect(await session.insert(next, dictation('hello'))).toEqual({ where: 'typed' });
  });

  it.each([
    ['permission', 'accessibility-off'],
    ['focus-moved', 'focus-moved'],
    ['secure', 'secure-field'],
    ['terminal', 'app-excluded'],
    ['slow', 'failed'],
  ])('keeps the words when typing stops with %s', async (code, reason) => {
    const { session, id } = await begun();
    helper.insert.mockRejectedValueOnce(Object.assign(new Error('x'), { code }));
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'copied', reason });
    expect(deps.copyText).toHaveBeenCalledWith('hello');
  });

  it.each([
    'com.apple.Terminal',
    'com.googlecode.iterm2',
    'dev.warp.Warp-Stable',
    'com.apple.ScreenSharing',
  ])('never types into %s', async (bundleId) => {
    focus = { ...NOTES, bundleId };
    const { session, id } = await begun();
    expect(await session.insert(id, dictation('ls\nrm -rf ~'))).toEqual({
      where: 'copied',
      reason: 'app-excluded',
    });
    expect(helper.insert).not.toHaveBeenCalled();
  });

  it('never types into an app the person added, also when it was added during the press', async () => {
    const { session, id } = await begun();
    preferences.excludedApps = [{ bundleId: 'com.apple.Notes', name: 'Notes' }];
    expect(await session.insert(id, dictation('hello'))).toEqual({
      where: 'copied',
      reason: 'app-excluded',
    });
  });
});

describe('a start that is refused', () => {
  it.each([
    ['a password manager', { bundleId: 'com.1password.1password' }],
    ['Passwords', { bundleId: 'com.apple.Passwords' }],
    ['a sign-in prompt', { bundleId: 'com.apple.SecurityAgent' }],
    ['a field macOS guards', { secure: true }],
  ])('records nothing over %s and leaves Escape free', async (_name, change) => {
    focus = { ...NOTES, ...change };
    preferences.muteOthers = true;
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    await vi.waitFor(() => expect(deps.notify).toHaveBeenCalled());
    expect(panel.open).not.toHaveBeenCalled();
    expect(panel.ask).not.toHaveBeenCalled();
    expect(helper.wantEscape).not.toHaveBeenCalledWith(true);
    expect(helper.mute).not.toHaveBeenCalled();
    expect(session.isOpen()).toBe(false);
  });

  it('leaves Escape free when the panel cannot be opened or the app in front is unknown', async () => {
    panel.open.mockReturnValue(false);
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    await vi.waitFor(() => expect(panel.open).toHaveBeenCalled());
    panel.open.mockReturnValue(true);
    helper.front.mockRejectedValueOnce(new Error('slow'));
    session.begin('dictate', false);
    await vi.waitFor(() => expect(deps.notify).toHaveBeenCalled());
    expect(helper.wantEscape).not.toHaveBeenCalledWith(true);
    expect(helper.focus).not.toHaveBeenCalled();
    expect(session.isOpen()).toBe(false);
  });

  it('becomes a request when the second key joins before the app in front is known', async () => {
    focus = { ...NOTES, selection: 'a sentence' };
    let answer: (front: FocusReading | null) => void = () => undefined;
    helper.front.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    session.change('speak');
    answer(focus);
    await vi.waitFor(() => expect(sent('about')).toHaveLength(1), { interval: 1 });
    expect(panel.open).toHaveBeenCalledExactlyOnceWith('speak');
    expect(sent('begin')[0]).toMatchObject({ mode: 'speak' });
    expect(await session.context(1)).toMatchObject({ selection: 'a sentence' });
  });

  it('starts nothing when the key came up before the app in front was known', async () => {
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    session.finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(panel.open).not.toHaveBeenCalled();
  });

  it('still stops when the key came up before the page had started', async () => {
    let started: (took: boolean) => void = () => undefined;
    deps.dictateInOwnApp.mockImplementationOnce(
      () => new Promise((resolve) => (started = resolve)),
    );
    const session = createQuickWriteSession(deps);
    session.begin('dictate', true);
    session.finish();
    expect(deps.dictateInOwnApp).toHaveBeenCalledOnce();
    started(true);
    await vi.waitFor(() => expect(deps.dictateInOwnApp).toHaveBeenCalledTimes(2));
  });

  it('does not start a dictation by stopping one that never began', async () => {
    deps.dictateInOwnApp.mockResolvedValueOnce(false);
    const session = createQuickWriteSession(deps);
    session.begin('dictate', true);
    session.finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(deps.dictateInOwnApp).toHaveBeenCalledOnce();
  });
});

describe('several lines', () => {
  it('stay in the panel over a code editor, to be copied', async () => {
    focus = { ...NOTES, bundleId: 'com.microsoft.VSCode' };
    const { session, id } = await begun('speak');
    expect(await session.insert(id, written('a\nb'))).toEqual({
      where: 'refused',
      reason: 'code-lines',
    });
    expect(helper.insert).not.toHaveBeenCalled();
    expect(await session.copy(id, written('a\nb'))).toEqual({ where: 'copied' });
    expect(deps.copyText).toHaveBeenCalledWith('a\nb');
  });

  it('stay out of a field that says nothing about itself, where one line still goes in', async () => {
    focus = { ...NOTES, bundleId: 'com.example.app', editable: 'unknown' };
    const { session, id } = await begun();
    expect(await session.insert(id, dictation('a\nb'))).toEqual({
      where: 'refused',
      reason: 'unknown-lines',
    });
    expect(helper.insert).not.toHaveBeenCalled();
    expect(await session.insert(id, dictation('a'))).toEqual({ where: 'typed' });
  });
});

describe('writing over a selection', () => {
  it('replaces what was selected and keeps the edges of the answer', async () => {
    focus = { ...NOTES, selection: 'a long sentence', before: 'x', after: 'y' };
    const { session, id } = await begun('speak');
    expect(await session.context(id)).toMatchObject({ selection: 'a long sentence' });
    expect(await session.insert(id, written(' short\n', 'a long sentence'))).toEqual({
      where: 'typed',
    });
    expect(helper.insert).toHaveBeenCalledWith(42, ' short\n');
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

  it('never replaces a selection that was read only in part', async () => {
    focus = { ...NOTES, selection: 'the first part', selectionCut: true };
    const { session, id } = await begun('speak');
    expect(await session.context(id)).toMatchObject({ selectionCut: true });
    expect(await session.insert(id, written('short', 'the first part'))).toEqual({
      where: 'refused',
      reason: 'selection-cut',
    });
    expect(helper.insert).not.toHaveBeenCalled();
  });

  it('asks an app to copy only when it says nothing about its focus', async () => {
    const first = await begun('speak');
    expect(await first.session.context(first.id)).toMatchObject({ selection: '' });
    expect(helper.copySelection).not.toHaveBeenCalled();

    focus = { ...NOTES, editable: 'unknown' };
    const second = await begun('speak');
    expect(await second.session.context(second.id)).toMatchObject({ selection: 'copied words' });
  });

  it('takes no selection from an app that came to the front after the press', async () => {
    helper.front.mockImplementationOnce(async () => ({ ...NOTES }));
    focus = { ...NOTES, pid: 9, bundleId: 'com.apple.mail', selection: 'words in the mail' };
    const { session, id } = await begun('speak');
    expect(await session.context(id)).toMatchObject({ selection: '' });
    expect(sent('about')[0]).toMatchObject({ hasSelection: false });
  });

  it.each([
    ['an app the person excluded', 'com.example.app'],
    ['a screen of another computer', 'com.microsoft.rdc.macos'],
  ])('sends no copy keystroke to %s', async (_name, bundleId) => {
    preferences.excludedApps = [{ bundleId: 'com.example.app', name: 'Example' }];
    focus = { ...NOTES, bundleId, editable: 'unknown' };
    const { session, id } = await begun('speak');
    expect(await session.context(id)).toMatchObject({ selection: '' });
    expect(helper.copySelection).not.toHaveBeenCalled();
  });

  it('gives the page no selection for a dictation, and one once it became a request', async () => {
    focus = { ...NOTES, selection: 'private words' };
    const { session, id } = await begun('dictate');
    expect(await session.context(id)).toMatchObject({ selection: '', previous: '' });
    expect(sent('about')[0]).toMatchObject({ hasSelection: false });

    focus = { ...NOTES, editable: 'unknown' };
    const plain = await begun('dictate');
    await plain.session.context(plain.id);
    expect(helper.copySelection).not.toHaveBeenCalled();

    session.change('speak');
    expect(sent('mode')).toEqual([{ kind: 'mode', id, mode: 'speak' }]);
    expect(await session.context(id)).toMatchObject({ selection: 'private words' });
  });

  it('offers what it wrote last in the same app when nothing is selected, and in no other', async () => {
    const { session, id } = await begun('speak');
    await session.insert(id, written('Thursday works.'));
    session.close(id);
    const second = await press(session, 'speak');
    expect(await session.context(second)).toMatchObject({ previous: 'Thursday works.' });
    session.close(second);
    focus = { ...NOTES, pid: 77 };
    const third = await press(session, 'speak');
    expect(await session.context(third)).toMatchObject({ previous: '' });
  });
});

describe('reading a window', () => {
  const REFUSED = { state: 'refused' };
  const ALLOWED = { state: 'allowed', text: WINDOW_WORDS };
  const never = (subject: string) => ({
    kind: 'site' as const,
    subject,
    label: subject,
    allow: false,
  });

  it('asks first, small and with the page held still, and reads once when told to', async () => {
    const { session, id } = await begun('speak');
    let duringQuestion = true;
    helper.ask.mockImplementationOnce(async () => {
      duringQuestion = session.mayArrange(id);
      return 1;
    });
    expect(session.mayArrange(id)).toBe(true);
    expect(await session.readWindow(id)).toEqual(ALLOWED);
    expect(panel.setLayout).toHaveBeenCalledWith('bar');
    expect(duringQuestion).toBe(false);
    expect(session.mayArrange(id)).toBe(true);
    expect(deps.saveContextRule).not.toHaveBeenCalled();
  });

  it('reads one window once for a press, however often the page asks', async () => {
    const { session, id } = await begun('speak');
    const [first, second] = await Promise.all([session.readWindow(id), session.readWindow(id)]);
    expect(await session.readWindow(id)).toEqual(first);
    expect(second).toEqual(first);
    expect(helper.ask).toHaveBeenCalledOnce();
    expect(helper.windowText).toHaveBeenCalledOnce();
  });

  it('is refused to a dictation, on screen or behind the request that is', async () => {
    const { session, id } = await tidied();
    expect(await session.readWindow(id)).toEqual(REFUSED);
    const next = await press(session, 'speak');
    expect(await session.readWindow(id)).toEqual(REFUSED);
    expect(helper.ask).not.toHaveBeenCalled();
    expect(await session.readWindow(next)).toEqual(ALLOWED);
  });

  it('is refused to a request that goes on behind another one', async () => {
    const { session, id } = await begun('speak');
    session.finish();
    session.setPhase(id, 'tidying');
    await press(session, 'speak');
    expect(await session.readWindow(id)).toEqual(REFUSED);
    expect(helper.ask).not.toHaveBeenCalled();
  });

  it('does not ask again after a refusal in the same press', async () => {
    helper.ask.mockResolvedValue(0);
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual(REFUSED);
    helper.ask.mockResolvedValue(1);
    expect(await session.readWindow(id)).toEqual(REFUSED);
    expect(helper.ask).toHaveBeenCalledOnce();
    expect(helper.windowText).not.toHaveBeenCalled();
  });

  it.each([
    [2, ALLOWED, true],
    [3, REFUSED, false],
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

  it('reads nothing when the question is closed or the person never wants it', async () => {
    helper.ask.mockResolvedValue(null);
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual(REFUSED);

    preferences.windowText = 'never';
    preferences.contextRules = [
      { kind: 'app', subject: 'com.apple.Notes', label: 'Notes', allow: true },
    ];
    const other = await begun('speak');
    expect(await other.session.readWindow(other.id)).toEqual(REFUSED);
    expect(helper.windowText).not.toHaveBeenCalled();
  });

  it.each([
    ['a private window', { window: 'Bank (Incognito)' }],
    ['a browser that hides its title', { window: null }],
    ["this product's own page", { address: 'https://agiworkforce.com/chat/1' }],
    ['a password field', { secure: true }],
    ['a terminal in the page', { terminal: true }],
    ['another app', { pid: 7 }],
  ])('judges the window as it is now, not at the press: %s', async (_name, change) => {
    focus = { ...CHROME };
    const { session, id } = await begun('speak');
    focus = { ...CHROME, ...change };
    expect(await session.readWindow(id)).toEqual(REFUSED);
    expect(helper.ask).not.toHaveBeenCalled();
    expect(helper.windowText).not.toHaveBeenCalled();
  });

  it('follows the rule of the site that is in the tab now', async () => {
    preferences.contextRules = [
      { ...never('mail.google.com'), allow: true },
      never('bank.example.com'),
    ];
    focus = { ...CHROME };
    const { session, id } = await begun('speak');
    focus = { ...CHROME, address: 'https://bank.example.com/' };
    expect(await session.readWindow(id)).toEqual(REFUSED);

    focus = { ...CHROME, address: 'https://bank.example.com/' };
    const back = await begun('speak');
    focus = { ...CHROME };
    expect(await back.session.readWindow(back.id)).toEqual(ALLOWED);
    expect(helper.ask).not.toHaveBeenCalled();
  });

  it.each([
    ['moved to another page of the site', { address: 'https://mail.google.com/mail/2' }],
    ['moved to another site', { address: 'https://news.example/' }],
    ['became a private window', { window: 'Bank (Incognito)' }],
    ['gave way to another app', { pid: 7, bundleId: 'com.apple.mail', browser: false }],
    ['took on a password field', { secure: true }],
  ])('hands over nothing when the window %s while the question waited', async (_name, change) => {
    focus = { ...CHROME };
    const { session, id } = await begun('speak');
    helper.ask.mockImplementationOnce(async () => {
      focus = { ...CHROME, ...change };
      return 1;
    });
    expect(await session.readWindow(id)).toEqual(REFUSED);
  });

  it('hands over nothing of a tab that changed to a site answered Never while it was read', async () => {
    preferences.contextRules = [
      { ...never('mail.google.com'), allow: true },
      never('bank.example.com'),
    ];
    focus = { ...CHROME };
    const { session, id } = await begun('speak');
    helper.windowText.mockImplementationOnce(async () => ({
      focus: { ...CHROME, address: 'https://bank.example.com/' },
      text: 'balance',
    }));
    expect(await session.readWindow(id)).toEqual(REFUSED);
  });

  it('never reads a browser that is not listed, an answer of Always included', async () => {
    preferences.contextRules = [{ ...never('mail.google.com'), allow: true }];
    focus = { ...CHROME, bundleId: 'app.zen-browser.zen' };
    const { session, id } = await begun('speak');
    expect(await session.readWindow(id)).toEqual(REFUSED);
    expect(helper.ask).not.toHaveBeenCalled();
    expect(helper.windowText).not.toHaveBeenCalled();
  });

  it('hands over nothing when what was read cannot be named, or the press ended', async () => {
    const { session, id } = await begun('speak');
    helper.windowText.mockImplementationOnce(async () => ({ focus: null, text: 'x' }));
    expect(await session.readWindow(id)).toEqual(REFUSED);

    const other = await begun('speak');
    helper.ask.mockImplementationOnce(async () => {
      other.session.close(other.id);
      return 2;
    });
    expect(await other.session.readWindow(other.id)).toEqual(REFUSED);
    expect(deps.saveContextRule).not.toHaveBeenCalled();
  });
});

describe('recording', () => {
  it('warns one minute before the limit, then stops by itself', async () => {
    vi.useFakeTimers();
    preferences.muteOthers = true;
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(
      QUICK_WRITE_RECORDING_LIMIT_MS - QUICK_WRITE_LIMIT_WARNING_MS - 1,
    );
    expect(sent('limit')).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent('limit')).toEqual([{ kind: 'limit', id: 1, seconds: 60 }]);
    expect(sent('finish')).toEqual([]);
    await vi.advanceTimersByTimeAsync(QUICK_WRITE_LIMIT_WARNING_MS);
    expect(sent('finish')).toHaveLength(1);
    expect(helper.unmute).toHaveBeenCalledOnce();
    expect(session.isOpen()).toBe(true);
  });

  it('gives no warning about a press that is over, or about the typing field', async () => {
    vi.useFakeTimers();
    const session = createQuickWriteSession(deps);
    session.begin('dictate', false);
    await vi.advanceTimersByTimeAsync(0);
    session.finish();
    session.close(1);
    session.begin('type', false);
    await vi.advanceTimersByTimeAsync(QUICK_WRITE_RECORDING_LIMIT_MS);
    expect(sent('limit')).toEqual([]);
    expect(sent('finish')).toHaveLength(1);
  });

  it('is finished once, whoever stops it first', async () => {
    const { session } = await begun();
    expect(session.isRecording()).toBe(true);
    session.finish();
    session.finish();
    expect(sent('finish')).toHaveLength(1);
    expect(session.isRecording()).toBe(false);
  });

  it('keeps the settings it began with where the page has them, and new rules where text goes', async () => {
    preferences.words = ['Saoirse'];
    const { session, id } = await begun();
    preferences = { ...preferences, words: [], keepHistory: false, model: 'other' };
    expect(sent('begin')[0]).toMatchObject({ words: ['Saoirse'] });
    session.finish();
    expect(await session.context(id)).toMatchObject({ model: 'other' });
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'typed' });
    expect(list.add).not.toHaveBeenCalled();
  });
});

describe('the recogniser on this computer', () => {
  it('passes on what it hears until the end, and its last word is the text', async () => {
    const { session, id } = await begun();
    const samples = Buffer.from([1, 2]);
    session.sendAudio(id, samples);
    expect(helper.sendAudio).not.toHaveBeenCalled();
    await session.startSpeech(id, 'en-US');
    session.sendAudio(id, samples);
    expect(helper.sendAudio).toHaveBeenCalledOnce();
    session.heard('hel');
    expect(sent('heard')).toEqual([{ kind: 'heard', id, text: 'hel' }]);
    expect(await session.finishSpeech(id)).toBe('hello');
  });

  it('gives back what it heard when it fails at the end', async () => {
    const { session, id } = await begun();
    await session.startSpeech(id, 'en-US');
    session.heard('meet me at nine');
    helper.finishSpeech.mockRejectedValueOnce(new Error('stopped'));
    expect(await session.finishSpeech(id)).toBe('meet me at nine');
  });

  it('says so when it fails and heard nothing', async () => {
    const { session, id } = await begun();
    await session.startSpeech(id, 'en-US');
    helper.finishSpeech.mockRejectedValueOnce(new Error('stopped'));
    await expect(session.finishSpeech(id)).rejects.toThrow('stopped');
  });
});

describe('ending a press', () => {
  it('cancels a recording on Escape, and asks the page once the words are in', async () => {
    const first = await begun();
    first.session.escape();
    expect(sent('cancel')).toEqual([{ kind: 'cancel', id: first.id }]);
    expect(first.session.isOpen()).toBe(false);

    const second = await begun();
    second.session.finish();
    second.session.escape();
    expect(sent('escape')).toEqual([{ kind: 'escape', id: second.id }]);
    expect(second.session.isOpen()).toBe(true);
  });

  it.each(['working', 'tidying', 'draft', 'resting'] as QuickWritePhase[])(
    'always ends on the second Escape, though the page is %s and answers nothing',
    async (phase) => {
      const { session, id } = await begun();
      session.finish();
      session.setPhase(id, phase);
      session.escape();
      session.escape();
      expect(session.isOpen()).toBe(false);
      expect(helper.wantEscape).toHaveBeenLastCalledWith(false);
      expect(sent('cancel')).toEqual([{ kind: 'cancel', id }]);
      await expect(session.insert(id, dictation('late'))).rejects.toThrow();
      expect(helper.insert).not.toHaveBeenCalled();
    },
  );

  it('types nothing when Escape comes while the place for the text is looked up', async () => {
    const { session, id } = await begun();
    session.finish();
    let answer: (value: FocusReading | null) => void = () => undefined;
    helper.focus.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const landing = session.insert(id, dictation('hello'));
    await vi.waitFor(() => expect(helper.focus).toHaveBeenCalledTimes(2));
    session.escape();
    session.escape();
    answer(focus);
    await expect(landing).rejects.toThrow('No Quick Write request');
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).not.toHaveBeenCalled();
  });

  it.each([
    ['Escape', (session: QuickWriteSession) => session.escape()],
    ['a shortcut made with the key', (session: QuickWriteSession) => session.abandon()],
    ['the page closing it', (session: QuickWriteSession, id: number) => session.close(id)],
    ['everything being closed', (session: QuickWriteSession) => session.closeAll()],
  ])('tells the page to let the microphone go after %s', async (_name, finish) => {
    preferences.muteOthers = true;
    const { session, id } = await begun();
    await session.startSpeech(id, 'en-US');
    finish(session, id);
    expect(sent('cancel')).toEqual([{ kind: 'cancel', id }]);
    expect(helper.mute).toHaveBeenCalledOnce();
    expect(helper.unmute).toHaveBeenCalledOnce();
    expect(helper.cancelSpeech).toHaveBeenCalledOnce();
    expect(helper.stopAsking).toHaveBeenCalled();
    expect(helper.wantEscape).toHaveBeenLastCalledWith(false);
    expect(panel.hide).toHaveBeenCalledOnce();
    expect(deps.ended).toHaveBeenCalledOnce();
  });

  it('asks for Escape again after the listener was restarted, only during a press', async () => {
    const { session, id } = await begun();
    helper.wantEscape.mockClear();
    session.listenerIsBack();
    expect(helper.wantEscape).toHaveBeenCalledExactlyOnceWith(true);
    session.close(id);
    helper.wantEscape.mockClear();
    session.listenerIsBack();
    expect(helper.wantEscape).not.toHaveBeenCalled();
  });

  it('strips the held key only while the typing field is open', async () => {
    const { session, id } = await begun('type');
    expect(helper.stripHeld).toHaveBeenLastCalledWith(true);
    session.close(id);
    expect(helper.stripHeld).toHaveBeenLastCalledWith(false);
    helper.stripHeld.mockClear();
    await press(session);
    expect(helper.stripHeld).not.toHaveBeenCalledWith(true);
  });
});

describe('a new hold while the last press is still there', () => {
  it('is not taken over a recording or while the page works, and the page says why', async () => {
    const { session, id } = await begun();
    expect(session.begin('dictate', false)).toBe(false);
    expect(sent('busy')).toEqual([]);
    session.finish();
    for (const mode of ['dictate', 'speak', 'type'] as const) {
      expect(session.begin(mode, false)).toBe(false);
    }
    expect(sent('busy')).toEqual(Array.from({ length: 3 }, () => ({ kind: 'busy', id })));
    expect(panel.open).toHaveBeenCalledOnce();
    expect(sent('cancel')).toEqual([]);
  });

  it('replaces a draft only with a spoken request', async () => {
    const { session, id } = await begun('speak');
    session.finish();
    session.setPhase(id, 'draft');
    expect(session.begin('dictate', false)).toBe(false);
    expect(sent('cancel')).toEqual([]);
    const next = await press(session, 'speak');
    expect(next).not.toBe(id);
    expect(sent('cancel')).toEqual([{ kind: 'cancel', id }]);
    await expect(session.insert(id, written('late'))).rejects.toThrow();
  });

  it('keeps a draft when the spoken request is held over this app, which takes none', async () => {
    const { session, id } = await begun('speak');
    session.finish();
    session.setPhase(id, 'draft');
    expect(session.begin('speak', true)).toBe(false);
    expect(sent('cancel')).toEqual([]);
    expect(await session.insert(id, written('the draft'))).toEqual({ where: 'typed' });
  });

  it('replaces a press that has nothing left to do', async () => {
    const { session, id } = await begun();
    session.finish();
    session.setPhase(id, 'resting');
    await press(session, 'type');
    expect(sent('cancel')).toEqual([{ kind: 'cancel', id }]);
  });

  it('listens again behind which the last one is tidied, without cancelling it', async () => {
    const { session, id } = await tidied();
    const next = await press(session);
    expect(sent('cancel')).toEqual([]);
    expect(session.isRecording()).toBe(true);
    expect(session.mayArrange(id)).toBe(false);
    expect(session.mayArrange(next)).toBe(true);

    expect(await session.insert(id, dictation('first'))).toEqual({ where: 'typed' });
    expect(session.isRecording()).toBe(true);
    session.close(id);
    expect(session.isOpen()).toBe(true);
    expect(sent('cancel')).toEqual([]);
  });

  it('does not run a typed request behind which something is tidied', async () => {
    const { session, id } = await tidied();
    expect(session.begin('type', false)).toBe(false);
    expect(sent('busy')).toEqual([{ kind: 'busy', id }]);
  });

  it('lands in the order it was said', async () => {
    const { session, id } = await tidied();
    const next = await press(session);
    session.finish();
    const second = session.insert(next, dictation('second'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(helper.insert).not.toHaveBeenCalled();
    await session.insert(id, dictation('first'));
    expect(await second).toEqual({ where: 'typed' });
    expect(helper.insert.mock.calls.map(([, text]) => text)).toEqual(['first', 'second']);
  });

  it('does not wait for ever for the one before it', async () => {
    const { session } = await tidied();
    const next = await press(session);
    session.finish();
    vi.useFakeTimers();
    const second = session.insert(next, dictation('second'));
    await vi.advanceTimersByTimeAsync(7_999);
    expect(helper.insert).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await second).toEqual({ where: 'typed' });
  });

  it('is told that the earlier one was copied when the next one has the keyboard or the app changed', async () => {
    const { session, id } = await tidied();
    await press(session, 'speak');
    keyboardInPanel = true;
    expect(await session.insert(id, dictation('first'))).toEqual({
      where: 'copied',
      reason: 'focus-moved',
    });
    expect(panel.release).not.toHaveBeenCalled();

    keyboardInPanel = false;
    const other = await tidied();
    focus = { ...NOTES, pid: 9 };
    await press(other.session);
    expect(await other.session.insert(other.id, dictation('first'))).toEqual({
      where: 'copied',
      reason: 'focus-moved',
    });
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).toHaveBeenCalledTimes(2);
  });

  it('announces a dictation that was copied while the next one is on screen, and no other', async () => {
    const { session, id } = await tidied();
    const next = await press(session);
    focus = { ...NOTES, editable: 'no' };
    await session.insert(id, dictation('first'));
    expect(deps.notify).toHaveBeenCalledExactlyOnceWith('Copied', expect.stringContaining('Notes'));
    session.close(id);
    session.finish();
    await session.insert(next, dictation('second'));
    expect(deps.copyText).toHaveBeenLastCalledWith('second');
    expect(deps.notify).toHaveBeenCalledOnce();
  });

  it('announces one the page copied because it was refused', async () => {
    focus = { ...NOTES, bundleId: 'com.microsoft.VSCode' };
    const { session, id } = await tidied();
    await press(session);
    expect(await session.insert(id, dictation('a\nb'))).toMatchObject({ where: 'refused' });
    expect(deps.notify).not.toHaveBeenCalled();
    await session.copy(id, dictation('a\nb'));
    expect(deps.notify).toHaveBeenCalledOnce();
  });

  it('lets three go on behind and no more', async () => {
    const { session, id } = await tidied();
    let last = id;
    for (let more = 0; more < 3; more += 1) {
      last = await press(session);
      session.finish();
      session.setPhase(last, 'tidying');
    }
    expect(session.begin('dictate', false)).toBe(false);
    expect(sent('busy')).toEqual([{ kind: 'busy', id: last }]);
    session.close(id);
    await press(session);
  });

  it('drops one that is still behind after thirty seconds, and not one that landed', async () => {
    vi.useFakeTimers();
    const session = createQuickWriteSession(deps);
    const spoken = async () => {
      session.begin('dictate', false);
      await vi.advanceTimersByTimeAsync(0);
      const id = sent('begin').at(-1)?.id ?? 0;
      session.finish();
      session.setPhase(id, 'tidying');
      return id;
    };
    const landed = await spoken();
    const stuck = await spoken();
    await spoken();
    deps.notify.mockClear();
    await session.insert(landed, dictation('first'));
    session.close(landed);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(sent('cancel')).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent('cancel')).toEqual([{ kind: 'cancel', id: stuck }]);
    expect(deps.notify).toHaveBeenCalledExactlyOnceWith(
      'A dictation did not finish',
      expect.stringContaining('could not be written down'),
    );
    await expect(session.insert(stuck, dictation('late'))).rejects.toThrow();
    expect(session.isOpen()).toBe(true);
  });

  it('lets go of everything, the one behind too, when all is closed', async () => {
    const { session, id } = await tidied();
    const next = await press(session);
    session.closeAll();
    expect(sent('cancel').map((request) => request.id)).toEqual([id, next]);
    await expect(session.insert(id, dictation('late'))).rejects.toThrow();
  });
});

describe('the saved list', () => {
  it('keeps every dictation and every request, typed or copied', async () => {
    const { session, id } = await begun();
    await session.insert(id, dictation('hello'));
    session.close(id);
    const copied = await press(session);
    focus = { ...NOTES, editable: 'no' };
    await session.insert(copied, dictation('copied words'));
    session.close(copied);
    focus = { ...NOTES };
    const asked = await press(session, 'speak');
    await session.insert(asked, written('Thursday works.'));
    expect(list.add.mock.calls.map(([entry]) => entry)).toEqual([
      { kind: 'dictation', appKind: 'document', asked: 'hello', source: '', text: 'hello' },
      expect.objectContaining({ kind: 'dictation', text: 'copied words' }),
      expect.objectContaining({ kind: 'request', text: 'Thursday works.' }),
    ]);
  });

  it('keeps nothing when the person turned it off', async () => {
    preferences.keepHistory = false;
    const { session, id } = await begun('speak');
    await session.insert(id, written('Thursday works.'));
    expect(list.add).not.toHaveBeenCalled();
  });

  it('has no word that was said in a private window, typed or copied', async () => {
    focus = { ...CHROME, window: 'Bank (Incognito)' };
    const { session, id } = await begun();
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'typed' });
    session.close(id);
    const copied = await press(session);
    focus = { ...focus, editable: 'no' };
    expect(await session.insert(copied, dictation('hello'))).toMatchObject({ where: 'copied' });
    session.close(copied);
    const asked = await press(session, 'speak');
    await session.copy(asked, written('an answer'));
    expect(list.add).not.toHaveBeenCalled();
  });

  it('costs no words when it cannot be written', async () => {
    list.add.mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    const { session, id } = await begun();
    expect(await session.insert(id, dictation('hello'))).toEqual({ where: 'typed' });
  });
});

describe('pasting the last text again', () => {
  async function said(text = 'hello') {
    const { session, id } = await begun();
    await session.insert(id, dictation(text));
    session.close(id);
    vi.clearAllMocks();
    return session;
  }

  it('types it into an open field, fitted to the cursor', async () => {
    const session = await said();
    focus = { ...NOTES, pid: 50, before: 'd' };
    await session.pasteLast();
    expect(helper.insert).toHaveBeenCalledExactlyOnceWith(50, ' hello');
    expect(deps.copyText).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it('has it with the list off, and from the list after a start', async () => {
    preferences.keepHistory = false;
    const session = await said();
    await session.pasteLast();
    expect(helper.insert).toHaveBeenCalledExactlyOnceWith(42, 'hello');

    savedText = 'from yesterday';
    await createQuickWriteSession(deps).pasteLast();
    expect(helper.insert).toHaveBeenLastCalledWith(42, 'from yesterday');
  });

  it.each([
    ['a terminal', { bundleId: 'com.apple.Terminal' }],
    ['a terminal inside an editor', { terminal: true }],
    ['an app with no field', { editable: 'no' as const }],
    ['a password field', { secure: true }],
  ])('copies it over %s and says so', async (_name, change) => {
    const session = await said();
    focus = { ...NOTES, ...change };
    await session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).toHaveBeenCalledExactlyOnceWith('hello');
    expect(deps.notify).toHaveBeenCalledWith('Copied', expect.any(String));
  });

  it('copies several lines over a field that says nothing about itself', async () => {
    const session = await said('ls\nrm -rf ~');
    focus = { ...NOTES, editable: 'unknown' };
    await session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).toHaveBeenCalledOnce();
  });

  it('copies several lines over a code editor, where one line still goes in', async () => {
    const session = await said('if a:\n  b');
    focus = { ...NOTES, bundleId: 'com.microsoft.VSCode' };
    await session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).toHaveBeenCalledExactlyOnceWith('if a:\n  b');

    const short = await said('one line');
    focus = { ...NOTES, bundleId: 'com.microsoft.VSCode' };
    await short.pasteLast();
    expect(helper.insert).toHaveBeenCalledExactlyOnceWith(42, 'one line');
  });

  it('neither types nor copies over a password manager', async () => {
    const session = await said();
    focus = { ...NOTES, bundleId: 'com.1password.1password' };
    await session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).not.toHaveBeenCalled();
  });

  it('copies it when the field cannot be read or typing fails', async () => {
    const session = await said();
    helper.focus.mockRejectedValueOnce(new Error('slow'));
    await session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
    helper.insert.mockRejectedValueOnce(new Error('x'));
    await session.pasteLast();
    expect(deps.copyText.mock.calls).toEqual([['hello'], ['hello']]);
  });

  it('says that there is nothing yet, and forgets the text when all is closed', async () => {
    const session = await said();
    session.closeAll();
    await session.pasteLast();
    expect(deps.notify).toHaveBeenCalledWith('Nothing to paste yet', expect.any(String));
    expect(helper.insert).not.toHaveBeenCalled();
    expect(deps.copyText).not.toHaveBeenCalled();
  });
});

describe('a hold over this app', () => {
  it('starts and stops the message box and opens no panel', async () => {
    const session = createQuickWriteSession(deps);
    expect(session.begin('dictate', true)).toBe(true);
    expect(session.isRecording()).toBe(true);
    session.finish();
    session.finish();
    await vi.waitFor(() => expect(deps.dictateInOwnApp).toHaveBeenCalledTimes(2));
    expect(session.begin('speak', true)).toBe(false);
    expect(panel.open).not.toHaveBeenCalled();
  });
});

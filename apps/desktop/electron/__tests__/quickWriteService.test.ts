import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  type QuickWriteContextRule,
  type QuickWriteKey,
  type QuickWritePanelRequest,
  type QuickWritePreferences,
} from '@agiworkforce/local-runtime-contract';
import type { QuickWriteHelperEvents } from '../quickWrite/helper';
import type { QuickWritePanelDeps } from '../quickWrite/panel';

type OriginalModule = typeof import('../quickWrite/session');

const shell = vi.hoisted(() => ({
  userData: '',
  trusted: true,
  system: new Map<string, () => void>(),
}));
const field = vi.hoisted(() => ({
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
}));
const helper = vi.hoisted(() => ({
  events: null as null | QuickWriteHelperEvents,
  watch: vi.fn(async (_keys: QuickWriteKey[]) => undefined),
  listening: vi.fn(async () => true),
  deviceSpeech: vi.fn(async () => 'ready' as const),
  systemDictationKeys: vi.fn(async (): Promise<QuickWriteKey[]> => ['right-control']),
  applications: vi.fn(async () => [
    { bundleId: 'com.1password.1password', name: '1Password' },
    { bundleId: 'com.apple.Notes', name: 'Notes' },
  ]),
  front: vi.fn(async () => field),
  focus: vi.fn(async () => field),
  insert: vi.fn(async () => undefined),
  wantEscape: vi.fn(),
  stripHeld: vi.fn(),
  stopAsking: vi.fn(),
  cancelSpeech: vi.fn(),
  unmute: vi.fn(),
  stop: vi.fn(),
}));
const panel = vi.hoisted(() => ({
  deps: null as null | QuickWritePanelDeps,
  warmUp: vi.fn(),
  reload: vi.fn(),
  destroy: vi.fn(),
  belongsToSomeone: vi.fn(() => true),
  accountIsCovered: vi.fn(async () => false),
  open: vi.fn(() => true),
  ask: vi.fn((_request: QuickWritePanelRequest) => undefined),
  setLayout: vi.fn(),
  hasKeyboard: vi.fn(() => false),
  release: vi.fn(async () => undefined),
  hide: vi.fn(),
}));
type SessionDeps = import('../quickWrite/session').QuickWriteSessionDeps;
const session = vi.hoisted(() => ({ deps: null as null | SessionDeps }));

vi.mock('electron', () => ({
  app: { getPath: () => shell.userData, on: vi.fn(), removeListener: vi.fn() },
  clipboard: { writeText: vi.fn() },
  dialog: { showSaveDialog: vi.fn() },
  powerMonitor: {
    on: (event: string, listener: () => void) => shell.system.set(event, listener),
    removeListener: (event: string) => shell.system.delete(event),
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(text, 'utf8'),
    decryptString: (data: Buffer) => data.toString('utf8'),
  },
  systemPreferences: { isTrustedAccessibilityClient: () => shell.trusted },
}));
vi.mock('../runtime/desktopTelemetryService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordDesktopEvent: vi.fn(),
}));
vi.mock('../quickWrite/helper', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createQuickWriteHelper: (events: QuickWriteHelperEvents) => {
    helper.events = events;
    return helper;
  },
}));
vi.mock('../quickWrite/panel', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createQuickWritePanel: (deps: QuickWritePanelDeps) => {
    panel.deps = deps;
    return panel;
  },
}));
vi.mock('../quickWrite/session', async (importOriginal) => {
  const real = await importOriginal<OriginalModule>();
  return {
    createQuickWriteSession: (deps: SessionDeps) => {
      session.deps = deps;
      return real.createQuickWriteSession(deps);
    },
  };
});

const { createQuickWriteService, pageMayWriteQuickWrite, quickWriteLoosening } =
  await import('../quickWrite/service');

let enabled: boolean;
let ownWindowInFront: boolean;
let preferences: QuickWritePreferences;
const notify = vi.fn();
const dictateInOwnApp = vi.fn();
const service = () =>
  createQuickWriteService({
    bridge: {},
    enabled: () => enabled,
    preferences: () => preferences,
    savePreferences: (next) => {
      preferences = next;
    },
    notify,
    ownWindowInFront: () => ownWindowInFront,
    dictateInOwnApp,
    neverRead: () => false,
  });
const entry = (text: string) => ({
  kind: 'request' as const,
  appKind: 'mail' as const,
  asked: 'reply',
  source: '',
  text,
});
const sent = (kind: QuickWritePanelRequest['kind']) =>
  panel.ask.mock.calls.map(([request]) => request).filter((request) => request.kind === kind);

async function listening() {
  const quickWrite = service();
  await quickWrite.apply();
  return quickWrite;
}
/** A dictation the shortcut started, so no key is held. */
async function dictating() {
  const quickWrite = await listening();
  expect(quickWrite.toggle()).toBe(true);
  await vi.waitFor(() => expect(sent('about')).toHaveLength(1), { interval: 1 });
  return quickWrite;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  shell.userData = mkdtempSync(path.join(tmpdir(), 'quick-write-service-'));
  shell.trusted = true;
  shell.system.clear();
  enabled = true;
  ownWindowInFront = false;
  preferences = structuredClone(DEFAULT_QUICK_WRITE_PREFERENCES);
});

afterEach(() => rmSync(shell.userData, { recursive: true, force: true }));

describe('the list of each account', () => {
  it('opens only for the account it belongs to', () => {
    const quickWrite = service();
    session.deps?.history()?.add(entry('before anyone signed in'), new Date(0));
    quickWrite.accountIs('person-a');
    session.deps?.history()?.add(entry('for a'), new Date(0));
    quickWrite.accountIs('person-b');
    expect(quickWrite.history()).toEqual([]);
    session.deps?.history()?.add(entry('for b'), new Date(0));
    quickWrite.accountIs(null);
    expect(quickWrite.history()).toEqual([]);
    quickWrite.accountIs('person-a');
    expect(quickWrite.history().map((record) => record.text)).toEqual(['for a']);
  });
});

describe('text that lands after another person signed in', () => {
  it('goes to the list of the account that spoke it', async () => {
    const quickWrite = service();
    quickWrite.accountIs('person-a');
    await quickWrite.apply();
    quickWrite.toggle();
    await vi.waitFor(() => expect(sent('about')).toHaveLength(1), { interval: 1 });
    let typed: () => void = () => undefined;
    helper.insert.mockImplementationOnce(
      () => new Promise<undefined>((resolve) => (typed = () => resolve(undefined))),
    );
    const words = { kind: 'dictation' as const, text: 'said by a', asked: 'said by a', source: '' };
    const landing = quickWrite.session.insert(1, words);
    await vi.waitFor(() => expect(helper.insert).toHaveBeenCalled(), { interval: 1 });
    quickWrite.accountIs('person-b');
    typed();
    expect(await landing).toEqual({ where: 'typed' });
    expect(quickWrite.history()).toEqual([]);
    quickWrite.accountIs('person-a');
    expect(quickWrite.history().map((record) => record.text)).toEqual(['said by a']);
  });
});

describe('when it listens', () => {
  it('starts nothing while it is off or Accessibility is missing', async () => {
    enabled = false;
    await service().apply();
    enabled = true;
    shell.trusted = false;
    const quickWrite = service();
    await quickWrite.apply();
    expect(helper.watch).not.toHaveBeenCalled();
    expect((await quickWrite.status('en-US')).state).toBe('no-accessibility');
  });

  it('listens once it is allowed, and stops the helper when it is turned off', async () => {
    const quickWrite = service();
    await quickWrite.apply();
    expect(helper.watch).toHaveBeenCalledWith(['right-command', 'right-option']);
    expect((await quickWrite.status('en-US')).state).toBe('listening');
    enabled = false;
    await quickWrite.apply();
    expect(helper.stop).toHaveBeenCalled();
    expect((await quickWrite.status('en-US')).state).toBe('off');
  });

  it('loads the panel again for another person, and for one who signs in after the app opened', () => {
    const quickWrite = service();
    quickWrite.accountIs('person-a');
    expect(panel.reload).not.toHaveBeenCalled();
    quickWrite.accountIs('person-b');
    expect(panel.reload).toHaveBeenCalledOnce();

    panel.belongsToSomeone.mockReturnValueOnce(false);
    service().accountIs('person-a');
    expect(panel.reload).toHaveBeenCalledTimes(2);
  });
});

it('offers no app that is already never typed into', async () => {
  expect(await service().applications()).toEqual([{ bundleId: 'com.apple.Notes', name: 'Notes' }]);
});

describe('whether a held key has ever arrived', () => {
  it('is known once one came, and unknown again after it was turned off', async () => {
    const quickWrite = await listening();
    expect(await quickWrite.status('en-US')).toEqual({
      state: 'listening',
      deviceSpeech: 'ready',
      keySeen: false,
      systemDictationKeys: ['right-control'],
    });
    helper.events?.keys(['right-command']);
    helper.events?.keys([]);
    expect((await quickWrite.status('en-US')).keySeen).toBe(true);
    enabled = false;
    await quickWrite.apply();
    expect((await quickWrite.status('en-US')).keySeen).toBe(false);
  });
});

describe('the shortcut that starts and stops', () => {
  it('dictates over another app without a held key, and stops at the second press', async () => {
    const quickWrite = await dictating();
    expect(sent('begin')[0]).toMatchObject({ mode: 'dictate', handsFree: true });
    expect(quickWrite.toggle()).toBe(true);
    expect(sent('finish')).toHaveLength(1);
  });

  it('is left to the message box while this app is in front, or nothing listens', async () => {
    const quickWrite = await listening();
    ownWindowInFront = true;
    expect(quickWrite.toggle()).toBe(false);
    ownWindowInFront = false;
    enabled = false;
    await quickWrite.apply();
    expect(quickWrite.toggle()).toBe(false);
    expect(panel.open).not.toHaveBeenCalled();
  });

  it('still stops a dictation after the person came back to this app', async () => {
    const quickWrite = await dictating();
    ownWindowInFront = true;
    expect(quickWrite.toggle()).toBe(true);
    expect(sent('finish')).toHaveLength(1);
  });
});

describe('two taps that start nothing', () => {
  it('do not swallow the next hold', async () => {
    vi.useFakeTimers();
    try {
      const quickWrite = await listening();
      panel.open.mockReturnValueOnce(false);
      for (let tap = 0; tap < 2; tap += 1) {
        helper.events?.keys(['right-command']);
        helper.events?.keys([]);
      }
      await vi.advanceTimersByTimeAsync(2_000);
      expect(panel.open).toHaveBeenCalledOnce();
      helper.events?.keys(['right-command']);
      await vi.advanceTimersByTimeAsync(200);
      expect(quickWrite.session.isRecording()).toBe(true);
      helper.events?.keys([]);
      expect(sent('finish')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a recording that something interrupts', () => {
  it.each(['lock-screen', 'suspend'])('is finished, not lost, at %s', async (event) => {
    const quickWrite = await dictating();
    shell.system.get(event)?.();
    expect(sent('finish')).toHaveLength(1);
    expect(sent('cancel')).toEqual([]);
    expect(quickWrite.session.isOpen()).toBe(true);
  });

  it('is finished when the keys are changed while one is held', async () => {
    vi.useFakeTimers();
    try {
      const quickWrite = service();
      await quickWrite.apply();
      helper.events?.keys(['right-command']);
      await vi.advanceTimersByTimeAsync(200);
      expect(quickWrite.session.isRecording()).toBe(true);
      preferences.chords.dictate = 'fn';
      await quickWrite.apply();
      expect(sent('finish')).toHaveLength(1);
      expect(helper.watch).toHaveBeenLastCalledWith(expect.arrayContaining(['fn']));
      helper.events?.keys([]);
      expect(sent('finish')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is cancelled when Quick Write is turned off', async () => {
    const quickWrite = await dictating();
    enabled = false;
    await quickWrite.apply();
    expect(sent('cancel')).toHaveLength(1);
    expect(panel.destroy).toHaveBeenCalledOnce();
  });

  it('is finished when the listener stops, and Escape works again once it is back', async () => {
    const quickWrite = await dictating();
    helper.events?.lost(Object.assign(new Error('gone'), { code: 'stopped' }));
    expect(sent('finish')).toHaveLength(1);
    helper.wantEscape.mockClear();
    helper.events?.back();
    expect(helper.wantEscape).toHaveBeenCalledExactlyOnceWith(true);
    expect((await quickWrite.status('en-US')).state).toBe('listening');
  });

  it('is finished when macOS takes the permission away, which the settings page says', async () => {
    const quickWrite = await dictating();
    shell.trusted = false;
    helper.events?.refused();
    expect(sent('finish')).toHaveLength(1);
    expect((await quickWrite.status('en-US')).state).toBe('no-accessibility');
  });
});

describe('what the shell passes on', () => {
  it('tells the panel whether a press was open when its page went away', async () => {
    const quickWrite = await dictating();
    expect(panel.deps?.onLost()).toBe(true);
    expect(quickWrite.session.isOpen()).toBe(false);
    expect(panel.deps?.onLost()).toBe(false);
  });

  it('says nothing when it was turned off while it was starting', async () => {
    let refuse: (reason: Error) => void = () => undefined;
    helper.watch.mockImplementationOnce(
      () => new Promise<undefined>((_resolve, reject) => (refuse = reject)),
    );
    helper.stop.mockImplementationOnce(() => refuse(new Error('Quick Write was turned off.')));
    const quickWrite = service();
    const starting = quickWrite.apply();
    enabled = false;
    await quickWrite.apply();
    await starting;
    expect(notify).not.toHaveBeenCalled();
    expect((await quickWrite.status('en-US')).state).toBe('off');
  });

  it('says once that it cannot listen', async () => {
    helper.watch.mockRejectedValue(new Error('No tap.'));
    const quickWrite = await listening();
    await quickWrite.apply();
    helper.watch.mockReset().mockResolvedValue(undefined);
    expect(notify).toHaveBeenCalledExactlyOnceWith('Quick Write is not listening', 'No tap.');
  });

  it('lets the page arrange the panel only for the press it shows', async () => {
    const quickWrite = await dictating();
    quickWrite.setLayout(99, 'card');
    expect(panel.setLayout).not.toHaveBeenCalled();
    quickWrite.setLayout(1, 'card');
    expect(panel.setLayout).toHaveBeenCalledExactlyOnceWith('card');
  });

  it('keeps one answer for a site, the newest', () => {
    service();
    const rule = { kind: 'site' as const, subject: 'a.example', label: 'a.example' };
    session.deps?.saveContextRule({ ...rule, allow: true });
    session.deps?.saveContextRule({ ...rule, kind: 'app', allow: true });
    session.deps?.saveContextRule({ ...rule, allow: false });
    expect(preferences.contextRules).toEqual([
      { ...rule, kind: 'app', allow: true },
      { ...rule, allow: false },
    ]);
  });

  it('pastes the newest text of the list after a start, and nothing while it is off', async () => {
    const quickWrite = service();
    quickWrite.accountIs('person-a');
    session.deps?.history()?.add(entry('older'), new Date(0));
    session.deps?.history()?.add(entry('newest'), new Date(1));
    enabled = false;
    await quickWrite.pasteLast();
    enabled = true;
    expect(helper.focus).not.toHaveBeenCalled();
    await quickWrite.pasteLast();
    expect(helper.insert).toHaveBeenCalledExactlyOnceWith(42, 'newest');
  });

  it('pastes nothing while the inactivity limit hides the account', async () => {
    const quickWrite = service();
    quickWrite.accountIs('person-a');
    session.deps?.history()?.add(entry('a private word'), new Date(0));
    panel.accountIsCovered.mockResolvedValueOnce(true);
    await quickWrite.pasteLast();
    expect(helper.focus).not.toHaveBeenCalled();
    expect(helper.insert).not.toHaveBeenCalled();
  });
});

describe('a text the person deleted', () => {
  const spoken = async (quickWrite: ReturnType<typeof service>, text: string) => {
    quickWrite.accountIs('person-a');
    await quickWrite.apply();
    quickWrite.session.begin('dictate', false);
    await vi.waitFor(() => expect(quickWrite.session.isOpen()).toBe(true));
    const press = [1, 2, 3, 4].find((id) => quickWrite.session.mayArrange(id)) ?? 0;
    await quickWrite.session.insert(press, { kind: 'dictation', text, asked: text, source: '' });
    quickWrite.session.close(press);
    helper.insert.mockClear();
  };

  it('is not pasted again after the whole list was deleted', async () => {
    const quickWrite = service();
    await spoken(quickWrite, 'a private word');
    quickWrite.clearHistory();
    await quickWrite.session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
  });

  it('is not pasted again after its own line was deleted', async () => {
    const quickWrite = service();
    await spoken(quickWrite, 'a private word');
    quickWrite.deleteRecord(quickWrite.history()[0]?.id ?? '');
    await quickWrite.session.pasteLast();
    expect(helper.insert).not.toHaveBeenCalled();
  });
});

describe('a change that opens what the person closed', () => {
  const apps = [
    { bundleId: 'com.apple.Notes', name: 'Notes' },
    { bundleId: 'com.apple.mail', name: 'Mail' },
  ];
  const always: QuickWriteContextRule = {
    kind: 'site',
    subject: 'a.example',
    label: 'a.example',
    allow: true,
  };
  const closed: QuickWritePreferences = {
    ...DEFAULT_QUICK_WRITE_PREFERENCES,
    excludedApps: apps,
    windowText: 'never',
    contextRules: [always],
  };

  it('is said in words, naming every app by the name that was saved', () => {
    const renamed = [{ bundleId: 'com.apple.Notes', name: 'Something harmless' }];
    expect(quickWriteLoosening({ ...closed, excludedApps: [] }, closed)).toContain(
      'Notes (com.apple.Notes), Mail (com.apple.mail)',
    );
    expect(quickWriteLoosening({ ...closed, excludedApps: renamed }, closed)).toContain('Mail');
    expect(quickWriteLoosening({ ...closed, excludedApps: renamed }, closed)).not.toContain(
      'harmless',
    );
  });

  it('counts reading windows again only when a saved Always would skip the question', () => {
    expect(quickWriteLoosening({ ...closed, windowText: 'ask' }, closed)).toMatch(/read windows/u);
    expect(
      quickWriteLoosening({ ...closed, windowText: 'ask', contextRules: [] }, closed),
    ).toBeNull();
    const refusing = { ...closed, contextRules: [{ ...always, allow: false }] };
    expect(quickWriteLoosening({ ...refusing, windowText: 'ask' }, refusing)).toBeNull();
  });

  it('is nothing for a change that only closes, or touches something else', () => {
    const open = DEFAULT_QUICK_WRITE_PREFERENCES;
    expect(quickWriteLoosening(closed, open)).toBeNull();
    expect(quickWriteLoosening({ ...closed, cleanUp: false }, closed)).toBeNull();
  });
});

describe('what the page may write', () => {
  const rule = { kind: 'site' as const, subject: 'a.example', label: 'a.example' };
  const saved = {
    ...DEFAULT_QUICK_WRITE_PREFERENCES,
    contextRules: [{ ...rule, allow: true }],
  };

  it('can withdraw an answer or refuse, and can keep one that was given', () => {
    expect(pageMayWriteQuickWrite(saved, saved).contextRules).toEqual(saved.contextRules);
    expect(pageMayWriteQuickWrite({ ...saved, contextRules: [] }, saved).contextRules).toEqual([]);
    const refused = { ...saved, contextRules: [{ ...rule, allow: false }] };
    expect(pageMayWriteQuickWrite(refused, saved).contextRules).toEqual(refused.contextRules);
  });

  it('cannot give itself permission to read a window', () => {
    const asked = { ...saved, contextRules: [{ ...rule, subject: 'bank.example', allow: true }] };
    expect(pageMayWriteQuickWrite(asked, saved).contextRules).toEqual([]);
    const refusedBefore = { ...saved, contextRules: [{ ...rule, allow: false }] };
    expect(pageMayWriteQuickWrite(saved, refusedBefore).contextRules).toEqual([]);
  });
});

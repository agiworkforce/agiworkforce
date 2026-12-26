import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_QUICK_WRITE_PREFERENCES } from '@agiworkforce/local-runtime-contract';

const shell = vi.hoisted(() => ({ userData: '', trusted: true }));
const helper = vi.hoisted(() => ({
  watch: vi.fn(async () => undefined),
  listening: vi.fn(async () => true),
  deviceSpeech: vi.fn(async () => 'ready' as const),
  applications: vi.fn(async () => [
    { bundleId: 'com.1password.1password', name: '1Password' },
    { bundleId: 'com.apple.Notes', name: 'Notes' },
  ]),
  stop: vi.fn(),
}));
const panel = vi.hoisted(() => ({
  warmUp: vi.fn(),
  reload: vi.fn(),
  destroy: vi.fn(),
  belongsToSomeone: vi.fn(() => true),
}));
const session = vi.hoisted(() => ({
  deps: null as null | { history: { add(entry: unknown, at: Date): void } },
}));

vi.mock('electron', () => ({
  app: { getPath: () => shell.userData, on: vi.fn(), removeListener: vi.fn() },
  clipboard: { writeText: vi.fn() },
  dialog: { showSaveDialog: vi.fn() },
  powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(text, 'utf8'),
    decryptString: (data: Buffer) => data.toString('utf8'),
  },
  systemPreferences: { isTrustedAccessibilityClient: () => shell.trusted },
}));
vi.mock('../runtime/desktopTelemetryService', () => ({ recordDesktopEvent: vi.fn() }));
vi.mock('../quickWrite/helper', () => ({ createQuickWriteHelper: () => helper }));
vi.mock('../quickWrite/panel', () => ({ createQuickWritePanel: () => panel }));
vi.mock('../quickWrite/session', () => ({
  createQuickWriteSession: (deps: { history: { add(entry: unknown, at: Date): void } }) => {
    session.deps = deps;
    return { closeAll: vi.fn(), isOpen: () => false };
  },
}));

const { createQuickWriteService, pageMayWriteQuickWrite } = await import('../quickWrite/service');

let enabled: boolean;
const service = () =>
  createQuickWriteService({
    bridge: {},
    enabled: () => enabled,
    preferences: () => DEFAULT_QUICK_WRITE_PREFERENCES,
    savePreferences: vi.fn(),
    notify: vi.fn(),
    ownWindowInFront: () => false,
    dictateInOwnApp: vi.fn(),
    neverRead: () => false,
  });
const entry = (text: string) => ({
  kind: 'request' as const,
  appKind: 'mail' as const,
  asked: 'reply',
  source: '',
  text,
});

beforeEach(() => {
  vi.clearAllMocks();
  shell.userData = mkdtempSync(path.join(tmpdir(), 'quick-write-service-'));
  shell.trusted = true;
  enabled = true;
});

afterEach(() => rmSync(shell.userData, { recursive: true, force: true }));

describe('the list of each account', () => {
  it('opens only for the account it belongs to', () => {
    const quickWrite = service();
    session.deps?.history.add(entry('before anyone signed in'), new Date(0));
    quickWrite.accountIs('person-a');
    session.deps?.history.add(entry('for a'), new Date(0));
    quickWrite.accountIs('person-b');
    expect(quickWrite.history()).toEqual([]);
    session.deps?.history.add(entry('for b'), new Date(0));
    quickWrite.accountIs(null);
    expect(quickWrite.history()).toEqual([]);
    quickWrite.accountIs('person-a');
    expect(quickWrite.history().map((record) => record.text)).toEqual(['for a']);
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

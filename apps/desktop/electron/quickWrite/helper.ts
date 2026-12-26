import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  QUICK_WRITE_KEYS,
  type QuickWriteApp,
  type QuickWriteKey,
} from '@agiworkforce/local-runtime-contract';
import type { QuickWriteDeviceSpeech } from '@agiworkforce/local-runtime-contract';
import type { FocusReading } from './apps';

const HELPER_NAME = 'agi-quick-write';
const REPLY_TIMEOUT_MS = 5_000;
const INSERT_TIMEOUT_MS = 20_000;
const SPEECH_TIMEOUT_MS = 30_000;
/** A helper that dies as soon as it starts is not started for ever. */
const RESTART_DELAYS_MS = [500, 2_000, 10_000] as const;
const STABLE_AFTER_MS = 60_000;
const MAX_LINE_LENGTH = 1_000_000;

export class QuickWriteHelperError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'QuickWriteHelperError';
    this.code = code;
  }
}

export interface FrontApp {
  app: string;
  pid: number;
  bundleId: string | null;
  secure: boolean;
}

export interface QuickWriteHelperEvents {
  keys(held: QuickWriteKey[]): void;
  otherKey(): void;
  escape(): void;
  /** Everything recognised so far, in full each time. */
  heard(text: string): void;
  /** The listener is gone; a held key does nothing until it is watched again. */
  lost(reason: QuickWriteHelperError): void;
  /** The listener came back by itself after it was lost. */
  back(): void;
}

/** The helper that came with a packaged app, or one compiled from this checkout. */
export function quickWriteHelperPath(): string {
  if (app.isPackaged) {
    const bundled = path.join(process.resourcesPath, HELPER_NAME);
    if (existsSync(bundled)) return bundled;
    throw new QuickWriteHelperError('missing', 'This build does not include Quick Write.');
  }
  const source = path.join(__dirname, '..', 'native', 'macos', `${HELPER_NAME}.swift`);
  const binary = path.join(__dirname, HELPER_NAME);
  if (existsSync(binary) && statSync(binary).mtimeMs >= statSync(source).mtimeMs) return binary;
  mkdirSync(path.dirname(binary), { recursive: true });
  const built = spawnSync('swiftc', ['-O', source, '-o', binary], { encoding: 'utf8' });
  if (built.error || built.status !== 0) {
    throw new QuickWriteHelperError(
      'missing',
      'Quick Write could not be built on this computer. Install the Xcode command line tools.',
    );
  }
  return binary;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

export function readFrontApp(raw: unknown): FrontApp | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const source = raw as Record<string, unknown>;
  if (typeof source['pid'] !== 'number') return null;
  return {
    app: text(source['app']) ?? 'this app',
    pid: source['pid'],
    bundleId: text(source['bundleId']),
    secure: source['secure'] === true,
  };
}

export function readFocus(raw: unknown): FocusReading | null {
  const front = readFrontApp(raw);
  if (!front) return null;
  const source = raw as Record<string, unknown>;
  const editable = source['editable'];
  return {
    ...front,
    editable: editable === 'yes' || editable === 'no' ? editable : 'unknown',
    terminal: source['terminal'] === true,
    window: text(source['window']),
    address: text(source['address']),
    selection: text(source['selection']) ?? '',
    selectionCut: source['selectionCut'] === true,
  };
}

export function readHeldKeys(raw: unknown): QuickWriteKey[] {
  return Array.isArray(raw) ? QUICK_WRITE_KEYS.filter((key) => raw.includes(key)) : [];
}

interface Waiting {
  resolve(reply: Record<string, unknown>): void;
  reject(error: Error): void;
}

/**
 * One long-lived native process. It is started when Quick Write is on and
 * stopped when it is off, so nothing listens to the keyboard for a person who
 * did not ask for it.
 */
export function createQuickWriteHelper(
  events: QuickWriteHelperEvents,
  start: () => ChildProcessWithoutNullStreams = () => spawn(quickWriteHelperPath(), []),
) {
  let child: ChildProcessWithoutNullStreams | null = null;
  let buffer = '';
  let nextId = 1;
  let watched: QuickWriteKey[] = [];
  let failures = 0;
  let startedAt = 0;
  let restart: ReturnType<typeof setTimeout> | null = null;
  const pending = new Map<number, Waiting>();

  const rejectAll = (error: Error) => {
    const waiting = [...pending.values()];
    pending.clear();
    for (const entry of waiting) entry.reject(error);
  };

  const answer = (message: Record<string, unknown>, id: number) => {
    const waiting = pending.get(id);
    if (!waiting) return;
    pending.delete(id);
    if (message['ok'] === true) {
      waiting.resolve(message);
      return;
    }
    waiting.reject(
      new QuickWriteHelperError(
        text(message['code']) ?? 'failed',
        text(message['error']) ?? 'Quick Write could not do that.',
      ),
    );
  };

  const receive = (line: string) => {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (typeof message['id'] === 'number') answer(message, message['id']);
    else if (message['event'] === 'keys') events.keys(readHeldKeys(message['held']));
    else if (message['event'] === 'other') events.otherKey();
    else if (message['event'] === 'escape') events.escape();
    else if (message['event'] === 'heard') events.heard(text(message['text']) ?? '');
  };

  const ended = (gone: ChildProcessWithoutNullStreams, error: Error | null) => {
    if (child !== gone) return;
    child = null;
    buffer = '';
    const reason = new QuickWriteHelperError(
      'stopped',
      error?.message ?? 'The Quick Write helper stopped.',
    );
    rejectAll(reason);
    if (watched.length === 0) return;
    events.lost(reason);
    if (Date.now() - startedAt > STABLE_AFTER_MS) failures = 0;
    const delay = RESTART_DELAYS_MS[failures];
    failures += 1;
    if (delay === undefined) return;
    restart = setTimeout(() => {
      restart = null;
      request('watch', { keys: watched }).then(
        () => events.back(),
        () => undefined,
      );
    }, delay);
    restart.unref?.();
  };

  const running = (): ChildProcessWithoutNullStreams => {
    if (child) return child;
    const started = start();
    startedAt = Date.now();
    child = started;
    started.stdout.setEncoding('utf8');
    started.stdout.on('data', (chunk: string) => {
      if (child !== started) return;
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop() ?? '';
      if (buffer.length > MAX_LINE_LENGTH) buffer = '';
      for (const line of lines) receive(line);
    });
    started.stderr.resume();
    // A write to a helper that just died is reported by its exit.
    started.stdin.on('error', () => undefined);
    started.on('error', (error) => ended(started, error));
    started.on('exit', () => ended(started, null));
    return started;
  };

  function request(
    action: string,
    fields: Record<string, unknown> = {},
    timeout: number | null = REPLY_TIMEOUT_MS,
  ): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      let target: ChildProcessWithoutNullStreams;
      try {
        target = running();
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      const id = nextId;
      nextId += 1;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const stopTimer = () => {
        if (timer) clearTimeout(timer);
      };
      if (timeout !== null) {
        timer = setTimeout(() => {
          pending.delete(id);
          reject(new QuickWriteHelperError('slow', 'The app in front did not answer.'));
        }, timeout);
      }
      pending.set(id, {
        resolve: (reply) => {
          stopTimer();
          resolve(reply);
        },
        reject: (error) => {
          stopTimer();
          reject(error);
        },
      });
      target.stdin.write(`${JSON.stringify({ id, action, ...fields })}\n`);
    });
  }

  /** For a request whose answer changes nothing, such as putting the sound back. */
  const tell = (action: string, fields: Record<string, unknown> = {}) => {
    if (child) void request(action, fields).catch(() => undefined);
  };

  return {
    async watch(keys: QuickWriteKey[]): Promise<void> {
      watched = keys;
      if (restart) clearTimeout(restart);
      restart = null;
      if (keys.length === 0 && !child) return;
      await request('watch', { keys });
      failures = 0;
    },

    async listening(): Promise<boolean> {
      if (!child) return false;
      return (await request('listening'))['listening'] === true;
    },

    async front(): Promise<FrontApp | null> {
      return readFrontApp((await request('front'))['front']);
    },

    async focus(): Promise<FocusReading | null> {
      return readFocus((await request('focus'))['focus']);
    },

    async copySelection(pid: number): Promise<{ selection: string; selectionCut: boolean }> {
      const reply = await request('copySelection', { pid });
      return {
        selection: text(reply['selection']) ?? '',
        selectionCut: reply['selectionCut'] === true,
      };
    },

    async windowText(maximum: number): Promise<{ pid: number; text: string }> {
      const reply = await request('windowText', { maximum });
      return {
        pid: typeof reply['pid'] === 'number' ? reply['pid'] : -1,
        text: text(reply['text']) ?? '',
      };
    },

    async insert(pid: number, value: string): Promise<void> {
      await request('insert', { pid, text: value }, INSERT_TIMEOUT_MS);
    },

    /** Resolves to the pressed button's index, or null when the question was closed. */
    async ask(title: string, detail: string, buttons: string[]): Promise<number | null> {
      const chosen = (await request('ask', { title, detail, buttons }, null))['answer'];
      return typeof chosen === 'number' && chosen >= 0 ? chosen : null;
    },

    async deviceSpeech(language: string): Promise<QuickWriteDeviceSpeech> {
      const { status } = await request('speechStatus', { language });
      return status === 'ready' || status === 'downloadable' ? status : 'unavailable';
    },

    /** A language can be hundreds of megabytes, so this has no deadline. */
    async installSpeech(language: string): Promise<void> {
      await request('speechInstall', { language }, null);
    },

    async startSpeech(language: string): Promise<void> {
      await request('speechStart', { language });
    },

    sendAudio: (samples: Buffer) => tell('speechAudio', { samples: samples.toString('base64') }),

    async finishSpeech(): Promise<string> {
      return text((await request('speechFinish', {}, SPEECH_TIMEOUT_MS))['text']) ?? '';
    },

    cancelSpeech: () => tell('speechCancel'),

    stopAsking: () => tell('stopAsking'),
    wantEscape: (wanted: boolean) => tell('escape', { wanted }),
    stripOption: (wanted: boolean) => tell('stripOption', { wanted }),
    mute: () => tell('mute'),
    unmute: () => tell('unmute'),

    async applications(): Promise<QuickWriteApp[]> {
      const list = (await request('applications'))['applications'];
      if (!Array.isArray(list)) return [];
      return list
        .flatMap((entry: unknown) => {
          const source = (entry ?? {}) as Record<string, unknown>;
          const bundleId = text(source['bundleId']);
          const name = text(source['name'])?.replace(/\.app$/u, '');
          return bundleId && name ? [{ bundleId, name }] : [];
        })
        .sort((left, right) => left.name.localeCompare(right.name));
    },

    /** Closing its input lets the helper put back the clipboard and the sound first. */
    stop(): void {
      watched = [];
      if (restart) clearTimeout(restart);
      restart = null;
      const stopping = child;
      child = null;
      buffer = '';
      rejectAll(new QuickWriteHelperError('stopped', 'Quick Write was turned off.'));
      stopping?.stdin.end();
    },
  };
}

export type QuickWriteHelper = ReturnType<typeof createQuickWriteHelper>;

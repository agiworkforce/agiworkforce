import type { IpcMain, IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import {
  QUICK_WRITE_PHASES,
  type QuickWriteLayout,
  type QuickWritePhase,
  type QuickWriteResult,
} from '@agiworkforce/local-runtime-contract';
import { ELECTRON_IPC_CHANNELS } from '../../src/lib/tauri-electron/bridgeContract';
import type { QuickWriteService } from './service';

const LAYOUTS: readonly QuickWriteLayout[] = ['bar', 'field', 'card'];
/** A tenth of a second of 16 kHz speech is 3,200 bytes; a page sends no more than a second. */
const MAX_AUDIO_BYTES = 32_000;

type Trusted = (event: IpcMainEvent | IpcMainInvokeEvent) => boolean;

function readResult(raw: unknown): QuickWriteResult {
  const source = (raw ?? {}) as Record<string, unknown>;
  const text = (key: 'text' | 'asked' | 'source') =>
    typeof source[key] === 'string' ? (source[key] as string) : '';
  return {
    kind: source['kind'] === 'request' ? 'request' : 'dictation',
    text: text('text'),
    asked: text('asked'),
    source: text('source'),
  };
}

function language(raw: unknown): string {
  return typeof raw === 'string' && /^[A-Za-z0-9-]{0,35}$/u.test(raw) ? raw : '';
}

/**
 * The bridge in two halves. Any of this app's pages may read the settings and
 * the list; only the panel's own window may answer a press.
 */
export function registerQuickWriteIpc(
  ipcMain: IpcMain,
  service: () => QuickWriteService | null,
  isTrustedSender: Trusted,
): void {
  const running = (): QuickWriteService => {
    const found = service();
    if (!found) throw new Error('Quick Write is not available on this computer.');
    return found;
  };

  const settings: Record<string, (argument: unknown) => unknown> = {
    status: (argument) => running().status(language(argument)),
    applications: () => running().applications(),
    builtInExclusions: () => running().builtInExclusions(),
    history: () => running().history(),
    deleteRecord: (argument) => {
      if (typeof argument === 'string') running().deleteRecord(argument);
    },
    clearHistory: () => running().clearHistory(),
    exportHistory: () => running().exportHistory(),
    installDeviceSpeech: (argument) => running().installDeviceSpeech(language(argument)),
  };

  const panel: Record<string, (id: number, argument: unknown) => unknown> = {
    context: (id) => running().session.context(id),
    readWindow: (id) => running().session.readWindow(id),
    insert: (id, argument) => running().session.insert(id, readResult(argument)),
    copy: (id, argument) => running().session.copy(id, readResult(argument)),
    startSpeech: (id, argument) => running().session.startSpeech(id, language(argument)),
    finishSpeech: (id) => running().session.finishSpeech(id),
    deviceSpeech: (_id, argument) => running().deviceSpeech(language(argument)),
  };

  const isPanel = (event: IpcMainEvent | IpcMainInvokeEvent) =>
    isTrustedSender(event) && event.sender.id === service()?.panel.contentsId();

  ipcMain.handle(ELECTRON_IPC_CHANNELS.quickWriteSettings, async (event, method, argument) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted bridge caller.');
    if (typeof method !== 'string' || !Object.hasOwn(settings, method)) {
      throw new Error('Unknown Quick Write request.');
    }
    return settings[method]?.(argument);
  });

  ipcMain.handle(ELECTRON_IPC_CHANNELS.quickWritePanel, async (event, method, id, argument) => {
    if (!isPanel(event)) throw new Error('Untrusted bridge caller.');
    if (typeof method !== 'string' || !Object.hasOwn(panel, method) || typeof id !== 'number') {
      throw new Error('Unknown Quick Write request.');
    }
    return panel[method]?.(id, argument);
  });

  ipcMain.on(ELECTRON_IPC_CHANNELS.quickWriteSignal, (event, signal, id, argument) => {
    if (!isPanel(event)) return;
    const found = running();
    if (signal === 'ready') found.panel.setReady();
    if (typeof id !== 'number') return;
    if (signal === 'close') found.session.close(id);
    if (signal === 'layout' && LAYOUTS.includes(argument)) found.setLayout(id, argument);
    if (signal === 'phase' && (QUICK_WRITE_PHASES as readonly unknown[]).includes(argument)) {
      found.session.setPhase(id, argument as QuickWritePhase);
    }
    if (signal === 'audio' && argument instanceof ArrayBuffer) {
      if (argument.byteLength <= MAX_AUDIO_BYTES) {
        found.session.sendAudio(id, Buffer.from(argument));
      }
    }
  });
}

import { spawn } from 'node:child_process';
import path from 'node:path';
import { app, clipboard, session, shell, type BrowserWindow } from 'electron';
import {
  STOPPED_AGI_CODE,
  isAgiCodeAction,
  isAgiCodeThreadId,
  type AgiCodeAsk,
  type AgiCodeBounds,
  type AgiCodeState,
} from '@agiworkforce/local-runtime-contract';
import { REMOTE_SESSION_PARTITION } from '../config';
import { AgiCodeRefused, codeSession, createCodeViews, type CodeViews } from './codeView';
import { keepOffPrivatePort, setPrivatePort } from './privatePort';
import { agiCodeEnvironment, agiCodeHome, agiCodeProgram } from './program';
import { portMemory } from './serverPort';
import { createAgiCodeServer, type AgiCodeProgram, type AgiCodeServer } from './serverProcess';

export { AgiCodeRefused } from './codeView';

const APP_LINK = 'agi-code://';
const PORTS_FILE = 'agi-code-ports.json';

export interface AgiCodeConfiguration {
  /** The setting. Read on every command, so turning it off takes effect at once. */
  enabled: () => boolean;
  emit: (window: BrowserWindow, state: AgiCodeState) => void;
  openExternally: (url: string) => void;
  look: () => { dark: boolean; zoomLevel: number };
  ask: (window: BrowserWindow, place: AgiCodeAsk) => void;
  runShortcut: (window: BrowserWindow, id: string) => void;
  onFrontChange: () => void;
  /** Where the agent AGI Code starts is, and which service it signs in to. */
  agentEnvironment: () => Record<string, string>;
  /** Signs the agent on this computer in to the account this app shows. */
  syncAccount: () => Promise<void>;
}

let configuration: AgiCodeConfiguration | null = null;
let server: AgiCodeServer | null = null;
let views: CodeViews | null = null;

function program(): AgiCodeProgram | null {
  return agiCodeProgram({
    packaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    environment: process.env,
  });
}

/** Whether this copy of the app carries AGI Code, so the setting is offered only where it works. */
export function agiCodeAvailable(): boolean {
  return program() !== null;
}

export function configureAgiCode(next: AgiCodeConfiguration): void {
  configuration = next;
  const created = createAgiCodeServer({
    program,
    home: () => agiCodeHome(process.env),
    environment: () => agiCodeEnvironment(process.env, next.agentEnvironment()),
    ports: portMemory(() => path.join(app.getPath('userData'), PORTS_FILE)),
    spawn: (command, args, options) => spawn(command, args, options),
    fetch: (url, init) =>
      codeSession(created).fetch(url, init as Parameters<Electron.Session['fetch']>[1]),
    onChange: () => {
      setPrivatePort(created.origin());
      keepOffPrivatePort(session.fromPartition(REMOTE_SESSION_PARTITION));
      views?.refresh();
    },
  });
  server = created;
  views = createCodeViews({
    server: created,
    emit: next.emit,
    openExternally: next.openExternally,
    look: next.look,
    ask: next.ask,
    runShortcut: next.runShortcut,
    onFrontChange: next.onFrontChange,
  });
}

function requireOn(): { views: CodeViews; configuration: AgiCodeConfiguration } {
  if (!configuration?.enabled() || !views) {
    throw new AgiCodeRefused('AGI Code is turned off in the settings of this app.');
  }
  return { views, configuration };
}

export function showAgiCode(
  window: BrowserWindow,
  bounds: AgiCodeBounds,
  focus: boolean,
): AgiCodeState {
  const on = requireOn();
  if (server?.status() === 'stopped') void on.configuration.syncAccount().catch(() => undefined);
  return on.views.show(window, bounds, focus);
}

/** The buttons of the screen the page draws while the view is not there. */
export function actOnAgiCode(window: BrowserWindow, action: unknown): AgiCodeState {
  if (!isAgiCodeAction(action)) throw new AgiCodeRefused('AGI Code has no such action.');
  const on = requireOn();
  if (action === 'retry') on.views.retry(window);
  else if (action === 'copy-details') clipboard.writeText(server?.details() ?? '');
  else void shell.openExternal(APP_LINK).catch(() => undefined);
  return on.views.state(window);
}

export function hideAgiCode(window: BrowserWindow): AgiCodeState {
  return views?.hide(window) ?? STOPPED_AGI_CODE;
}

export function openAgiCodeThread(
  window: BrowserWindow,
  bounds: AgiCodeBounds,
  threadId: unknown,
): AgiCodeState {
  if (!isAgiCodeThreadId(threadId)) throw new AgiCodeRefused('That is not an AGI Code thread.');
  return requireOn().views.open(window, bounds, { kind: 'thread', id: threadId });
}

export function openAgiCodeSettings(window: BrowserWindow, bounds: AgiCodeBounds): AgiCodeState {
  return requireOn().views.open(window, bounds, { kind: 'settings' });
}

/** Passes the app's appearance and zoom on to every Code view. */
export function followLookInAgiCode(): void {
  views?.followLook();
}

export function agiCodeIsInFront(window: BrowserWindow): boolean {
  return views?.inFront(window) ?? false;
}

export function pressInAgiCode(window: BrowserWindow, accelerator: string): boolean {
  return views?.press(window, accelerator) ?? false;
}

/** True while there is a server a quit would stop, so the quit asks it what is running first. */
export function agiCodeIsRunning(): boolean {
  const status = server?.status();
  return status === 'ready' || status === 'starting';
}

export async function agiCodeRunningTurns(): Promise<number | null> {
  return (await server?.runningTurns()) ?? (agiCodeIsRunning() ? null : 0);
}

/** Stops what AGI Code is doing. Its threads keep what a turn already did. */
export async function haltAgiCode(): Promise<void> {
  await server?.halt();
}

export async function stopAgiCode(): Promise<void> {
  await server?.stop();
  views?.closeAll();
}

/** For the moment the app is gone and nothing can be waited for. */
export function killAgiCodeNow(): void {
  server?.killNow();
}

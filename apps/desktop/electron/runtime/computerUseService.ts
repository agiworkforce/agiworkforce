import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  app,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  screen,
  systemPreferences,
} from 'electron';
import {
  readDeviceFrontWindow,
  type DeviceFrontWindow,
  type DeviceKeyModifier,
  type DeviceMouseButton,
  type DeviceStepRegion,
} from '@agiworkforce/local-runtime-contract';
import type { DeviceScreenDisplay } from '@agiworkforce/local-runtime-contract';
import {
  chooseCaptureDisplay,
  describeDisplays,
  frameHelperLines,
  physicalCaptureSize,
  readHelperReply,
} from './computerUseProtocol';
import { FRAME_SAMPLE_WIDTH, frameDiffers, frameLuma } from './computerUseLoop';
import { readImagePng } from './clipboardService';

/**
 * Desktop computer use: what is on the screen, and the mouse and keyboard.
 *
 * Electron can capture a display but cannot synthesise input, so the input half
 * runs in a small signed helper (`native/macos/agi-input.swift`) that owns the
 * CGEvent calls. One helper process serves a whole session, because a drag
 * depends on pointer state surviving between calls.
 *
 * Coordinates the model sends are in the frame of the last screenshot this
 * process returned, never in physical pixels and never in whatever display
 * happened to be under the cursor at the time. Everything a step is aimed at is
 * resolved from that remembered frame, so a click lands where the picture the
 * model was looking at said it would.
 */

export type ComputerUseUnsupported = { supported: false; reason: string };
export type ComputerUseSupported = { supported: true };
export type ComputerUseAvailability = ComputerUseSupported | ComputerUseUnsupported;

export interface ScreenCapture {
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  scaleFactor: number;
  displayName: string;
  displayId: number;
  displays: DeviceScreenDisplay[];
  front: DeviceFrontWindow | null;
}

export interface FrontWindowReading {
  front: DeviceFrontWindow | null;
  secureInput: boolean;
}

export class ComputerUseRefused extends Error {
  readonly reason: 'unsupported' | 'permission' | 'failed' | 'paused';

  constructor(reason: ComputerUseRefused['reason'], message: string) {
    super(message);
    this.name = 'ComputerUseRefused';
    this.reason = reason;
  }
}

const MAX_FRAME_WIDTH = 1_280;
const MAX_PNG_BASE64_LENGTH = 900_000;
const JPEG_QUALITY = 82;
const HELPER_REPLY_TIMEOUT_MS = 15_000;
const HELPER_EXIT_WAIT_MS = 2_000;

interface CaptureFrame {
  displayId: number;
  bounds: { x: number; y: number; width: number; height: number };
  frameWidth: number;
  frameHeight: number;
}

let lastFrame: CaptureFrame | null = null;
let lastFrameLuma: Uint8Array | null = null;
let screenChanges = 0;

/** How many screenshots so far showed the screen had moved since the one before. */
export function screenChangesSeen(): number {
  return screenChanges;
}

function noteFrame(image: Electron.NativeImage): void {
  const luma = frameLuma(image.resize({ width: FRAME_SAMPLE_WIDTH, quality: 'good' }).toBitmap());
  if (frameDiffers(lastFrameLuma, luma)) screenChanges += 1;
  lastFrameLuma = luma;
}

function helperSourcePath(): string {
  return path.join(__dirname, '..', 'native', 'macos', 'agi-input.swift');
}

function compiledHelperPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'agi-input')
    : path.join(__dirname, 'agi-input');
}

function isFresh(binary: string, source: string): boolean {
  if (!existsSync(binary)) return false;
  if (!existsSync(source)) return true;
  return statSync(binary).mtimeMs >= statSync(source).mtimeMs;
}

/**
 * The packaged app ships the compiled helper beside the bundle, so it is signed
 * and notarized with it. A development run has no such resource and builds it
 * once from the checked-in source; a machine without the Swift toolchain
 * reports the capability unavailable rather than failing on the first click.
 */
function resolveHelper(): { path: string } | ComputerUseUnsupported {
  const binary = compiledHelperPath();
  const source = helperSourcePath();
  if (isFresh(binary, source)) return { path: binary };
  if (app.isPackaged) {
    return { supported: false, reason: 'This build does not include the input helper.' };
  }
  if (!existsSync(source)) {
    return { supported: false, reason: 'The input helper source is missing from this checkout.' };
  }
  mkdirSync(path.dirname(binary), { recursive: true });
  const built = spawnSync('swiftc', ['-O', source, '-o', binary], { encoding: 'utf8' });
  if (built.error || built.status !== 0) {
    return {
      supported: false,
      reason:
        built.error?.message.includes('ENOENT') === true
          ? 'Controlling the mouse and keyboard needs the Swift toolchain; install Xcode command line tools.'
          : 'The input helper could not be built on this machine.',
    };
  }
  return { path: binary };
}

let helper: ChildProcessWithoutNullStreams | null = null;
let pending: Array<{
  resolve: (payload: Record<string, unknown>) => void;
  reject: (error: Error) => void;
}> = [];
let buffer = '';

interface ClipboardFallback {
  text: string;
  png: Buffer | null;
}

/** Whether the clipboard is set aside, or a request to set it aside is on its way. */
let clipboardAside = false;
/** The helper holding the clipboard, with the text and image kept in case it dies holding it. */
let clipboardHolder: { child: ChildProcessWithoutNullStreams; fallback: ClipboardFallback } | null =
  null;
/** Settles once a stopped helper has exited, and so has put the clipboard back. */
let helperRetired: Promise<void> = Promise.resolve();
/** Settles once the clipboard of a helper that died holding it is back from the copy kept here. */
let fallbackPutBack: Promise<void> = Promise.resolve();
/** Settles once the helper answered the last request to put the clipboard back. */
let clipboardRestored: Promise<unknown> = Promise.resolve();

function settleAllPending(error: Error): void {
  const waiting = pending;
  pending = [];
  for (const entry of waiting) entry.reject(error);
}

function readHelperLine(line: string): void {
  const entry = pending.shift();
  if (!entry) return;
  const reply = readHelperReply(line);
  if (reply.ok) entry.resolve(reply.payload);
  else entry.reject(new ComputerUseRefused('failed', reply.error));
}

function startHelper(): ChildProcessWithoutNullStreams | ComputerUseUnsupported {
  if (helper && !helper.killed && helper.exitCode === null) return helper;
  const resolved = resolveHelper();
  if ('supported' in resolved) return resolved;

  const child = spawn(resolved.path, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdout.setEncoding('utf8');
  // A helper that was stopped can still deliver output and an exit after its
  // replacement has started. Those belong to nobody now: acting on them would
  // answer, or reject, requests that were sent to the replacement.
  child.stdout.on('data', (chunk: string) => {
    if (helper !== child) return;
    const framed = frameHelperLines(buffer + chunk);
    buffer = framed.rest;
    for (const line of framed.lines) readHelperLine(line);
  });
  child.on('exit', (code, signal) => {
    if (helper === child) {
      helper = null;
      buffer = '';
      clipboardAside = false;
      settleAllPending(new ComputerUseRefused('failed', 'The input helper stopped unexpectedly.'));
    }
    // A replaced helper may still hold the user's clipboard, so this runs
    // whichever helper is current.
    if (clipboardHolder?.child === child) {
      const { fallback } = clipboardHolder;
      clipboardHolder = null;
      // The helper exits 0 only after putting the clipboard back.
      if (code !== 0 || signal !== null) fallbackPutBack = putBackFallback(fallback);
    }
  });
  child.on('error', (error) => {
    if (helper !== child) return;
    helper = null;
    settleAllPending(new ComputerUseRefused('failed', error.message));
  });
  helper = child;
  return child;
}

export function forgetLastFrame(): void {
  lastFrame = null;
}

/**
 * Retires the current helper and rejects every request waiting on it. A stop
 * sends SIGTERM so the helper puts the clipboard back itself; a helper that
 * stopped answering gets SIGKILL, and the exit handler puts back the copy
 * kept here.
 */
function discardHelper(message: string, signal: NodeJS.Signals = 'SIGTERM'): void {
  const stopping = helper;
  if (stopping && stopping.exitCode === null && stopping.signalCode === null) {
    helperRetired = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, HELPER_EXIT_WAIT_MS);
      timer.unref?.();
      stopping.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  stopping?.kill(signal);
  helper = null;
  buffer = '';
  clipboardAside = false;
  settleAllPending(new ComputerUseRefused('failed', message));
}

export function stopComputerUseHelper(): void {
  discardHelper('The input helper was stopped.');
}

/** Waits until a stopped helper presses nothing more and a clipboard on its way back is there. */
export async function computerUseHelperGone(): Promise<void> {
  await clipboardRestored;
  await helperRetired;
  await fallbackPutBack;
}

async function putBackFallback(fallback: ClipboardFallback): Promise<void> {
  const entries: Record<string, string | Blob> = {};
  if (fallback.text !== '') entries['text/plain'] = fallback.text;
  if (fallback.png && fallback.png.length > 0) {
    entries['image/png'] = new Blob([new Uint8Array(fallback.png)], { type: 'image/png' });
  }
  try {
    if (Object.keys(entries).length === 0) clipboard.clear();
    else await clipboard.write([new ClipboardItem(entries)]);
  } catch (error) {
    console.warn('[computer-use] the clipboard could not be put back:', error);
  }
}

/**
 * Sets the clipboard aside for a run without the clipboard grant: the helper
 * copies every type of every item into its memory and empties the clipboard,
 * so a click on Paste in a menu or a context menu pastes nothing. The helper
 * puts it back when asked (`restoreClipboard`) and whenever it stops. The
 * text and image are also kept here, to put back if the helper dies holding
 * it. Refuses when the clipboard cannot be set aside, rather than run with it
 * in reach.
 */
export async function setClipboardAside(): Promise<void> {
  if (clipboardAside) return;
  clipboardAside = true;
  try {
    await computerUseHelperGone();
    const [text, png] = await Promise.all([clipboard.readText(), readImagePng()]);
    if (!clipboardAside) return;
    await sendToHelper({ action: 'clipboardAside' });
    // A restore asked for while this was on its way may have found no helper to ask.
    if (!clipboardAside) await sendToHelper({ action: 'clipboardRestore' });
    else if (helper) clipboardHolder = { child: helper, fallback: { text, png } };
  } catch (error) {
    clipboardAside = false;
    const cause = error instanceof Error ? ` ${error.message}` : '';
    throw new ComputerUseRefused(
      'failed',
      `The user's clipboard could not be set aside, so this step did not run. Without clipboard access the clipboard is kept empty while you use the computer; ask the user to allow clipboard access, or try again.${cause}`,
    );
  }
}

/** Puts back a clipboard `setClipboardAside` set aside. */
export async function restoreClipboard(): Promise<void> {
  if (!clipboardAside) return;
  clipboardAside = false;
  const holder = clipboardHolder;
  if (!helper || helper.exitCode !== null) return;
  const restored = sendToHelper({ action: 'clipboardRestore' });
  clipboardRestored = restored.catch(() => undefined);
  await restored;
  if (clipboardHolder === holder) clipboardHolder = null;
}

function sendToHelper(request: Record<string, unknown>): Promise<Record<string, unknown>> {
  const started = startHelper();
  if ('supported' in started) {
    return Promise.reject(new ComputerUseRefused('unsupported', started.reason));
  }
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    // A helper that has not answered may still be typing or holding a drag, and
    // requests written behind it would run once it came back. Reporting the
    // step as failed is only true if nothing more runs, so the helper is killed
    // and every request waiting on it is rejected with it.
    const timer = setTimeout(() => {
      discardHelper(
        'The input helper did not answer, so it was stopped. Anything it was typing may be partly entered. Take a new screenshot before the next step.',
        'SIGKILL',
      );
    }, HELPER_REPLY_TIMEOUT_MS);
    pending.push({
      resolve: (payload) => {
        clearTimeout(timer);
        resolve(payload);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    started.stdin.write(`${JSON.stringify(request)}\n`);
  });
}

export function screenCaptureAllowed(): boolean {
  if (process.platform !== 'darwin') return true;
  const status = systemPreferences.getMediaAccessStatus('screen');
  return status !== 'denied' && status !== 'restricted';
}

export function computerUseSupport(): ComputerUseAvailability {
  if (process.platform !== 'darwin') {
    return {
      supported: false,
      reason: `Controlling the mouse and keyboard is supported on macOS only; this device runs ${process.platform}.`,
    };
  }
  const resolved = resolveHelper();
  return 'supported' in resolved ? resolved : { supported: true };
}

/**
 * Whether this machine can be driven at all, and why not when it cannot.
 *
 * `prompt` decides whether macOS is asked for Accessibility here: the check
 * with a prompt opens System Settings for the user, which belongs to the moment
 * they granted the capability, not to the capability declaration the shell
 * sends on every chat request.
 */
export function computerUseAvailability(prompt = false): ComputerUseAvailability {
  const support = computerUseSupport();
  if (!support.supported) return support;
  if (!screenCaptureAllowed()) {
    return {
      supported: false,
      reason:
        'Screen Recording is off for this app. Turn it on in System Settings > Privacy & Security > Screen & System Audio Recording, then relaunch.',
    };
  }
  if (!systemPreferences.isTrustedAccessibilityClient(prompt)) {
    return {
      supported: false,
      reason:
        'Accessibility is off for this app, so it cannot move the pointer or type. Turn it on in System Settings > Privacy & Security > Accessibility.',
    };
  }
  return { supported: true };
}

/**
 * The Accessibility check is asked with a prompt here and nowhere else: this
 * runs only after the user granted computer.use, so the System Settings pane it
 * opens is the answer to something they just asked for.
 */
export function requireAvailable(): void {
  const availability = computerUseAvailability(true);
  if (!availability.supported) {
    throw new ComputerUseRefused(
      availability.reason.includes('Privacy & Security') ? 'permission' : 'unsupported',
      availability.reason,
    );
  }
}

function targetDisplay(requestedId?: number): Electron.Display {
  const chosen = chooseCaptureDisplay(screen.getAllDisplays(), {
    ...(requestedId === undefined ? {} : { requestedId }),
    rememberedId: lastFrame?.displayId ?? null,
    fallback: screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),
  });
  if ('unknownDisplay' in chosen) {
    throw new ComputerUseRefused(
      'failed',
      `Display ${chosen.unknownDisplay} is not connected. Take a screenshot without a display to see the connected ones.`,
    );
  }
  return chosen;
}

function connectedDisplays(): DeviceScreenDisplay[] {
  return describeDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay().id);
}

function encode(image: Electron.NativeImage): {
  imageBase64: string;
  mimeType: ScreenCapture['mimeType'];
} {
  const png = image.toPNG().toString('base64');
  if (png.length <= MAX_PNG_BASE64_LENGTH) return { imageBase64: png, mimeType: 'image/png' };
  return { imageBase64: image.toJPEG(JPEG_QUALITY).toString('base64'), mimeType: 'image/jpeg' };
}

async function captureDisplay(display: Electron.Display): Promise<Electron.NativeImage> {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: physicalCaptureSize(display),
  });
  const source =
    sources.find((entry) => entry.display_id === String(display.id)) ??
    sources.find((entry) => !entry.thumbnail.isEmpty());
  if (!source || source.thumbnail.isEmpty()) {
    throw new ComputerUseRefused(
      'permission',
      'No screen content came back. Check Screen Recording for this app in System Settings, then relaunch.',
    );
  }
  return source.thumbnail;
}

/**
 * Typing the user's own dictation needs only Accessibility: nothing is read
 * from the screen, so Screen Recording is not asked for.
 */
function requireInputAccess(): void {
  const support = computerUseSupport();
  if (!support.supported) throw new ComputerUseRefused('unsupported', support.reason);
  if (!systemPreferences.isTrustedAccessibilityClient(false)) {
    throw new ComputerUseRefused(
      'permission',
      'Accessibility is off for this app, so it cannot type into other apps. Turn it on in System Settings > Privacy & Security > Accessibility.',
    );
  }
}

export async function applicationTakingInput(): Promise<
  (ScreenApplication & { secureInput: boolean }) | null
> {
  requireInputAccess();
  const raw = (await sendToHelper({ action: 'front' }))['front'];
  const app = readScreenApplication(raw);
  if (!app) return null;
  const secureInput =
    typeof raw === 'object' &&
    raw !== null &&
    (raw as Record<string, unknown>)['secureInput'] === true;
  return { ...app, secureInput };
}

/**
 * Whether the app in front holds macOS secure input, read for screen recording
 * alone: the helper's `front` answer needs no Accessibility, so this asks for
 * none. A reply that names no front app cannot vouch for anything and throws,
 * so a caller that fails closed treats it as secure input on.
 */
export async function secureInputActive(): Promise<boolean> {
  const support = computerUseSupport();
  if (!support.supported) throw new ComputerUseRefused('unsupported', support.reason);
  const raw = (await sendToHelper({ action: 'front' }))['front'];
  if (
    typeof raw !== 'object' ||
    raw === null ||
    typeof (raw as Record<string, unknown>)['app'] !== 'string'
  ) {
    throw new ComputerUseRefused('failed', 'The input helper could not read the app in front.');
  }
  return (raw as Record<string, unknown>)['secureInput'] === true;
}

export async function typeForUser(text: string): Promise<void> {
  requireInputAccess();
  await sendToHelper({ action: 'type', text });
}

export async function readFrontWindow(): Promise<FrontWindowReading> {
  requireAvailable();
  const payload = await sendToHelper({ action: 'front' });
  const raw = payload['front'];
  return {
    front: readDeviceFrontWindow(raw),
    secureInput:
      typeof raw === 'object' &&
      raw !== null &&
      (raw as Record<string, unknown>)['secureInput'] === true,
  };
}

export async function frontWindowIdOutside(pid: number): Promise<number | null> {
  if (!computerUseSupport().supported) return null;
  const payload = await sendToHelper({ action: 'front', excludePid: pid });
  const front = payload['front'];
  const windowId =
    typeof front === 'object' && front !== null
      ? (front as Record<string, unknown>)['windowId']
      : undefined;
  return typeof windowId === 'number' ? windowId : null;
}

export interface ScreenApplication {
  name: string;
  bundleId: string | null;
  pid: number | null;
}

const MENU_BAR_OWNER = 'Window Server';

const DESKTOP_OWNER: ScreenApplication = {
  name: 'Finder',
  bundleId: 'com.apple.finder',
  pid: null,
};

function readScreenApplication(raw: unknown): ScreenApplication | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const name = typeof record['app'] === 'string' ? record['app'].trim() : '';
  if (!name) return null;
  return {
    name,
    bundleId: typeof record['bundleId'] === 'string' ? record['bundleId'] : null,
    pid: typeof record['pid'] === 'number' ? record['pid'] : null,
  };
}

export async function applicationInFront(): Promise<ScreenApplication | null> {
  requireAvailable();
  return readScreenApplication((await sendToHelper({ action: 'front' }))['front']);
}

export async function applicationAt(x: number, y: number): Promise<ScreenApplication | null> {
  requireAvailable();
  const payload = await sendToHelper({ action: 'at', ...toDisplayPoint(x, y) });
  const hit = readScreenApplication(payload['at']);
  if (!hit) return DESKTOP_OWNER;
  return hit.name === MENU_BAR_OWNER ? applicationInFront() : hit;
}

async function frontOrNull(): Promise<DeviceFrontWindow | null> {
  try {
    return (await readFrontWindow()).front;
  } catch {
    return null;
  }
}

export async function captureScreen(displayId?: number): Promise<ScreenCapture> {
  requireAvailable();
  const display = targetDisplay(displayId);
  const full = await captureDisplay(display);
  const frameWidth = Math.min(display.size.width, MAX_FRAME_WIDTH);
  const resized =
    frameWidth === full.getSize().width
      ? full
      : full.resize({ width: frameWidth, quality: 'good' });
  const size = resized.getSize();
  noteFrame(resized);
  lastFrame = {
    displayId: display.id,
    bounds: display.bounds,
    frameWidth: size.width,
    frameHeight: size.height,
  };
  return {
    ...encode(resized),
    width: size.width,
    height: size.height,
    scaleFactor: display.scaleFactor,
    displayName: display.label || 'the main screen',
    displayId: display.id,
    displays: connectedDisplays(),
    front: await frontOrNull(),
  };
}

export async function captureRegion(region: DeviceStepRegion): Promise<ScreenCapture> {
  requireAvailable();
  const display = targetDisplay();
  const full = await captureDisplay(display);
  const frame = lastFrame ?? {
    displayId: display.id,
    bounds: display.bounds,
    frameWidth: Math.min(display.size.width, MAX_FRAME_WIDTH),
    frameHeight: Math.round(
      (Math.min(display.size.width, MAX_FRAME_WIDTH) / display.size.width) * display.size.height,
    ),
  };
  const captured = full.getSize();
  const scale = captured.width / frame.frameWidth;
  const cropped = full.crop({
    x: Math.max(0, Math.min(captured.width - 1, Math.round(region.x * scale))),
    y: Math.max(0, Math.min(captured.height - 1, Math.round(region.y * scale))),
    width: Math.max(1, Math.min(captured.width, Math.round(region.width * scale))),
    height: Math.max(1, Math.min(captured.height, Math.round(region.height * scale))),
  });
  const bounded =
    cropped.getSize().width > MAX_FRAME_WIDTH
      ? cropped.resize({ width: MAX_FRAME_WIDTH, quality: 'good' })
      : cropped;
  const size = bounded.getSize();
  return {
    ...encode(bounded),
    width: size.width,
    height: size.height,
    scaleFactor: display.scaleFactor,
    displayName: display.label || 'the main screen',
    displayId: display.id,
    displays: connectedDisplays(),
    front: await frontOrNull(),
  };
}

/**
 * Turns a point in the last screenshot's frame into a point on the display.
 *
 * Without a screenshot there is no frame to read the point against, so the step
 * is refused: guessing a display would put a click somewhere the model never
 * looked.
 */
function toDisplayPoint(x: number, y: number): { x: number; y: number } {
  if (!lastFrame) {
    throw new ComputerUseRefused(
      'failed',
      'Take a screenshot first: there is no picture to read those coordinates against.',
    );
  }
  const scaleX = lastFrame.bounds.width / lastFrame.frameWidth;
  const scaleY = lastFrame.bounds.height / lastFrame.frameHeight;
  return {
    x: Math.round(lastFrame.bounds.x + x * scaleX),
    y: Math.round(lastFrame.bounds.y + y * scaleY),
  };
}

export async function movePointer(x: number, y: number): Promise<true> {
  requireAvailable();
  await sendToHelper({ action: 'move', ...toDisplayPoint(x, y) });
  return true;
}

export async function clickPointer(
  x: number,
  y: number,
  button: DeviceMouseButton,
  count: number,
): Promise<true> {
  requireAvailable();
  await sendToHelper({ action: 'click', ...toDisplayPoint(x, y), button, count });
  return true;
}

export async function dragPointer(x: number, y: number, toX: number, toY: number): Promise<true> {
  requireAvailable();
  const from = toDisplayPoint(x, y);
  const to = toDisplayPoint(toX, toY);
  await sendToHelper({ action: 'drag', x: from.x, y: from.y, toX: to.x, toY: to.y });
  return true;
}

export async function scrollPointer(
  x: number,
  y: number,
  deltaX: number,
  deltaY: number,
): Promise<true> {
  requireAvailable();
  await sendToHelper({ action: 'scroll', ...toDisplayPoint(x, y), deltaX, deltaY });
  return true;
}

export async function typeText(text: string): Promise<true> {
  requireAvailable();
  await sendToHelper({ action: 'type', text });
  return true;
}

export async function pressKey(key: string, modifiers: DeviceKeyModifier[]): Promise<true> {
  requireAvailable();
  await sendToHelper({ action: 'key', key, modifiers });
  return true;
}

export function waitFor(ms: number): Promise<true> {
  return new Promise((resolve) => setTimeout(() => resolve(true), ms));
}

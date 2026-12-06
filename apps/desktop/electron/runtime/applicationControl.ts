import type { BrowserWindow } from 'electron';
import type { PermissionScope, PermissionState } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  ComputerUseRefused,
  applicationAt,
  applicationInFront,
  type ScreenApplication,
} from './computerUseService';
import { askUserDuringRun, confirmScreenStepStillWanted } from './computerUseSession';
import { getPermissionState, requestPermission } from './permissionManager';

type StepArgs = Record<string, unknown>;

const SHELL_APPS: ReadonlySet<string> = new Set([
  'com.apple.Terminal',
  'com.googlecode.iterm2',
  'dev.warp.Warp-Stable',
  'com.mitchellh.ghostty',
  'net.kovidgoyal.kitty',
  'org.alacritty',
  'com.github.wez.wezterm',
  'co.zeit.hyper',
  'com.microsoft.VSCode',
  'com.microsoft.VSCodeInsiders',
  'com.todesktop.230313mzl4w4u92',
  'com.exafunction.windsurf',
  'dev.zed.Zed',
  'com.apple.dt.Xcode',
  'com.sublimetext.4',
]);

const SHELL_APP_PREFIXES: readonly string[] = ['com.jetbrains.'];

const FILE_MANAGER = 'com.apple.finder';
const SYSTEM_SETTINGS = 'com.apple.systempreferences';

const OWN_WINDOW_REFUSED = `That spot is on ${PRODUCT_NAMES.desktop}'s own window, which AGI does not control. Take a new screenshot and work in the app you mean.`;

const OWN_FRONT_REFUSED = `${PRODUCT_NAMES.desktop} is in front, so typing would land in its own window. Click the app you want to type in first.`;

const NO_APP_REFUSED =
  'AGI could not tell which app this step would reach, so it did not run. Click the app you want to work in, take a new screenshot and try again.';

const KEYBOARD_STEPS: ReadonlySet<string> = new Set(['computer_type', 'computer_key']);

function isShellApp(bundleId: string): boolean {
  return (
    SHELL_APPS.has(bundleId) || SHELL_APP_PREFIXES.some((prefix) => bundleId.startsWith(prefix))
  );
}

function reachWarning(app: ScreenApplication): string | null {
  if (!app.bundleId) return null;
  if (isShellApp(app.bundleId)) {
    return `${app.name} runs commands, so controlling it is the same as letting ${PRODUCT_NAMES.desktop} run any command on this computer.`;
  }
  if (app.bundleId === FILE_MANAGER) {
    return 'Finder can open, move and delete any file you can, so controlling it reaches every file on this computer.';
  }
  if (app.bundleId === SYSTEM_SETTINGS) {
    return 'System Settings changes how this computer is set up, including its privacy and security settings.';
  }
  return null;
}

function promptReason(app: ScreenApplication): string {
  const base = `While it uses your computer, ${PRODUCT_NAMES.desktop} can click, type and scroll in ${app.name}. It asks again before it touches any other app.`;
  const warning = reachWarning(app);
  return warning ? `${base}\n\n${warning}` : base;
}

function refusal(app: ScreenApplication): string {
  return `The user has not allowed AGI to control ${app.name}, so this step did not run. Work in an app they have allowed, or ask them to allow ${app.name}.`;
}

function scopeFor(app: ScreenApplication): PermissionScope {
  return { kind: 'application', target: app.bundleId ?? app.name };
}

function coordinate(args: StepArgs, key: string): number {
  const value = args[key];
  return typeof value === 'number' ? value : Number.NaN;
}

async function targetsOf(
  command: string,
  args: StepArgs,
): Promise<Array<ScreenApplication | null>> {
  switch (command) {
    case 'computer_click':
    case 'computer_scroll':
      return [await applicationAt(coordinate(args, 'x'), coordinate(args, 'y'))];
    case 'computer_drag':
      return [
        await applicationAt(coordinate(args, 'x'), coordinate(args, 'y')),
        await applicationAt(coordinate(args, 'toX'), coordinate(args, 'toY')),
      ];
    case 'computer_type':
    case 'computer_key':
      return [await applicationInFront()];
    default:
      return [];
  }
}

async function answerFor(
  window: BrowserWindow | null,
  app: ScreenApplication,
  scope: PermissionScope,
): Promise<PermissionState> {
  const state = getPermissionState('application.control', scope);
  if (state !== 'prompt') return state;
  return askUserDuringRun(window, () =>
    requestPermission(window, 'application.control', scope, promptReason(app), {
      objectPhrase: `control ${app.name}`,
      targetLabel: app.name,
      offerNeverAllow: true,
    }),
  );
}

/**
 * Asks about one app before a step reaches it. Nothing that touches the app may
 * run unless this returns, so a refusal, a closed prompt or a run stopped while
 * the prompt was open all leave the app untouched.
 */
export async function gateApplication(
  window: BrowserWindow | null,
  command: string,
  app: ScreenApplication,
): Promise<void> {
  const state = await answerFor(window, app, scopeFor(app));
  await confirmScreenStepStillWanted(command);
  if (state !== 'granted') throw new ComputerUseRefused('permission', refusal(app));
}

function refuseOwnWindow(command: string, app: ScreenApplication): void {
  if (app.pid === process.pid) {
    throw new ComputerUseRefused(
      'failed',
      KEYBOARD_STEPS.has(command) ? OWN_FRONT_REFUSED : OWN_WINDOW_REFUSED,
    );
  }
}

function targetKey(app: ScreenApplication): string {
  return scopeFor(app).target ?? app.name;
}

export async function gateApplications(
  window: BrowserWindow | null,
  command: string,
  args: StepArgs,
): Promise<ReadonlySet<string>> {
  const asked = new Set<string>();
  for (const app of await targetsOf(command, args)) {
    if (!app) throw new ComputerUseRefused('failed', NO_APP_REFUSED);
    refuseOwnWindow(command, app);
    const key = targetKey(app);
    if (asked.has(key)) continue;
    asked.add(key);
    await gateApplication(window, command, app);
  }
  return asked;
}

/**
 * Prompts and reviews are awaited after the apps are approved, so the app a
 * step reaches can change meanwhile. This reads the targets again just before
 * the input and refuses any app that was not approved or is no longer allowed.
 * A target that cannot be named is refused too: no app means no approval to
 * check, and the input would still land somewhere.
 */
export async function confirmApplicationsUnchanged(
  command: string,
  args: StepArgs,
  approved: ReadonlySet<string>,
): Promise<void> {
  for (const app of await targetsOf(command, args)) {
    if (!app) throw new ComputerUseRefused('failed', NO_APP_REFUSED);
    refuseOwnWindow(command, app);
    if (!approved.has(targetKey(app))) {
      throw new ComputerUseRefused(
        'failed',
        `${app.name} is now where this step would land, and it was not the app you allowed, so the step did not run. Take a new screenshot and try again.`,
      );
    }
    if (getPermissionState('application.control', scopeFor(app)) !== 'granted') {
      throw new ComputerUseRefused('permission', refusal(app));
    }
  }
}

import 'server-only';

import { posix } from 'node:path';

import {
  DeviceStepRefused,
  MAX_DEVICE_STEP_RESULT_LENGTH,
  planDeviceStep,
  type DeviceKeyModifier,
  type DeviceStepRequest,
} from '@agiworkforce/local-runtime-contract';

import {
  AGENT_HOME_DISPLAY,
  AGENT_HOME_SCREEN,
  touchAgentHome,
  wakeAgentHome,
  type AgentHomeSandbox,
  type AgentHomeWake,
} from '@/lib/e2b/agent-home';
import { readAgentHomeControl, type AgentHomeControlRead } from '@/lib/e2b/agent-home-control';
import { AGENT_HOME_XAUTHORITY } from '@/lib/e2b/agent-home-lockdown';
import { logger } from '@/lib/logger';

import {
  CLOUD_HOST_HOME_DIRECTORY,
  CLOUD_HOST_ROOTS,
  type CloudHostDeclaration,
} from './cloud-host';
import type { CloudComputerActionClass, WebDomainRules } from '@agiworkforce/cloud-contracts';

import { inspectCloudHostPage } from './cloud-host-inspect';
import { assessCloudHostStepOn, type CloudHostSafetyContext } from './cloud-host-safety';
import {
  cloudHostStepEntersText,
  cloudHostStepNeedsAssessment,
  isCloudHostStepTool,
} from './cloud-host-steps';

/**
 * Carries out one device step on the agent's cloud computer, inline in the tool
 * loop. The step is planned with the shared device-step contract, so its
 * arguments are bounded exactly as they are for a paired desktop.
 *
 * Screen steps run as root, which with `browser` is all the locked display
 * admits (`agent-home-lockdown.ts`); the browser is opened as user `browser`,
 * whose profile `agent` cannot read; shell and file steps run as `agent` in its
 * home, which can neither see the screen nor reach local or private addresses.
 * No model text reaches a shell unquoted.
 */

export interface CloudHostStepResult {
  content: string;
  isError: boolean;
  /** A capture of the screen the next step acts on. */
  screenshot?: { mimeType: 'image/png'; base64: string };
}

export interface CloudHostStepDeps {
  wake: (host: CloudHostDeclaration, siteRules: WebDomainRules | null) => Promise<AgentHomeWake>;
  readControl: (host: CloudHostDeclaration) => Promise<AgentHomeControlRead>;
  touch: (host: CloudHostDeclaration, sandbox: AgentHomeSandbox) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  inspect: typeof inspectCloudHostPage;
}

/** What the executor re-checks a screen step against, just before it acts. */
export interface CloudHostStepSafety extends CloudHostSafetyContext {
  /** The class the person approved this step as, when it ran through an approval. */
  approvedAction?: CloudComputerActionClass;
  /**
   * Whether text may be entered into this origin with no further ask. The gate
   * decided over the page in front at that moment, and an earlier step of the
   * same batch can have moved the browser to another site since.
   */
  textMayReachSite: (origin: string | null) => boolean;
}

const defaultDeps: CloudHostStepDeps = {
  wake: (host, siteRules) =>
    wakeAgentHome({
      userId: host.userId,
      agentId: host.agentId,
      planTier: host.planTier,
      conversationId: host.conversationId,
      siteRules,
    }),
  readControl: (host) => readAgentHomeControl(host.userId, host.agentId),
  touch: (host, sandbox) => touchAgentHome(host, sandbox),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  inspect: inspectCloudHostPage,
};

export const PERSON_HOLDS_CONTROL_MESSAGE =
  'The person has taken over the cloud computer, so this step did not run. Stop here and tell them you will continue when they hand control back.';
const CONTROL_UNAVAILABLE_MESSAGE =
  "The cloud computer's control state could not be read, so this step did not run. Try again in a moment.";
const PAGE_CHANGED_MESSAGE =
  'The page changed since this step was checked, so it did not run. Take a screenshot and try again.';
const CONTROL_CHANGED_MESSAGE =
  'The person took over the cloud computer while this step ran, so its result was discarded. Stop here until they hand control back.';

const AGENT_USER = 'agent';
const BROWSER_USER = 'browser';
const ROOT_USER = 'root';
const STEP_TIMEOUT_MS = 30_000;
const COMMAND_TIMEOUT_MS = 60_000;
const NAVIGATE_SETTLE_MS = 1_500;
const SCROLL_PIXELS_PER_CLICK = 100;
const MAX_SCROLL_CLICKS = 25;
const SCREENSHOT_PATH = '/root/agi-agent-screen.png';
const CHROME_PROFILE = '/home/browser/profile';

/** Single-quotes a value for /bin/sh so it is one literal argument. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

const X_KEYSYMS: Readonly<Record<string, string>> = {
  enter: 'Return',
  tab: 'Tab',
  escape: 'Escape',
  space: 'space',
  backspace: 'BackSpace',
  delete: 'Delete',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'Prior',
  pagedown: 'Next',
};

// The model is told the device's modifier names; on Linux the command key is
// Control, as it is for every shortcut a person would press there.
const X_MODIFIERS: Readonly<Record<DeviceKeyModifier, string>> = {
  command: 'ctrl',
  control: 'ctrl',
  option: 'alt',
  shift: 'shift',
};

export function xKeyCombo(key: string, modifiers: readonly DeviceKeyModifier[] = []): string {
  const named = X_KEYSYMS[key] ?? (/^f\d{1,2}$/.test(key) ? key.toUpperCase() : null);
  const keysym = named ?? key;
  return [...new Set(modifiers.map((modifier) => X_MODIFIERS[modifier]))].concat(keysym).join('+');
}

/** The path inside the agent's home a file step names, or null when it would leave it. */
export function homePath(path: string | undefined): string | null {
  const relative = (path ?? '').replace(/^\/+/, '');
  const resolved = posix.normalize(posix.join(CLOUD_HOST_HOME_DIRECTORY, relative));
  if (
    resolved !== CLOUD_HOST_HOME_DIRECTORY &&
    !resolved.startsWith(`${CLOUD_HOST_HOME_DIRECTORY}/`)
  ) {
    return null;
  }
  return resolved;
}

function truncate(text: string): string {
  return text.length > MAX_DEVICE_STEP_RESULT_LENGTH
    ? `${text.slice(0, MAX_DEVICE_STEP_RESULT_LENGTH)}\n[truncated]`
    : text;
}

function screenEnv(): Record<string, string> {
  // The sandbox's own environment does not survive a filesystem-only resume,
  // so the display and root's cookie for it go with every screen command.
  return { DISPLAY: AGENT_HOME_DISPLAY, XAUTHORITY: AGENT_HOME_XAUTHORITY };
}

async function xdotool(sandbox: AgentHomeSandbox, args: string): Promise<void> {
  const result = await sandbox.commands.run(`/usr/bin/xdotool ${args}`, {
    user: ROOT_USER,
    envs: screenEnv(),
    timeoutMs: STEP_TIMEOUT_MS,
  });
  if (result.exitCode !== 0) throw new Error(result.stderr || 'xdotool failed');
}

async function captureScreen(sandbox: AgentHomeSandbox): Promise<string> {
  await sandbox.commands.run(`/usr/bin/scrot --overwrite ${SCREENSHOT_PATH}`, {
    user: ROOT_USER,
    envs: screenEnv(),
    timeoutMs: STEP_TIMEOUT_MS,
  });
  const bytes = await sandbox.files.read(SCREENSHOT_PATH, { format: 'bytes', user: ROOT_USER });
  return Buffer.from(bytes).toString('base64');
}

function scrollClicks(delta: number): number {
  return Math.min(
    MAX_SCROLL_CLICKS,
    Math.max(1, Math.round(Math.abs(delta) / SCROLL_PIXELS_PER_CLICK)),
  );
}

async function runStep(
  sandbox: AgentHomeSandbox,
  step: DeviceStepRequest,
  sleep: (ms: number) => Promise<void>,
): Promise<CloudHostStepResult> {
  switch (step.tool) {
    case 'device_screenshot': {
      const base64 = await captureScreen(sandbox);
      return {
        content: `Screenshot of the cloud computer, ${AGENT_HOME_SCREEN.width}x${AGENT_HOME_SCREEN.height}. Coordinates are its pixels from the top left.`,
        isError: false,
        screenshot: { mimeType: 'image/png', base64 },
      };
    }
    case 'device_move':
      await xdotool(sandbox, `mousemove --sync ${step.x} ${step.y}`);
      return { content: `Moved the pointer to ${step.x}, ${step.y}.`, isError: false };
    case 'device_click': {
      const button = step.button === 'right' ? 3 : 1;
      const count = step.count ?? 1;
      await xdotool(
        sandbox,
        `mousemove --sync ${step.x} ${step.y} click --repeat ${count} ${button}`,
      );
      return { content: `Clicked at ${step.x}, ${step.y}.`, isError: false };
    }
    case 'device_drag':
      await xdotool(
        sandbox,
        `mousemove --sync ${step.x} ${step.y} mousedown 1 mousemove --sync ${step.toX} ${step.toY} mouseup 1`,
      );
      return { content: `Dragged to ${step.toX}, ${step.toY}.`, isError: false };
    case 'device_scroll': {
      const parts = [`mousemove --sync ${step.x} ${step.y}`];
      if (step.deltaY)
        parts.push(`click --repeat ${scrollClicks(step.deltaY)} ${step.deltaY > 0 ? 5 : 4}`);
      if (step.deltaX)
        parts.push(`click --repeat ${scrollClicks(step.deltaX)} ${step.deltaX > 0 ? 7 : 6}`);
      await xdotool(sandbox, parts.join(' '));
      return { content: `Scrolled at ${step.x}, ${step.y}.`, isError: false };
    }
    case 'device_type':
      await xdotool(sandbox, `type --delay 12 -- ${shellQuote(step.text ?? '')}`);
      return { content: 'Typed the text.', isError: false };
    case 'device_key':
      await xdotool(sandbox, `key -- ${shellQuote(xKeyCombo(step.key ?? '', step.modifiers))}`);
      return { content: `Pressed ${xKeyCombo(step.key ?? '', step.modifiers)}.`, isError: false };
    case 'device_wait':
      await sleep(step.ms ?? 0);
      return { content: `Waited ${step.ms ?? 0} ms.`, isError: false };
    case 'device_browser_navigate': {
      const url = step.url ?? '';
      await sandbox.commands.run(
        `/usr/sbin/runuser -u ${BROWSER_USER} -- /usr/bin/env DISPLAY=${AGENT_HOME_DISPLAY} HOME=/home/${BROWSER_USER} XAUTHORITY=/home/${BROWSER_USER}/.Xauthority /usr/bin/google-chrome --user-data-dir=${CHROME_PROFILE} -- ${shellQuote(url)} </dev/null >/dev/null 2>&1 &`,
        { user: ROOT_USER, envs: screenEnv(), timeoutMs: STEP_TIMEOUT_MS },
      );
      await sleep(NAVIGATE_SETTLE_MS);
      return {
        content: `Opened ${url} in a new tab. Take a screenshot to see the page.`,
        isError: false,
      };
    }
    case 'device_read_file': {
      const path = homePath(step.path);
      if (!path) return { content: 'That path is outside the home folder.', isError: true };
      const text = await sandbox.files.read(path, { user: AGENT_USER });
      return { content: truncate(text), isError: false };
    }
    case 'device_list_folder': {
      const path = homePath(step.path);
      if (!path) return { content: 'That path is outside the home folder.', isError: true };
      const entries = await sandbox.files.list(path, { user: AGENT_USER });
      const listed = entries.map((entry) => (entry.type === 'dir' ? `${entry.name}/` : entry.name));
      return { content: listed.length > 0 ? listed.join('\n') : '(empty folder)', isError: false };
    }
    case 'device_write_file': {
      const path = homePath(step.path);
      if (!path) return { content: 'That path is outside the home folder.', isError: true };
      await sandbox.files.write(path, step.text ?? '', { user: AGENT_USER });
      return {
        content: `Wrote ${posix.relative(CLOUD_HOST_HOME_DIRECTORY, path)}.`,
        isError: false,
      };
    }
    case 'device_run_command': {
      const cwd = homePath(step.path) ?? CLOUD_HOST_HOME_DIRECTORY;
      try {
        const result = await sandbox.commands.run(step.command ?? '', {
          user: AGENT_USER,
          cwd,
          timeoutMs: COMMAND_TIMEOUT_MS,
        });
        const output = [result.stdout, result.stderr].filter(Boolean).join('\n') || '(no output)';
        return {
          content: truncate(
            result.exitCode === 0 ? output : `${output}\nExit status ${result.exitCode}`,
          ),
          isError: result.exitCode !== 0,
        };
      } catch (err) {
        const failed = err as { stdout?: string; stderr?: string; exitCode?: number };
        const output = [failed.stdout, failed.stderr].filter(Boolean).join('\n') || '(no output)';
        return {
          content: truncate(`${output}\nExit status ${failed.exitCode ?? 'unknown'}`),
          isError: true,
        };
      }
    }
    default:
      return { content: `${step.tool} does not run on the cloud computer.`, isError: true };
  }
}

/**
 * Runs one step. The control lock is read before the computer is woken and
 * again after the step: a step never starts while the person holds control,
 * and one the person interrupted by taking over returns no screen. A step
 * whose effect depends on the page is read again against the page in front
 * just before it acts, whatever the gate decided earlier: it runs only if it
 * still runs unasked, or still reads as the class the person approved.
 */
export async function executeCloudHostStep(
  host: CloudHostDeclaration,
  call: { qualifiedName: string; args: Record<string, unknown> },
  deps: CloudHostStepDeps = defaultDeps,
  safety: CloudHostStepSafety,
): Promise<CloudHostStepResult> {
  if (!isCloudHostStepTool(call.qualifiedName)) {
    return { content: `${call.qualifiedName} does not run on the cloud computer.`, isError: true };
  }
  let step: DeviceStepRequest;
  try {
    step = planDeviceStep(call.qualifiedName, call.args, CLOUD_HOST_ROOTS);
  } catch (error) {
    if (error instanceof DeviceStepRefused) return { content: error.message, isError: true };
    throw error;
  }

  const before = await deps.readControl(host);
  if (!before.ok) return { content: CONTROL_UNAVAILABLE_MESSAGE, isError: true };
  if (before.control.holder === 'person')
    return { content: PERSON_HOLDS_CONTROL_MESSAGE, isError: true };

  const woken = await deps.wake(host, safety.siteRules ?? null);
  if (!woken.ok) return { content: woken.message, isError: true };

  if (cloudHostStepNeedsAssessment(step.tool)) {
    const assessment = await assessCloudHostStepOn(woken.sandbox, host, step, safety, deps.inspect);
    if (assessment.disposition === 'never' || assessment.disposition === 'take_over') {
      return { content: assessment.message ?? PAGE_CHANGED_MESSAGE, isError: true };
    }
    if (assessment.disposition === 'ask' && safety.approvedAction !== assessment.actionClass) {
      return { content: PAGE_CHANGED_MESSAGE, isError: true };
    }
    if (
      cloudHostStepEntersText(call.qualifiedName, call.args) &&
      !safety.textMayReachSite(assessment.target?.origin ?? null)
    ) {
      return { content: PAGE_CHANGED_MESSAGE, isError: true };
    }
  }

  let result: CloudHostStepResult;
  try {
    result = await runStep(woken.sandbox, step, deps.sleep);
  } catch (err) {
    logger.warn({ err, tool: step.tool, agentId: host.agentId }, '[cloud-host] step failed');
    result = { content: 'The step could not be carried out on the cloud computer.', isError: true };
  }
  await deps.touch(host, woken.sandbox);

  const after = await deps.readControl(host);
  if (!after.ok || after.control.epoch !== before.control.epoch) {
    return { content: CONTROL_CHANGED_MESSAGE, isError: true };
  }
  return result;
}

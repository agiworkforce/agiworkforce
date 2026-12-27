import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_REASONING_EFFORTS,
  DEVELOPER_REASONING_EFFORT_LABELS,
  type DeveloperReasoningEffort,
} from '@agiworkforce/local-runtime-contract';
import * as vscode from 'vscode';
import { recordFailure } from '../../core/subsystemHealth';
import { openedFromNotice } from '../../platform/selfOpenedQuestion';

export type ExtensionAgentMode = 'ask' | 'auto' | 'plan' | 'bypass';
export type ExtensionAgentEffort = DeveloperReasoningEffort;

const BYPASS_CONSENT_KEY = 'agiWorkforce.agentMode.bypassConsentVersion';
const BYPASS_CONSENT_VERSION = 2;
const MAX_BYPASS_CONSENT_KEY = 'agiWorkforce.agentMode.maxBypassConsentVersion';
const MAX_BYPASS_CONSENT_VERSION = 2;

const BYPASS_QUESTION = 'Turn on Bypass Permissions?';
const MAX_BYPASS_QUESTION = 'Use Max reasoning with Bypass Permissions?';
export const BYPASS_CONFIRM_ACTION = 'Turn On Bypass Permissions';
export const BYPASS_CANCEL_ACTION = 'Cancel';
export const MAX_BYPASS_CONFIRM_ACTION = 'Use Max with Bypass Permissions';
export const MAX_BYPASS_CANCEL_ACTION = 'Keep Safer Settings';

interface WorkspaceConsentRecord {
  version: number;
  workspace: string;
}

let bypassConsentWorkspace: string | undefined;
let maxBypassConsentWorkspace: string | undefined;
let trustedConfigurationWrites = 0;
let trustedEffortWrites = 0;
let reconciliationQueue = Promise.resolve();
let latestBypassOffer = 0;
let latestMaxBypassOffer = 0;

const bypassConsentChanged = new vscode.EventEmitter<void>();
export const onDidChangeBypassConsent = bypassConsentChanged.event;

function workspaceIdentity(): string {
  const workspaceFile = vscode.workspace.workspaceFile;
  if (workspaceFile) return `workspace:${workspaceFile.toString()}`;
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) return 'window:no-folder';
  return `folders:${folders
    .map((folder) => folder.uri.toString())
    .sort()
    .join(' ')}`;
}

function workspaceLabel(): string {
  const name = vscode.workspace.name;
  return name ? `the "${name}" workspace` : 'this window';
}

function grantsConsent(record: unknown, version: number): boolean {
  const consent = record as WorkspaceConsentRecord | undefined;
  return consent?.version === version && consent.workspace === workspaceIdentity();
}

function hasBypassConsent(): boolean {
  return bypassConsentWorkspace !== undefined && bypassConsentWorkspace === workspaceIdentity();
}

function hasMaxBypassConsent(): boolean {
  return (
    maxBypassConsentWorkspace !== undefined && maxBypassConsentWorkspace === workspaceIdentity()
  );
}

function configuredAgentMode(): ExtensionAgentMode {
  const value = vscode.workspace.getConfiguration('agiWorkforce').get<string>('agent.mode', 'auto');
  return value === 'ask' || value === 'auto' || value === 'plan' || value === 'bypass'
    ? value
    : 'auto';
}

function configuredAgentEffort(): ExtensionAgentEffort {
  const value = vscode.workspace
    .getConfiguration('agiWorkforce')
    .get<string>('agent.effort', 'medium');
  return DEVELOPER_REASONING_EFFORTS.find((effort) => effort === value) ?? 'medium';
}

async function persistBypassConsent(
  context: vscode.ExtensionContext,
  active: boolean,
): Promise<void> {
  const workspace = workspaceIdentity();
  const before = bypassConsentWorkspace;
  bypassConsentWorkspace = active ? workspace : undefined;
  if (before !== bypassConsentWorkspace) bypassConsentChanged.fire();
  await context.workspaceState.update(
    BYPASS_CONSENT_KEY,
    active
      ? ({ version: BYPASS_CONSENT_VERSION, workspace } satisfies WorkspaceConsentRecord)
      : undefined,
  );
}

async function persistMaxBypassConsent(
  context: vscode.ExtensionContext,
  active: boolean,
): Promise<void> {
  const workspace = workspaceIdentity();
  maxBypassConsentWorkspace = active ? workspace : undefined;
  await context.workspaceState.update(
    MAX_BYPASS_CONSENT_KEY,
    active
      ? ({ version: MAX_BYPASS_CONSENT_VERSION, workspace } satisfies WorkspaceConsentRecord)
      : undefined,
  );
}

async function writeAgentMode(mode: ExtensionAgentMode): Promise<void> {
  trustedConfigurationWrites += 1;
  try {
    await vscode.workspace
      .getConfiguration('agiWorkforce')
      .update('agent.mode', mode, vscode.ConfigurationTarget.Global);
  } finally {
    trustedConfigurationWrites -= 1;
  }
}

async function writeAgentEffort(effort: ExtensionAgentEffort): Promise<void> {
  trustedEffortWrites += 1;
  try {
    await vscode.workspace
      .getConfiguration('agiWorkforce')
      .update('agent.effort', effort, vscode.ConfigurationTarget.Global);
  } finally {
    trustedEffortWrites -= 1;
  }
}

async function confirmBypassPermissions(): Promise<boolean> {
  const cancel: vscode.MessageItem = {
    title: BYPASS_CANCEL_ACTION,
    isCloseAffordance: true,
  };
  const confirm: vscode.MessageItem = { title: BYPASS_CONFIRM_ACTION };
  const choice = await vscode.window.showWarningMessage(
    BYPASS_QUESTION,
    {
      modal: true,
      detail: `Bypass Permissions removes approval prompts from every enabled agent tool. That includes tools that read or modify the current workspace and any additional directories you already granted, terminal commands that can install software or change system settings using the app's OS-level access, network-capable commands, and configured MCP tools. It does not expand existing OS or workspace grants, but it significantly increases the risk of data loss, sensitive-data exposure, and prompt-injection attacks. You can turn it off from the mode picker or Settings. This applies only to ${workspaceLabel()}; every other project you open asks again.`,
    },
    cancel,
    confirm,
  );
  return choice?.title === BYPASS_CONFIRM_ACTION;
}

async function confirmMaxBypassCombination(): Promise<boolean> {
  const cancel: vscode.MessageItem = {
    title: MAX_BYPASS_CANCEL_ACTION,
    isCloseAffordance: true,
  };
  const confirm: vscode.MessageItem = { title: MAX_BYPASS_CONFIRM_ACTION };
  const choice = await vscode.window.showWarningMessage(
    MAX_BYPASS_QUESTION,
    {
      modal: true,
      detail:
        'This combines the largest reasoning budget with an agent that can run enabled commands, use network-capable tools, and edit granted files without asking. It can consume plan limits faster and increases the impact of mistakes or prompt-injection attacks. Keep safer settings to leave your current mode and effort unchanged.',
    },
    cancel,
    confirm,
  );
  return choice?.title === MAX_BYPASS_CONFIRM_ACTION;
}

export function initializeAgentModeConsent(context: vscode.ExtensionContext): void {
  void context.globalState.update(BYPASS_CONSENT_KEY, undefined);
  void context.globalState.update(MAX_BYPASS_CONSENT_KEY, undefined);

  const storedConsent = context.workspaceState.get(BYPASS_CONSENT_KEY);
  bypassConsentWorkspace =
    grantsConsent(storedConsent, BYPASS_CONSENT_VERSION) && configuredAgentMode() === 'bypass'
      ? workspaceIdentity()
      : undefined;
  if (storedConsent !== undefined && bypassConsentWorkspace === undefined) {
    void context.workspaceState.update(BYPASS_CONSENT_KEY, undefined);
  }

  const storedMaxBypassConsent = context.workspaceState.get(MAX_BYPASS_CONSENT_KEY);
  maxBypassConsentWorkspace =
    grantsConsent(storedMaxBypassConsent, MAX_BYPASS_CONSENT_VERSION) &&
    hasBypassConsent() &&
    configuredAgentEffort() === 'max'
      ? workspaceIdentity()
      : undefined;
  if (storedMaxBypassConsent !== undefined && maxBypassConsentWorkspace === undefined) {
    void context.workspaceState.update(MAX_BYPASS_CONSENT_KEY, undefined);
  }

  trustedConfigurationWrites = 0;
  trustedEffortWrites = 0;
  reconciliationQueue = Promise.resolve();
}

export function enforceAgentModeConsent(mode: ExtensionAgentMode): ExtensionAgentMode {
  return mode === 'bypass' && !hasBypassConsent() ? 'auto' : mode;
}

export async function setAgentModeWithConsent(
  context: vscode.ExtensionContext,
  mode: ExtensionAgentMode,
  effort: ExtensionAgentEffort = configuredAgentEffort(),
): Promise<boolean> {
  const current = configuredAgentMode();
  const targetUsesMaxBypass = mode === 'bypass' && effort === 'max';
  const needsBypassConsent = mode === 'bypass' && (current !== 'bypass' || !hasBypassConsent());

  if (needsBypassConsent) {
    if (!(await confirmBypassPermissions())) return false;
  }
  if (targetUsesMaxBypass && !hasMaxBypassConsent()) {
    if (!(await confirmMaxBypassCombination())) return false;
  }

  await persistBypassConsent(context, mode === 'bypass');
  await persistMaxBypassConsent(context, targetUsesMaxBypass);

  await writeAgentMode(mode);
  return true;
}

export async function approveAgentEffortForMode(
  context: vscode.ExtensionContext,
  effort: ExtensionAgentEffort,
  mode: ExtensionAgentMode,
): Promise<boolean> {
  const targetUsesMaxBypass = effort === 'max' && enforceAgentModeConsent(mode) === 'bypass';

  if (targetUsesMaxBypass && !hasMaxBypassConsent()) {
    if (!(await confirmMaxBypassCombination())) return false;
  }

  await persistMaxBypassConsent(context, targetUsesMaxBypass);
  return true;
}

export function allowedAgentEffort(
  effort: ExtensionAgentEffort,
  mode: ExtensionAgentMode,
): ExtensionAgentEffort {
  return effort === 'max' && mode === 'bypass' && !hasMaxBypassConsent() ? 'high' : effort;
}

export async function setAgentEffortWithConsent(
  context: vscode.ExtensionContext,
  effort: ExtensionAgentEffort,
): Promise<boolean> {
  if (!(await approveAgentEffortForMode(context, effort, configuredAgentMode()))) return false;
  await writeAgentEffort(effort);
  return true;
}

/**
 * Asks about a mode that was written into the settings and refused. The notice can stay unanswered
 * for hours, so nothing waits for it, and what it asks is judged by what is set once it is opened.
 */
async function offerRefusedBypass(context: vscode.ExtensionContext): Promise<void> {
  const offer = ++latestBypassOffer;
  const opened = await openedFromNotice(BYPASS_QUESTION);
  if (offer !== latestBypassOffer || hasBypassConsent()) return;
  if (opened && (await setAgentModeWithConsent(context, 'bypass'))) return;

  vscode.window.showInformationMessage(
    `${PRODUCT_NAMES.code} is set to ${DEVELOPER_AGENT_MODE_LABELS[configuredAgentMode()]}. ${DEVELOPER_AGENT_MODE_LABELS.bypass} was not turned on.`,
  );
}

async function offerRefusedMaxBypass(context: vscode.ExtensionContext): Promise<void> {
  const offer = ++latestMaxBypassOffer;
  const opened = await openedFromNotice(MAX_BYPASS_QUESTION);
  if (offer !== latestMaxBypassOffer || hasMaxBypassConsent()) return;
  const bypassIsOn = enforceAgentModeConsent(configuredAgentMode()) === 'bypass';
  if (opened && bypassIsOn && (await setAgentEffortWithConsent(context, 'max'))) return;

  vscode.window.showInformationMessage(
    `${PRODUCT_NAMES.code} kept ${DEVELOPER_REASONING_EFFORT_LABELS[configuredAgentEffort()]} reasoning effort. Max with Bypass Permissions was not enabled.`,
  );
}

function recordOfferFailure(error: unknown): void {
  recordFailure('agent-mode-consent', error);
}

export async function reconcileAgentModeConsent(context: vscode.ExtensionContext): Promise<void> {
  const configured = configuredAgentMode();
  if (configured !== 'bypass') {
    if (bypassConsentWorkspace !== undefined) await persistBypassConsent(context, false);
    return;
  }
  if (hasBypassConsent() || trustedConfigurationWrites > 0) return;

  await writeAgentMode('auto');
  void offerRefusedBypass(context).catch(recordOfferFailure);
}

export async function reconcileAgentEffortConsent(context: vscode.ExtensionContext): Promise<void> {
  const usesMaxBypass =
    configuredAgentEffort() === 'max' &&
    enforceAgentModeConsent(configuredAgentMode()) === 'bypass';

  if (!usesMaxBypass) {
    if (maxBypassConsentWorkspace !== undefined) await persistMaxBypassConsent(context, false);
    return;
  }
  if (hasMaxBypassConsent() || trustedEffortWrites > 0) return;

  await writeAgentEffort('high');
  void offerRefusedMaxBypass(context).catch(recordOfferFailure);
}

export async function reconcileAgentControlConsent(
  context: vscode.ExtensionContext,
): Promise<void> {
  const reconciliation = reconciliationQueue.then(async () => {
    await reconcileAgentModeConsent(context);
    await reconcileAgentEffortConsent(context);
  });
  reconciliationQueue = reconciliation.catch(() => undefined);
  return reconciliation;
}

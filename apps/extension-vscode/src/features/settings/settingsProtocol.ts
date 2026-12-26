import { z } from 'zod';
import { DEVELOPER_REASONING_EFFORTS } from '@agiworkforce/local-runtime-contract';
import {
  SETTINGS_PANEL_SETTING_KEYS,
  type ConfigSettingUpdate,
  type ExtensionSettingsSnapshot,
  type MutableConfigKey,
  type MutableConfigValues,
} from '../../platform/config';
import type { CustomInstructionScope, InstructionContextSnapshot } from '../instructions';
import { MAX_CUSTOM_INSTRUCTION_CHARS } from '../instructions';
import type { AccountIdentity, TierInfo } from '../../utils/api';
import type { UsageHistorySummary, UsageWindowRow } from '../../data/usagePresentation';

export const SETTINGS_SECTIONS = [
  'general',
  'configuration',
  'personalization',
  'usage',
  'mcp',
  'hooks',
  'plugins',
  'skills',
  'account',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const SETTINGS_COMMANDS = [
  'openRawSettings',
  'selectModel',
  'showAccountUsage',
  'signIn',
  'signOut',
  'manageAccount',
  'manageUsage',
  'manageBilling',
  'viewPlans',
  'manageConnectors',
  'manageTeam',
  'openDocs',
  'openAgentConfig',
  'restartLocalRuntime',
  'openConfigDocs',
  'openInstructionDocs',
  'openMemory',
  'openPrivacySettings',
  'openSubprocessors',
  'showPlugins',
  'showSkills',
  'showHooks',
] as const;

export type SettingsCommand = (typeof SETTINGS_COMMANDS)[number];

export const SETTINGS_LOCAL_CAPABILITY_KINDS = ['mcp', 'plugin', 'skill'] as const;

export type SettingsLocalCapabilityKind = (typeof SETTINGS_LOCAL_CAPABILITY_KINDS)[number];

export type SettingsCapabilityList<Row> =
  | { status: 'loading' }
  | { status: 'ready'; rows: Row[] }
  | { status: 'unavailable'; message: string };

export interface SettingsMcpServerRow {
  name: string;
  source: 'user' | 'project' | 'plugin';
  state?: string;
  enabled: boolean;
  switchable: boolean;
  inspectable: boolean;
}

export interface SettingsToggleRow {
  id: string;
  name: string;
  detail: string;
  enabled: boolean;
  switchable: boolean;
}

export interface SettingsLocalCapabilities {
  mcp: SettingsCapabilityList<SettingsMcpServerRow>;
  plugins: SettingsCapabilityList<SettingsToggleRow>;
  skills: SettingsCapabilityList<SettingsToggleRow>;
  canAddMcpServer: boolean;
}

export const LOADING_LOCAL_CAPABILITIES: SettingsLocalCapabilities = {
  mcp: { status: 'loading' },
  plugins: { status: 'loading' },
  skills: { status: 'loading' },
  canAddMcpServer: false,
};

const capabilityIdSchema = z.string().trim().min(1).max(200);

const httpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine((value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === 'https:' || protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Expected an HTTP or HTTPS URL');

const settingValueSchemas = {
  apiEndpoint: httpUrlSchema,
  model: z.string().trim().min(1).max(200),
  cliPath: z.string().trim().min(1).max(4096),
  'composer.followUpBehavior': z.enum(['queue', 'steer']),
  'composer.enterBehavior': z.enum(['enter', 'modifierIfMultiline', 'modifier']),
  'composer.escapeStops': z.boolean(),
  'chat.focusView': z.boolean(),
  continueAfterReload: z.boolean(),
  contextLines: z.number().int().min(0).max(500),
  'editorContext.autoAttach': z.boolean(),
  'editorContext.attachOpenFile': z.boolean(),
  'editorContext.saveOpenFileBeforeSend': z.boolean(),
  'editorContext.attachSelection': z.boolean(),
  respectGitIgnore: z.boolean(),
  telemetryEnabled: z.boolean(),
  hoverEnabled: z.boolean(),
  codeLensEnabled: z.boolean(),
  markAgentEdits: z.boolean(),
  autoApplyFixes: z.boolean(),
  'memory.enabled': z.boolean(),
  'inlineCompletions.enabled': z.boolean(),
  'inlineCompletions.debounceMs': z.number().int().min(50).max(2000),
  'inlineCompletions.maxLength': z.number().int().min(50).max(5000),
  'agent.mode': z.enum(['ask', 'auto', 'plan', 'bypass']),
  'agent.effort': z.enum(DEVELOPER_REASONING_EFFORTS),
  'agent.thinking': z.boolean(),
  'agent.requireShellApproval': z.boolean(),
  'context.warningPercent': z.number().int().min(0).max(100),
  archiveInactiveSessionsDays: z.number().int().min(0).max(365),
  activateOnStartup: z.boolean(),
  useTerminal: z.boolean(),
  'terminal.usePythonEnvironment': z.boolean(),
  chatLocation: z.enum(['sidebar', 'editor']),
  'chat.lockEditorGroups': z.boolean(),
} satisfies {
  [K in MutableConfigKey]: z.ZodType<MutableConfigValues[K]>;
};

const messageEnvelopeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('settings.ready') }).strict(),
  z
    .object({
      type: z.literal('settings.update'),
      key: z.string(),
      value: z.unknown(),
    })
    .strict(),
  z
    .object({
      type: z.literal('settings.command'),
      command: z.enum(SETTINGS_COMMANDS),
    })
    .strict(),
  z
    .object({
      type: z.literal('settings.instructions.update'),
      scope: z.enum(['host', 'workspace']),
      value: z.string().max(MAX_CUSTOM_INSTRUCTION_CHARS),
    })
    .strict(),
  z
    .object({
      type: z.literal('settings.capability.setEnabled'),
      kind: z.enum(SETTINGS_LOCAL_CAPABILITY_KINDS),
      id: capabilityIdSchema,
      enabled: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal('settings.mcp.add') }).strict(),
  z.object({ type: z.literal('settings.mcp.details'), name: capabilityIdSchema }).strict(),
]);

export type SettingsWebviewMessage =
  | { type: 'settings.ready' }
  | { type: 'settings.update'; update: ConfigSettingUpdate }
  | { type: 'settings.command'; command: SettingsCommand }
  | {
      type: 'settings.instructions.update';
      scope: CustomInstructionScope;
      value: string;
    }
  | {
      type: 'settings.capability.setEnabled';
      kind: SettingsLocalCapabilityKind;
      id: string;
      enabled: boolean;
    }
  | { type: 'settings.mcp.add' }
  | { type: 'settings.mcp.details'; name: string };

export interface SettingsPlanUsage {
  planLabel: string;
  windows: UsageWindowRow[];
  credits: {
    label: string;
    balance: string;
    spendability: string;
    topUpLabel: string;
  } | null;
}

export type SettingsUsageHistory =
  { status: 'ready'; summary: UsageHistorySummary } | { status: 'unavailable'; message: string };

export interface SettingsPanelState extends ExtensionSettingsSnapshot {
  accountConnected: boolean | null;
  accountStatus: 'loading' | 'signed-in' | 'signed-out' | 'expired';
  accountIdentity?: AccountIdentity;
  tierInfo?: TierInfo;
  planUsage?: SettingsPlanUsage;
  usageHistory?: SettingsUsageHistory;
  agentConfigPath: string;
  instructionContext: InstructionContextSnapshot;
  /** The default model as a reader sees it ("Auto" or a model's display name), never a catalog id. */
  modelLabel?: string;
}

export type SettingsHostMessage =
  | { type: 'settings.snapshot'; state: SettingsPanelState }
  | { type: 'settings.saved'; key: MutableConfigKey }
  | { type: 'settings.capability.saved'; message: string }
  | { type: 'settings.instructions.saved'; scope: CustomInstructionScope }
  | { type: 'settings.error'; message: string }
  | { type: 'settings.navigate'; section: SettingsSection }
  | { type: 'settings.capabilities'; capabilities: SettingsLocalCapabilities };

export function isSettingsSection(value: unknown): value is SettingsSection {
  return typeof value === 'string' && SETTINGS_SECTIONS.some((section) => section === value);
}

export function isRejectedSettingsUpdate(input: unknown): boolean {
  const envelope = messageEnvelopeSchema.safeParse(input);
  if (!envelope.success || envelope.data.type !== 'settings.update') return false;
  const key = envelope.data.key;
  return SETTINGS_PANEL_SETTING_KEYS.some((candidate) => candidate === key);
}

export function parseSettingsWebviewMessage(input: unknown): SettingsWebviewMessage | undefined {
  const parsed = messageEnvelopeSchema.safeParse(input);
  if (!parsed.success) return undefined;

  if (parsed.data.type === 'settings.ready') return parsed.data;
  if (parsed.data.type === 'settings.command') return parsed.data;
  if (parsed.data.type === 'settings.instructions.update') return parsed.data;
  if (parsed.data.type === 'settings.capability.setEnabled') return parsed.data;
  if (parsed.data.type === 'settings.mcp.add') return parsed.data;
  if (parsed.data.type === 'settings.mcp.details') return parsed.data;

  const key = parsed.data.key;
  if (!SETTINGS_PANEL_SETTING_KEYS.some((candidate) => candidate === key)) return undefined;
  const typedKey = key as MutableConfigKey;
  const value = settingValueSchemas[typedKey].safeParse(parsed.data.value);
  if (!value.success) return undefined;

  return {
    type: 'settings.update',
    update: { key: typedKey, value: value.data } as ConfigSettingUpdate,
  };
}

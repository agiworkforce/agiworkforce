import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AUTO_MODE_DESCRIPTION,
  DEVELOPER_ASK_MODE_DESCRIPTION,
} from '@agiworkforce/local-runtime-contract';
import * as vscode from 'vscode';
import * as path from 'node:path';
import type {
  AgentListResponse,
  HookListResponse,
  McpApprovalLaunch,
  McpApprovalRequest,
  McpServerListResponse,
  McpServerToolsResponse,
  PluginListResponse,
  PluginSettingsResponse,
  SkillListResponse,
} from '@agiworkforce/types/protocol';
import { noticeText } from '../../platform/noticeText';
import type {
  McpServerInspection,
  McpServerProbe,
  PermissionRule,
  PermissionRuleList,
  PluginUpdate,
  ProviderKeyList,
  SavedPermissionList,
  TrustedFolderList,
} from '../../integrations/localRuntimeClient';
import type { ExtensionAgentMode } from '../permissions/agentModeConsent';
import type {
  SettingsCapabilityList,
  SettingsLocalCapabilities,
  SettingsLocalCapabilityKind,
  SettingsMcpServerRow,
  SettingsToggleRow,
} from '../settings/settingsProtocol';
import { createAgent } from './agentAuthoring';
import { createSkill } from './skillAuthoring';
import { showSkillReview } from '../sidebar-webview/developerOutput';
import type { McpServerDetailsProvider } from './mcpServerDetails';
import { t, tPlural } from '../../l10n';
import {
  CLI_CAPABILITY_REQUIREMENT,
  type CliCapabilityAdapter,
  type CliCapabilityResult,
  type CliFamily,
} from './cliCapabilities';

type ManagedRun = () => Promise<CliCapabilityResult<unknown> | undefined>;

interface ManagedFollowUp {
  run: ManagedRun;
  reopen: boolean;
}

interface ManagedAction {
  button: vscode.QuickInputButton;
  followUp: ManagedFollowUp;
}

interface ManagedItem extends vscode.QuickPickItem {
  run?: ManagedRun;
  followUp?: ManagedFollowUp;
  actions?: ManagedAction[];
}

interface ManagedSurface {
  title: string;
  placeholder: string;
  empty: string;
  load: () => Promise<CliCapabilityResult<ManagedItem[]>>;
}

const MCP_STATUS_LABELS: Record<McpServerListResponse['servers'][number]['status'], string> = {
  configured: 'Configured',
  authorized: 'Signed in',
  needs_auth: 'Needs sign-in',
  needs_approval: 'Needs approval',
  blocked: 'Blocked by your workspace',
};

const REMOVE = 'Remove';

function unavailableLabel(reason: string, noun: string): string {
  return reason === CLI_CAPABILITY_REQUIREMENT ? `${reason} to manage ${noun}` : reason;
}

function reportFailure(outcome: CliCapabilityResult<unknown> | undefined): void {
  if (outcome !== undefined && outcome.status !== 'ok') {
    void vscode.window.showErrorMessage(noticeText(`${PRODUCT_NAMES.code}: ${outcome.reason}`));
  }
}

function pickOnce(surface: ManagedSurface, noun: string): Promise<ManagedFollowUp | undefined> {
  const pick = vscode.window.createQuickPick<ManagedItem>();
  pick.title = surface.title;
  pick.placeholder = surface.placeholder;
  pick.matchOnDescription = true;
  pick.matchOnDetail = true;
  let followUp: ManagedFollowUp | undefined;

  const render = async (): Promise<void> => {
    pick.busy = true;
    const result = await surface.load();
    pick.busy = false;
    if (result.status !== 'ok') {
      pick.items = [{ label: unavailableLabel(result.reason, noun), alwaysShow: true }];
      return;
    }
    pick.items =
      result.value.length === 0
        ? [{ label: surface.empty, alwaysShow: true }]
        : result.value.map((item) =>
            item.actions === undefined
              ? item
              : { ...item, buttons: item.actions.map((action) => action.button) },
          );
  };

  const close = (next: ManagedFollowUp): void => {
    followUp = next;
    pick.hide();
  };

  return new Promise<ManagedFollowUp | undefined>((resolve) => {
    let running = false;
    pick.onDidAccept(async () => {
      if (running) return;
      const item = pick.selectedItems[0];
      if (item?.followUp !== undefined) {
        close(item.followUp);
        return;
      }
      if (item?.run === undefined) return;
      running = true;
      pick.busy = true;
      try {
        reportFailure(await item.run());
      } catch (error) {
        void vscode.window.showErrorMessage(
          noticeText(
            `${PRODUCT_NAMES.code}: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
      }
      running = false;
      await render();
    });
    pick.onDidTriggerItemButton((event) => {
      const action = event.item.actions?.find((candidate) => candidate.button === event.button);
      if (action !== undefined) close(action.followUp);
    });
    pick.onDidHide(() => {
      pick.dispose();
      resolve(followUp);
    });
    pick.show();
    void render();
  });
}

async function showManagedSurface(surface: ManagedSurface, noun: string): Promise<void> {
  for (;;) {
    const followUp = await pickOnce(surface, noun);
    if (followUp === undefined) return;
    try {
      reportFailure(await followUp.run());
    } catch (error) {
      void vscode.window.showErrorMessage(
        noticeText(
          `${PRODUCT_NAMES.code}: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
    if (!followUp.reopen) return;
  }
}

async function confirmInstall(
  question: string,
  consequence: string,
  action: string,
): Promise<boolean> {
  const choice = await vscode.window.showWarningMessage(
    question,
    { modal: true, detail: consequence },
    action,
  );
  return choice === action;
}

async function confirmRemoval(question: string, consequence: string): Promise<boolean> {
  const choice = await vscode.window.showWarningMessage(
    question,
    { modal: true, detail: consequence },
    REMOVE,
  );
  return choice === REMOVE;
}

function removeAction(run: ManagedRun): ManagedAction {
  return {
    button: { iconPath: new vscode.ThemeIcon('trash'), tooltip: REMOVE },
    followUp: { run, reopen: true },
  };
}

function toggleLabel(name: string, enabled: boolean): string {
  return `$(${enabled ? 'pass-filled' : 'circle-large-outline'}) ${name}`;
}

async function installSkillFromFolder(adapter: CliCapabilityAdapter): ReturnType<ManagedRun> {
  const folder = await vscode.window.showOpenDialog({
    title: `${PRODUCT_NAMES.code}, Install a skill`,
    openLabel: 'Install skill',
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
  });
  const source = folder?.[0]?.fsPath;
  if (source === undefined) return undefined;
  const confirmed = await confirmInstall(
    `Install the skill from ${source}?`,
    'Its instructions load into chats in every workspace, and any scripts or tools it names run on this computer with your permissions. Install skills only from folders you trust.',
    'Install',
  );
  if (!confirmed) return undefined;
  return adapter.call('skillsInstall', source);
}

function skillRequirements(skill: SkillListResponse['skills'][number]): string[] {
  const missing = [...skill.missingTools, ...skill.missingEnvVars];
  const required = [...skill.requiredTools, ...skill.requiredEnvVars];
  if (missing.length > 0) return [`$(warning) Missing ${missing.join(', ')}, so it will not load`];
  return required.length === 0 ? [] : [`Needs ${required.join(', ')}`];
}

export async function manageSkills(adapter: CliCapabilityAdapter): Promise<void> {
  const installs = await adapter.offers('installs');
  return showManagedSurface(
    {
      title: `${PRODUCT_NAMES.code}, Skills`,
      placeholder: 'Select a skill to see its actions',
      empty: 'No skills are loaded in this workspace',
      load: async () => {
        const result = await adapter.call<SkillListResponse>('skills');
        if (result.status !== 'ok') return result;
        const items: ManagedItem[] = [
          {
            label: '$(add) Create a skill',
            detail: 'Write a new skill and open it to edit',
            followUp: {
              run: async () => {
                await createSkill();
                return undefined;
              },
              reopen: false,
            },
          },
        ];
        if (installs) {
          items.push({
            label: '$(cloud-download) Install a skill',
            detail: 'Copy a folder with a SKILL.md into your skills',
            followUp: { run: () => installSkillFromFolder(adapter), reopen: true },
          });
        }
        if (result.value.skills.some((skill) => !skill.consented)) {
          items.push({
            label: '$(shield) Allow this folder’s project skills',
            detail: 'Project skills load only after you allow them for this workspace',
            run: () => adapter.call('skillsConsent', true, result.value.projectSkillsDigest),
          });
        }
        for (const skill of result.value.skills) {
          const actions: ManagedAction[] = [];
          if (path.isAbsolute(skill.path) && path.extname(skill.path) === '.md') {
            actions.push({
              button: {
                iconPath: new vscode.ThemeIcon('go-to-file'),
                tooltip: skill.consented ? 'Open skill file' : 'Review skill file',
              },
              followUp: {
                run: async () => {
                  const file = vscode.Uri.file(skill.path);
                  if (skill.consented) await vscode.window.showTextDocument(file);
                  else await showSkillReview(skill.name, file);
                  return undefined;
                },
                reopen: false,
              },
            });
          }
          if (skill.consented) {
            actions.push({
              button: {
                iconPath: new vscode.ThemeIcon(skill.enabled ? 'circle-slash' : 'pass'),
                tooltip: skill.enabled ? 'Turn off' : 'Turn on',
              },
              followUp: {
                run: () => adapter.call('skillsSetEnabled', skill.name, !skill.enabled),
                reopen: true,
              },
            });
          }
          if (installs && skill.scope === 'user') {
            actions.push(
              removeAction(async () =>
                (await confirmRemoval(
                  `Remove the skill “${skill.name}”?`,
                  "Its folder is deleted from your skills, and it stops loading in every workspace. This can't be undone.",
                ))
                  ? adapter.call('skillsRemove', skill.name)
                  : undefined,
              ),
            );
          }
          items.push({
            label: toggleLabel(skill.name, skill.enabled && skill.consented),
            description: `${skill.scope}${skill.consented ? '' : ', not allowed yet'}`,
            detail: [skill.description, ...skillRequirements(skill)].join(', '),
            ...(actions.length > 0
              ? {
                  actions,
                  followUp: { run: () => pickManagedAction(skill.name, actions), reopen: false },
                }
              : {}),
          });
        }
        return { status: 'ok', value: items };
      },
    },
    'skills',
  );
}

const AGENT_SCOPE_LABELS: Record<AgentListResponse['agents'][number]['scope'], string> = {
  user: 'Personal',
  project: 'This project',
  plugin: 'Plugin',
};

function agentDetail(agent: AgentListResponse['agents'][number]): string {
  return [
    agent.description,
    ...(agent.trusted ? [] : ['$(warning) Not used until you trust this folder']),
    ...(agent.overridden ? ['$(warning) Not used, another agent has this name'] : []),
    ...(agent.tools === undefined ? [] : [`Only uses ${agent.tools.join(', ')}`]),
  ]
    .filter((part) => part !== '')
    .join(' · ');
}

async function trashAgentFile(
  name: string,
  file: vscode.Uri,
): Promise<CliCapabilityResult<unknown> | undefined> {
  const confirmed = await confirmRemoval(
    `Remove the agent “${name}”?`,
    `${file.fsPath} moves to the Trash, and work is no longer handed to this agent. You can put the file back from there.`,
  );
  if (!confirmed) return undefined;
  await vscode.workspace.fs.delete(file, { useTrash: true });
  return undefined;
}

export async function manageAgents(adapter: CliCapabilityAdapter): Promise<void> {
  return showManagedSurface(
    {
      title: `${PRODUCT_NAMES.code}, Agents`,
      placeholder: 'Select an agent to see its actions',
      empty: 'No agents are set up',
      load: async () => {
        const result = await adapter.call<AgentListResponse>('agents');
        if (result.status !== 'ok') return result;
        const items: ManagedItem[] = [
          {
            label: '$(add) Create an agent',
            detail: 'A helper with its own instructions',
            followUp: {
              run: async () => {
                await createAgent();
                return undefined;
              },
              reopen: false,
            },
          },
        ];
        for (const agent of result.value.agents) {
          const actions: ManagedAction[] = [];
          if (path.isAbsolute(agent.path) && path.extname(agent.path) === '.md') {
            const file = vscode.Uri.file(agent.path);
            actions.push({
              button: { iconPath: new vscode.ThemeIcon('go-to-file'), tooltip: 'Open agent file' },
              followUp: {
                run: async () => {
                  await vscode.window.showTextDocument(file);
                  return undefined;
                },
                reopen: false,
              },
            });
            if (agent.scope !== 'plugin') {
              actions.push(removeAction(() => trashAgentFile(agent.name, file)));
            }
          }
          items.push({
            label: toggleLabel(agent.name, agent.trusted && !agent.overridden),
            description: AGENT_SCOPE_LABELS[agent.scope],
            detail: agentDetail(agent),
            ...(actions.length > 0
              ? {
                  actions,
                  followUp: { run: () => pickManagedAction(agent.name, actions), reopen: false },
                }
              : {}),
          });
        }
        return { status: 'ok', value: items };
      },
    },
    'agents',
  );
}

async function installPlugin(adapter: CliCapabilityAdapter): ReturnType<ManagedRun> {
  const source = await vscode.window.showInputBox({
    title: `${PRODUCT_NAMES.code}, Install a plugin`,
    prompt: 'A Git URL or a plugin folder on this computer',
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.trim() === '' ? 'Enter where the plugin comes from.' : undefined,
  });
  if (source === undefined) return undefined;
  const integrity = await vscode.window.showInputBox({
    title: `${PRODUCT_NAMES.code}, Install a plugin`,
    prompt:
      'Its sha256 pin, as sha256:<hex>. Leave empty to require the publisher’s signature instead.',
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.trim() === '' || value.trim().startsWith('sha256:')
        ? undefined
        : 'A pin starts with sha256:',
  });
  if (integrity === undefined) return undefined;
  const confirmed = await confirmInstall(
    `Install the plugin from ${source.trim()}?`,
    'Its skills, commands, hooks and MCP servers run on this computer with your permissions. Install plugins only from publishers you trust.',
    'Install',
  );
  if (!confirmed) return undefined;
  return adapter.call('pluginsInstall', {
    source: source.trim(),
    ...(integrity.trim() === '' ? {} : { integrity: integrity.trim() }),
  });
}

async function updatePlugin(
  adapter: CliCapabilityAdapter,
  plugin: PluginListResponse['plugins'][number],
): ReturnType<ManagedRun> {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: noticeText(t('pluginUpdate.progress', { name: plugin.name })),
    },
    () => adapter.call<PluginUpdate>('pluginsUpdate', plugin.id),
  );
  if (result.status !== 'ok') return result;
  const { updated, previousVersion, version } = result.value;
  const name = plugin.name;
  void vscode.window.showInformationMessage(
    noticeText(
      !updated
        ? t('pluginUpdate.upToDate', { name })
        : version === undefined
          ? t('pluginUpdate.updated', { name })
          : previousVersion === undefined || previousVersion === version
            ? t('pluginUpdate.updatedTo', { name, to: version })
            : t('pluginUpdate.updatedFromTo', { name, from: previousVersion, to: version }),
    ),
  );
  return undefined;
}

async function configurePluginOptions(
  adapter: CliCapabilityAdapter,
  plugin: PluginListResponse['plugins'][number],
): ReturnType<ManagedRun> {
  let result = await adapter.call<PluginSettingsResponse>('pluginsReadSettings', plugin.id);
  const title = `${PRODUCT_NAMES.code}, ${plugin.name} options`;
  while (result.status === 'ok') {
    const selected = await vscode.window.showQuickPick(
      result.value.settings.map((setting) => ({
        label: setting.title || setting.key,
        description: setting.configured ? 'Set' : setting.required ? 'Required' : 'Optional',
        detail: setting.description,
        setting,
      })),
      { title, placeHolder: 'Choose a setting', matchOnDetail: true },
    );
    if (selected === undefined) return undefined;
    const { setting } = selected;
    const value =
      !setting.sensitive && !setting.multiple && setting.options.length > 0
        ? await vscode.window.showQuickPick(setting.options, { title, placeHolder: setting.title })
        : await vscode.window.showInputBox({
            title,
            prompt: setting.description || setting.title || setting.key,
            password: setting.sensitive,
            ignoreFocusOut: true,
            ...(setting.multiple ? { placeHolder: 'Enter values separated by commas' } : {}),
          });
    if (value === undefined) continue;
    const saved = await adapter.call<PluginSettingsResponse>(
      'pluginsSetSetting',
      plugin.id,
      setting.key,
      value,
    );
    if (saved.status === 'ok') result = saved;
    else reportFailure(saved);
  }
  return result;
}

export async function managePlugins(
  adapter: CliCapabilityAdapter,
  browseMarketplace: () => Promise<void>,
): Promise<void> {
  const [installs, updates] = await Promise.all([
    adapter.offers('installs'),
    adapter.offers('pluginUpdates'),
  ]);
  return showManagedSurface(
    {
      title: `${PRODUCT_NAMES.code}, Plugins`,
      placeholder: 'Select an action or a plugin',
      empty: 'No plugins are installed yet',
      load: async () => {
        const [result, skills] = await Promise.all([
          adapter.call<PluginListResponse>('plugins'),
          adapter.call<SkillListResponse>('skills'),
        ]);
        const items: ManagedItem[] = [
          {
            label: '$(globe) Browse AGI Cloud Marketplace',
            followUp: {
              run: async () => {
                await browseMarketplace();
                return undefined;
              },
              reopen: true,
            },
          },
        ];
        if (result.status !== 'ok') {
          items.push({
            label: unavailableLabel(result.reason, 'installed plugins'),
            alwaysShow: true,
          });
          return { status: 'ok', value: items };
        }
        const pluginSkills = skills.status === 'ok' ? skills.value.skills : [];
        const includedSkills = (pluginPath: string): string[] =>
          pluginSkills
            .filter((skill) => {
              if (skill.scope !== 'plugin') return false;
              const relative = path.relative(pluginPath, skill.path);
              return (
                relative !== '..' &&
                !relative.startsWith(`..${path.sep}`) &&
                !path.isAbsolute(relative)
              );
            })
            .map((skill) => skill.name);
        if (installs) {
          items.push({
            label: '$(cloud-download) Install a plugin',
            detail: 'From a Git URL or folder, signed or pinned by sha256',
            followUp: { run: () => installPlugin(adapter), reopen: true },
          });
        }
        for (const plugin of result.value.plugins) {
          const actions: ManagedAction[] = [
            {
              button: {
                iconPath: new vscode.ThemeIcon(plugin.enabled ? 'circle-slash' : 'pass'),
                tooltip: plugin.enabled ? 'Turn off' : 'Turn on',
              },
              followUp: {
                run: () => adapter.call('pluginsSetEnabled', plugin.id, !plugin.enabled),
                reopen: true,
              },
            },
          ];
          if (plugin.configurable === true) {
            actions.unshift({
              button: {
                iconPath: new vscode.ThemeIcon('settings-gear'),
                tooltip: 'Configure options',
              },
              followUp: { run: () => configurePluginOptions(adapter, plugin), reopen: true },
            });
          }
          if (updates && plugin.source === 'user') {
            actions.push({
              button: {
                iconPath: new vscode.ThemeIcon('sync'),
                tooltip: t('pluginUpdate.action'),
              },
              followUp: { run: () => updatePlugin(adapter, plugin), reopen: true },
            });
          }
          if (installs && plugin.source === 'user') {
            actions.push(
              removeAction(async () =>
                (await confirmRemoval(
                  `Remove the plugin “${plugin.name}”?`,
                  'It is deleted from this computer with the skills, commands, hooks and servers it adds. Installing it again needs its source.',
                ))
                  ? adapter.call('pluginsRemove', plugin.id)
                  : undefined,
              ),
            );
          }
          items.push({
            label: toggleLabel(plugin.name, plugin.enabled),
            description: [plugin.version, plugin.source].filter(Boolean).join(', '),
            detail:
              includedSkills(plugin.path).length === 0
                ? plugin.path
                : `Skills: ${includedSkills(plugin.path).join(', ')}`,
            actions,
            followUp: { run: () => pickManagedAction(plugin.name, actions), reopen: true },
          });
        }
        return { status: 'ok', value: items };
      },
    },
    'plugins',
  );
}

function splitCommandLine(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/gu)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? '',
  );
}

async function askNamedValues(
  title: string,
  noun: string,
): Promise<Record<string, string> | undefined> {
  const values: Record<string, string> = {};
  for (;;) {
    const name = await vscode.window.showInputBox({
      title,
      prompt: `Add ${noun} by name, or leave empty to finish`,
      ignoreFocusOut: true,
    });
    if (name === undefined) return undefined;
    if (name.trim() === '') return values;
    const value = await vscode.window.showInputBox({
      title,
      prompt: `Value of ${name.trim()}`,
      password: true,
      ignoreFocusOut: true,
    });
    if (value === undefined) return undefined;
    values[name.trim()] = value;
  }
}

async function addMcpServer(
  adapter: CliCapabilityAdapter,
  existing: readonly string[],
): ReturnType<ManagedRun> {
  const title = `${PRODUCT_NAMES.code}, Add an MCP server`;
  const name = await vscode.window.showInputBox({
    title,
    prompt: 'A name for the server',
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() === '' ? 'The server needs a name.' : undefined),
  });
  if (name === undefined) return undefined;
  const overwrite = existing.includes(name.trim());
  if (overwrite) {
    const replace = await vscode.window.showWarningMessage(
      `Replace the MCP server “${name.trim()}”?`,
      {
        modal: true,
        detail: 'Its command or address, variables and headers are replaced.',
      },
      'Replace',
    );
    if (replace !== 'Replace') return undefined;
  }
  const kind = await vscode.window.showQuickPick(
    [
      {
        label: 'Local command',
        detail: 'Starts on this computer and talks over stdio',
        value: 'stdio' as const,
      },
      { label: 'Remote server over HTTP', detail: 'Reached at a URL', value: 'http' as const },
      {
        label: 'Remote server over SSE',
        detail: 'Reached at a URL with server-sent events',
        value: 'sse' as const,
      },
    ],
    { title, placeHolder: 'How the server runs', ignoreFocusOut: true },
  );
  if (kind === undefined) return undefined;
  if (kind.value === 'stdio') {
    const line = await vscode.window.showInputBox({
      title,
      prompt: 'The command that starts the server, with its arguments',
      ignoreFocusOut: true,
      validateInput: (value) =>
        splitCommandLine(value).length === 0 ? 'Enter a command.' : undefined,
    });
    if (line === undefined) return undefined;
    const env = await askNamedValues(title, 'an environment variable');
    if (env === undefined) return undefined;
    const confirmed = await confirmInstall(
      `Add the MCP server “${name.trim()}”?`,
      `AGI starts ${line.trim()} on this computer, with your permissions, whenever a chat needs its tools.`,
      'Add',
    );
    if (!confirmed) return undefined;
    const [command, ...args] = splitCommandLine(line);
    return adapter.call('mcpAdd', {
      name: name.trim(),
      command,
      args,
      env,
      headers: {},
      overwrite,
    });
  }
  const url = await vscode.window.showInputBox({
    title,
    prompt: 'The server’s URL',
    ignoreFocusOut: true,
    validateInput: (value) => {
      try {
        const protocol = new URL(value.trim()).protocol;
        return protocol === 'https:' || protocol === 'http:'
          ? undefined
          : 'Enter an http or https URL.';
      } catch {
        return 'Enter an http or https URL.';
      }
    },
  });
  if (url === undefined) return undefined;
  const headers = await askNamedValues(title, 'a request header');
  if (headers === undefined) return undefined;
  const confirmed = await confirmInstall(
    `Add the MCP server “${name.trim()}”?`,
    `Chats send tool calls, and the data in them, to ${url.trim()}.`,
    'Add',
  );
  if (!confirmed) return undefined;
  return adapter.call('mcpAdd', {
    name: name.trim(),
    url: url.trim(),
    transport: kind.value,
    args: [],
    env: {},
    headers,
    overwrite,
  });
}

async function showMcpServerTools(
  adapter: CliCapabilityAdapter,
  name: string,
): ReturnType<ManagedRun> {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: noticeText(`${PRODUCT_NAMES.code}: starting ${name}`),
    },
    () => adapter.call<McpServerToolsResponse>('mcpTools', name),
  );
  if (result.status !== 'ok') return result;
  const { tools, prompts = [], resources = [], warnings = [] } = result.value;
  const items: vscode.QuickPickItem[] = [
    { label: 'Tools', kind: vscode.QuickPickItemKind.Separator },
    ...tools.map((tool) => ({ label: `$(tools) ${tool.name}`, detail: tool.description })),
    ...(prompts.length === 0
      ? []
      : [
          { label: 'Prompts', kind: vscode.QuickPickItemKind.Separator },
          ...prompts.map((prompt) => ({
            label: `$(comment) ${prompt.name}`,
            detail: prompt.description,
            ...((prompt.arguments ?? []).length === 0
              ? {}
              : {
                  description: (prompt.arguments ?? []).map((argument) => argument.name).join(', '),
                }),
          })),
        ]),
    ...(resources.length === 0
      ? []
      : [
          { label: 'Resources', kind: vscode.QuickPickItemKind.Separator },
          ...resources.map((resource) => ({
            label: `$(file) ${resource.name}`,
            description: resource.uri,
            ...(resource.description === undefined ? {} : { detail: resource.description }),
          })),
        ]),
    ...warnings.map((warning) => ({ label: `$(warning) ${warning}`, alwaysShow: true })),
  ];
  await vscode.window.showQuickPick(items, {
    title: `${PRODUCT_NAMES.code}, ${name}`,
    placeHolder:
      tools.length === 0 ? 'This server offers no tools' : 'What this server offers the agent',
    matchOnDetail: true,
  });
  return undefined;
}

async function testMcpServer(adapter: CliCapabilityAdapter, name: string): ReturnType<ManagedRun> {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: noticeText(`${PRODUCT_NAMES.code}: testing ${name}`),
    },
    () => adapter.call<McpServerProbe>('mcpTest', name),
  );
  if (result.status !== 'ok') return result;
  const probe = result.value;
  if (probe.connected) {
    void vscode.window.showInformationMessage(
      noticeText(tPlural('mcp.connected', probe.toolCount, { name, ms: probe.elapsedMs })),
    );
    return undefined;
  }
  return {
    status: 'failed',
    reason: `${name} did not connect${probe.error === undefined ? '' : `: ${probe.error}`}`,
  };
}

async function showMcpServerDetails(
  adapter: CliCapabilityAdapter,
  details: McpServerDetailsProvider,
  name: string,
): ReturnType<ManagedRun> {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: noticeText(t('mcpDetails.checking', { name })),
    },
    () => adapter.call<McpServerInspection>('mcpInspect', name),
  );
  if (result.status !== 'ok') return result;
  await details.show(result.value);
  return undefined;
}

async function pickManagedAction(
  name: string,
  actions: readonly ManagedAction[],
): ReturnType<ManagedRun> {
  const picked = await vscode.window.showQuickPick(
    actions.flatMap(({ button, followUp }) =>
      button.tooltip ? [{ label: button.tooltip, followUp }] : [],
    ),
    { title: `${PRODUCT_NAMES.code}, ${name}`, placeHolder: 'Choose an action' },
  );
  return picked?.followUp.run();
}

type McpApprovalGrant =
  | { status: 'granted'; servers: McpServerListResponse }
  | { status: 'stale'; request: McpApprovalRequest };

const MCP_SANDBOX_LABELS: Record<NonNullable<McpApprovalLaunch['sandbox']>, string> = {
  sandboxed: 'inside the AGI sandbox',
  kept_sandboxed: 'inside the AGI sandbox, although its entry asks to run outside it',
  unavailable: 'without a sandbox, because none is available on this computer',
  opted_out: 'outside the AGI sandbox, as its entry asks',
  turned_off: 'outside the AGI sandbox, because the sandbox is turned off',
  no_sandbox: 'without a sandbox',
};

const MCP_NETWORK_LABELS: Record<NonNullable<McpApprovalLaunch['network']>, string> = {
  internet: 'the internet',
  internet_and_local: 'the internet and services on this computer',
  unconfined: 'any network',
};

/** What the launch can do, in plain words, from the fields the CLI pinned. */
function mcpLaunchFacts(launch: McpApprovalLaunch): string[] {
  if (launch.program === undefined) return [];
  const contained = launch.sandbox === 'sandboxed' || launch.sandbox === 'kept_sandboxed';
  const reach = launch.network === undefined ? undefined : MCP_NETWORK_LABELS[launch.network];
  return [
    contained
      ? "It can change files only in this project and can't read your keys, cloud logins or keychains."
      : 'It runs with the same access to this computer as you.',
    ...(reach === undefined
      ? []
      : [
          contained ? `It can reach ${reach} and read your other files.` : `It can reach ${reach}.`,
        ]),
    "An edit to the project's files changes what runs next time.",
  ];
}

/**
 * The launch the user is approving: its fields, then what it can do. The
 * CLI's own paragraph repeats the command and folder; a host too old to send
 * the fields gets that paragraph instead.
 */
export function describeMcpApproval(request: McpApprovalRequest): string {
  const launch = request.launch;
  if (launch === undefined) return request.question;
  const lines: string[] = [];
  if (launch.program !== undefined) {
    lines.push(`Program: ${[launch.program, ...launch.args].join(' ')}`);
  }
  if (launch.url !== undefined) lines.push(`Address: ${launch.url}`);
  if (launch.workingFolder !== undefined) lines.push(`Starts in: ${launch.workingFolder}`);
  if (launch.env.length > 0) {
    lines.push(
      `Environment: ${launch.env
        .map((variable) =>
          variable.notPassed === true ? `${variable.name} (not passed)` : variable.name,
        )
        .join(', ')}`,
    );
  }
  if (launch.sandbox !== undefined) lines.push(`Runs ${MCP_SANDBOX_LABELS[launch.sandbox]}`);
  if (launch.headerNames.length > 0) lines.push(`Sends headers: ${launch.headerNames.join(', ')}`);
  if (launch.askedAtEveryStart === true) {
    lines.push('Part of what it runs cannot be checked, so you are asked again at every start.');
  }
  const facts = mcpLaunchFacts(launch);
  return facts.length === 0 ? lines.join('\n') : `${lines.join('\n')}\n\n${facts.join(' ')}`;
}

const APPROVE_MCP_SERVER = 'Approve and start';

/**
 * Asks the user about a server the repository declares, in VS Code's own
 * modal, and approves exactly the launch shown. A launch that changed while
 * the dialog was open is shown again rather than approved.
 */
export async function reviewMcpApproval(
  adapter: CliCapabilityAdapter,
  name: string,
  scope: McpApprovalRequest['scope'],
): Promise<void> {
  const read = await adapter.call<McpApprovalRequest>('mcpApprovalRead', name, scope);
  if (read.status !== 'ok') {
    void vscode.window.showWarningMessage(noticeText(`${PRODUCT_NAMES.code}: ${read.reason}`));
    return;
  }
  let request = read.value;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const choice = await vscode.window.showWarningMessage(
      `Let “${name}” from this repository run a program on your computer?`,
      { modal: true, detail: describeMcpApproval(request) },
      APPROVE_MCP_SERVER,
    );
    if (choice !== APPROVE_MCP_SERVER) return;
    const granted = await adapter.call<McpApprovalGrant>(
      'mcpApprovalGrant',
      name,
      scope,
      request.fingerprint,
    );
    if (granted.status !== 'ok') {
      void vscode.window.showErrorMessage(noticeText(`${PRODUCT_NAMES.code}: ${granted.reason}`));
      return;
    }
    if (granted.value.status === 'granted') {
      void vscode.window.showInformationMessage(
        noticeText(`${PRODUCT_NAMES.code}: “${name}” is approved and starts with the next chat.`),
      );
      return;
    }
    request = granted.value.request;
  }
  void vscode.window.showWarningMessage(
    noticeText(
      `${PRODUCT_NAMES.code}: “${name}” kept changing while you reviewed it, so nothing was approved.`,
    ),
  );
}

export async function manageMcpServers(
  adapter: CliCapabilityAdapter,
  details: McpServerDetailsProvider,
): Promise<void> {
  const [installs, toolLists, inspects] = await Promise.all([
    adapter.offers('installs'),
    adapter.offers('mcpTools'),
    adapter.offers('mcpInspect'),
  ]);
  return showManagedSurface(
    {
      title: `${PRODUCT_NAMES.code}, MCP servers`,
      placeholder: 'Select a server for available actions',
      empty: installs
        ? 'No MCP servers are configured yet'
        : 'No MCP servers are configured. Add one with agi mcp add.',
      load: async () => {
        const result = await adapter.call<McpServerListResponse>('mcpServers');
        if (result.status !== 'ok') return result;
        const names = result.value.servers.map((server) => server.name);
        const items: ManagedItem[] = installs
          ? [
              {
                label: '$(add) Add an MCP server',
                detail: 'A local command or remote URL, saved in your AGI CLI settings',
                followUp: { run: () => addMcpServer(adapter, names), reopen: true },
              },
            ]
          : [];
        for (const server of result.value.servers) {
          // A server the repository declares starts nothing until approved:
          // testing it, listing its tools or reading its details would start it.
          const awaitsApproval = server.status === 'needs_approval' && server.scope !== 'user';
          const actions: ManagedAction[] = [
            ...(inspects &&
            !awaitsApproval &&
            server.status !== 'blocked' &&
            server.disabled !== true
              ? [
                  {
                    button: {
                      iconPath: new vscode.ThemeIcon('info'),
                      tooltip: t('mcpDetails.action'),
                    },
                    followUp: {
                      run: () => showMcpServerDetails(adapter, details, server.name),
                      reopen: false,
                    },
                  },
                ]
              : []),
            ...(toolLists &&
            !awaitsApproval &&
            server.status !== 'blocked' &&
            server.disabled !== true
              ? [
                  {
                    button: { iconPath: new vscode.ThemeIcon('list-tree'), tooltip: 'Show tools' },
                    followUp: {
                      run: () => showMcpServerTools(adapter, server.name),
                      reopen: true,
                    },
                  },
                  {
                    button: {
                      iconPath: new vscode.ThemeIcon('debug-start'),
                      tooltip: 'Test connection',
                    },
                    followUp: { run: () => testMcpServer(adapter, server.name), reopen: true },
                  },
                ]
              : []),
          ];
          if (installs && server.scope === 'user') {
            actions.push(
              removeAction(async () =>
                (await confirmRemoval(
                  `Remove the MCP server “${server.name}”?`,
                  'Its entry is deleted from your AGI CLI settings with any environment variables and headers saved for it, and chats stop using its tools.',
                ))
                  ? adapter.call('mcpRemove', server.name)
                  : undefined,
              ),
            );
          }
          items.push({
            label: `$(${server.status === 'blocked' ? 'lock' : server.status === 'needs_auth' ? 'key' : 'plug'}) ${server.name}`,
            description: `${server.disabled === true ? 'Off' : MCP_STATUS_LABELS[server.status]}, ${server.transport}, ${server.scope}`,
            ...([server.policyRefusal, server.url].filter(Boolean).length === 0
              ? {}
              : { detail: [server.policyRefusal, server.url].filter(Boolean).join(', ') }),
            ...(awaitsApproval
              ? {
                  detail: 'From this repository. Review and approve before it can run',
                  run: async () => {
                    await reviewMcpApproval(
                      adapter,
                      server.name,
                      server.scope === 'plugin' ? 'plugin' : 'project',
                    );
                    return undefined;
                  },
                }
              : server.status === 'needs_auth'
                ? { run: () => adapter.call('mcpLogin', server.name) }
                : actions.length > 0
                  ? {
                      followUp: {
                        run: () => pickManagedAction(server.name, actions),
                        reopen: false,
                      },
                    }
                  : {}),
            ...(actions.length === 0 ? {} : { actions }),
          });
        }
        return { status: 'ok', value: items };
      },
    },
    'MCP servers',
  );
}

function settingsList<Value, Row>(
  result: CliCapabilityResult<Value>,
  noun: string,
  rows: (value: Value) => Row[],
): SettingsCapabilityList<Row> {
  if (result.status !== 'ok') {
    return { status: 'unavailable', message: unavailableLabel(result.reason, noun) };
  }
  return { status: 'ready', rows: rows(result.value) };
}

function mcpServerState(server: McpServerListResponse['servers'][number]): string | undefined {
  if (server.disabled === true) return 'Off';
  if (server.status !== 'configured' && server.status !== 'authorized') {
    return MCP_STATUS_LABELS[server.status];
  }
  return server.scope === 'project' ? 'From this workspace' : undefined;
}

export async function loadSettingsCapabilities(
  adapter: CliCapabilityAdapter,
): Promise<SettingsLocalCapabilities> {
  const [servers, plugins, skills, switchesServers, installs, inspects] = await Promise.all([
    adapter.call<McpServerListResponse>('mcpServers'),
    adapter.call<PluginListResponse>('plugins'),
    adapter.call<SkillListResponse>('skills'),
    adapter.offers('mcpSetEnabled'),
    adapter.offers('installs'),
    adapter.offers('mcpInspect'),
  ]);
  return {
    canAddMcpServer: installs && servers.status === 'ok',
    mcp: settingsList(servers, 'MCP servers', (value) =>
      value.servers.map((server): SettingsMcpServerRow => {
        const state = mcpServerState(server);
        return {
          name: server.name,
          source: server.scope,
          enabled: server.disabled !== true,
          switchable: switchesServers && server.scope === 'user',
          inspectable: inspects && server.disabled !== true && server.status !== 'blocked',
          ...(state === undefined ? {} : { state }),
        };
      }),
    ),
    plugins: settingsList(plugins, 'plugins', (value) =>
      value.plugins.map((plugin): SettingsToggleRow => ({
        id: plugin.id,
        name: plugin.name,
        detail: [plugin.version, plugin.source].filter(Boolean).join(', '),
        enabled: plugin.enabled,
        switchable: true,
      })),
    ),
    skills: settingsList(skills, 'skills', (value) =>
      value.skills.map((skill): SettingsToggleRow => ({
        id: skill.name,
        name: skill.name,
        detail: skill.consented ? skill.description : 'Not allowed in this folder yet',
        enabled: skill.enabled && skill.consented,
        switchable: skill.consented,
      })),
    ),
  };
}

export function setSettingsCapabilityEnabled(
  adapter: CliCapabilityAdapter,
  kind: SettingsLocalCapabilityKind,
  id: string,
  enabled: boolean,
): Promise<CliCapabilityResult<unknown>> {
  switch (kind) {
    case 'mcp':
      return adapter.call('mcpSetEnabled', id, enabled);
    case 'plugin':
      return adapter.call('pluginsSetEnabled', id, enabled);
    case 'skill':
      return adapter.call('skillsSetEnabled', id, enabled);
  }
}

export async function addMcpServerFromSettings(
  adapter: CliCapabilityAdapter,
): Promise<CliCapabilityResult<unknown> | undefined> {
  const listed = await adapter.call<McpServerListResponse>('mcpServers');
  if (listed.status !== 'ok') return listed;
  return addMcpServer(
    adapter,
    listed.value.servers.map((server) => server.name),
  );
}

export function showMcpServerDetailsFromSettings(
  adapter: CliCapabilityAdapter,
  details: McpServerDetailsProvider,
  name: string,
): Promise<CliCapabilityResult<unknown> | undefined> {
  return showMcpServerDetails(adapter, details, name);
}

async function addHook(adapter: CliCapabilityAdapter): ReturnType<ManagedRun> {
  const title = `${PRODUCT_NAMES.code}, Add a hook`;
  const event = await vscode.window.showInputBox({
    title,
    prompt:
      'The event the hook runs on. If the AGI CLI does not know it, it lists the ones it does.',
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.trim() === '' || /\s/u.test(value.trim()) ? 'Enter one event name.' : undefined,
  });
  if (event === undefined) return undefined;
  const command = await vscode.window.showInputBox({
    title,
    prompt: `The command to run on ${event.trim()}`,
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() === '' ? 'Enter a command.' : undefined),
  });
  if (command === undefined) return undefined;
  const confirmed = await confirmInstall(
    `Add this ${event.trim()} hook?`,
    `The AGI CLI can run “${command.trim()}” when ${event.trim()} fires, subject to your hook policy.`,
    'Add',
  );
  if (!confirmed) return undefined;
  return adapter.call('hooksAdd', { event: event.trim(), command: command.trim() });
}

export async function manageHooks(adapter: CliCapabilityAdapter): Promise<void> {
  const installs = await adapter.offers('installs');
  return showManagedSurface(
    {
      title: `${PRODUCT_NAMES.code}, Hooks`,
      placeholder: 'Search hook commands or select one for actions',
      empty: 'No hooks are configured',
      load: async () => {
        const result = await adapter.call<HookListResponse>('hooks');
        if (result.status !== 'ok') return result;
        const items: ManagedItem[] = installs
          ? [
              {
                label: '$(add) Add a hook',
                detail: 'Run a command on an agent event',
                followUp: { run: () => addHook(adapter), reopen: true },
              },
            ]
          : [];
        const hooks = [...result.value.hooks].sort((a, b) => a.event.localeCompare(b.event));
        let previousEvent: string | undefined;
        for (const hook of hooks) {
          if (hook.event !== previousEvent) {
            items.push({ label: hook.event, kind: vscode.QuickPickItemKind.Separator });
            previousEvent = hook.event;
          }
          const actions: ManagedAction[] = [];
          const source = hook.source;
          const position = hook.position;
          if (source !== undefined && path.isAbsolute(source)) {
            actions.push({
              button: { iconPath: new vscode.ThemeIcon('go-to-file'), tooltip: 'Open hooks file' },
              followUp: {
                run: async () => {
                  await vscode.window.showTextDocument(vscode.Uri.file(source));
                  return undefined;
                },
                reopen: false,
              },
            });
          }
          if (installs && hook.scope === 'user' && position !== undefined) {
            actions.push(
              removeAction(async () =>
                (await confirmRemoval(
                  `Remove this ${hook.event} hook?`,
                  `“${hook.command}” stops running and is deleted from your hooks file.`,
                ))
                  ? adapter.call('hooksRemove', { event: hook.event, position })
                  : undefined,
              ),
            );
          }
          items.push({
            label: hook.trusted ? hook.command : `Blocked, ${hook.command}`,
            description:
              hook.scope === 'user' ? 'Personal' : hook.trusted ? 'Plugin' : 'Workspace plugin',
            ...(source === undefined ? {} : { detail: source }),
            ...(actions.length > 0
              ? {
                  actions,
                  followUp: {
                    run: () => pickManagedAction(hook.event, actions),
                    reopen: false,
                  },
                }
              : {}),
          });
        }
        return { status: 'ok', value: items };
      },
    },
    'hooks',
  );
}

const SAVED_PERMISSION_KINDS = {
  command: 'savedApprovals.kindCommand',
  file: 'savedApprovals.kindFile',
  exec_policy: 'savedApprovals.kindPolicy',
} as const;

export interface SessionPermissions {
  mode(): ExtensionAgentMode;
  disallowedTools(): readonly string[];
  setDisallowedTools(tools: readonly string[]): void;
}

const MODE_DETAILS: Record<ExtensionAgentMode, string> = {
  ask: DEVELOPER_ASK_MODE_DESCRIPTION,
  auto: DEVELOPER_AUTO_MODE_DESCRIPTION,
  plan: 'Reads only; nothing changes until you approve the plan',
  bypass: 'Nothing asks first, including commands',
};

const SESSION_TOOLS: readonly {
  label: string;
  detail: string;
  specs: readonly string[];
  needs?: CliFamily;
}[] = [
  { label: 'Shell commands', detail: 'Run commands in a terminal', specs: ['Bash'] },
  { label: 'File edits', detail: 'Change existing files and apply patches', specs: ['Edit'] },
  { label: 'New files', detail: 'Create or overwrite whole files', specs: ['Write'] },
  { label: 'Web search', detail: 'Search the web', specs: ['WebSearch'] },
  { label: 'Web pages', detail: 'Read a page by its URL', specs: ['WebFetch'] },
  {
    label: 'Browser',
    detail: 'Open, read and act on pages in the paired browser',
    specs: [
      'browser_read_page',
      'browser_find',
      'browser_click',
      'browser_type',
      'browser_fill_form',
      'browser_navigate',
      'browser_history',
      'browser_screenshot',
      'browser_console',
      'browser_network',
    ],
  },
  {
    label: 'Editor',
    detail: 'Read problems, open tabs and recent terminal commands of this window',
    specs: ['editor_problems', 'editor_tabs', 'editor_terminal'],
    needs: 'editorContext',
  },
];

function disabledToolLabels(disallowed: readonly string[]): string[] {
  return SESSION_TOOLS.filter((tool) => tool.specs.every((spec) => disallowed.includes(spec))).map(
    (tool) => tool.label,
  );
}

export async function chooseSessionTools(
  adapter: CliCapabilityAdapter,
  session: SessionPermissions,
): Promise<void> {
  if (!(await adapter.offers('turnToolFilters'))) {
    void vscode.window.showErrorMessage(
      `${PRODUCT_NAMES.code}: ${CLI_CAPABILITY_REQUIREMENT} to choose the tools a session may use.`,
    );
    return;
  }
  const disallowed = session.disallowedTools();
  const offered = await Promise.all(
    SESSION_TOOLS.map(({ needs }) => needs === undefined || adapter.offers(needs)),
  );
  const hidden = SESSION_TOOLS.filter((_tool, index) => offered[index] !== true);
  const items = SESSION_TOOLS.filter((tool) => !hidden.includes(tool)).map((tool) => ({
    label: tool.label,
    detail: tool.detail,
    picked: !tool.specs.every((spec) => disallowed.includes(spec)),
    specs: tool.specs,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    title: `${PRODUCT_NAMES.code}, Tools for this session`,
    placeHolder: 'Tick the tools the agent can use. Applies from your next message.',
    canPickMany: true,
    ignoreFocusOut: true,
  });
  if (picked === undefined) return;
  session.setDisallowedTools([
    ...items.filter((item) => !picked.includes(item)).flatMap((item) => [...item.specs]),
    ...hidden.flatMap((tool) => tool.specs.filter((spec) => disallowed.includes(spec))),
  ]);
}

const RULE_DECISIONS: Record<PermissionRule['decision'], { icon: string; label: string }> = {
  allow: { icon: 'pass', label: 'Always allowed' },
  ask: { icon: 'question', label: 'Asks first' },
  deny: { icon: 'circle-slash', label: 'Blocked' },
};

const RULE_KINDS: Record<PermissionRule['kind'], string> = {
  command: 'Shell command',
  domain: 'Website',
  file: 'File edit',
  exec_policy: 'Command policy rule',
  mcp: 'MCP server tool',
};

async function addPermissionRule(adapter: CliCapabilityAdapter): ReturnType<ManagedRun> {
  const title = `${PRODUCT_NAMES.code}, Add a permission rule`;
  const kind = await vscode.window.showQuickPick(
    [
      {
        label: 'Website',
        detail: 'A site web tools can reach, such as example.com or *.example.com',
        value: 'domain' as const,
        prompt: 'The website, such as example.com or *.example.com',
      },
      {
        label: 'MCP server or tool',
        detail: 'A whole server or one tool, as server or server/tool',
        value: 'mcp' as const,
        prompt: 'The server, or server/tool, such as github or github/create_issue',
      },
      {
        label: 'Shell command',
        detail: 'A command such as npm test, or a family such as git:*',
        value: 'command' as const,
        prompt: 'The command, such as npm test or git:*',
      },
    ],
    { title, placeHolder: 'What the rule applies to', ignoreFocusOut: true },
  );
  if (kind === undefined) return undefined;
  const target = await vscode.window.showInputBox({
    title,
    prompt: kind.prompt,
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() === '' ? 'Name what the rule applies to.' : undefined),
  });
  if (target === undefined) return undefined;
  const decision = await vscode.window.showQuickPick(
    (['allow', 'ask', 'deny'] as const).map((value) => ({
      label: RULE_DECISIONS[value].label,
      value,
    })),
    {
      title,
      placeHolder: `What happens when the agent uses ${target.trim()}`,
      ignoreFocusOut: true,
    },
  );
  if (decision === undefined) return undefined;
  return adapter.call('permissionRulesAdd', {
    kind: kind.value,
    target: target.trim(),
    decision: decision.value,
  });
}

async function loadPermissionsView(
  adapter: CliCapabilityAdapter,
  session: SessionPermissions,
  offersTools: boolean,
  offersTrust: boolean,
): Promise<CliCapabilityResult<ManagedItem[]>> {
  const [rules, trusted] = await Promise.all([
    adapter.call<PermissionRuleList>('permissionRules'),
    offersTrust ? adapter.call<TrustedFolderList>('trustedFolders') : Promise.resolve(undefined),
  ]);
  if (rules.status !== 'ok') return rules;
  const currentMode = session.mode();
  const disabled = disabledToolLabels(session.disallowedTools());
  const items: ManagedItem[] = [
    { label: 'This session', kind: vscode.QuickPickItemKind.Separator },
    {
      label: `$(shield) ${DEVELOPER_AGENT_MODE_LABELS[currentMode]}`,
      description: 'Mode',
      detail: MODE_DETAILS[currentMode],
      followUp: {
        run: async () => {
          await vscode.commands.executeCommand('agi-workforce.setAgentMode');
          return undefined;
        },
        reopen: true,
      },
    },
    ...(offersTools
      ? [
          {
            label: `$(tools) ${disabled.length === 0 ? 'Every tool is on' : `Turned off: ${disabled.join(', ')}`}`,
            description: 'Tools',
            detail: 'Pick to choose which tools this session may use',
            followUp: {
              run: async () => {
                await chooseSessionTools(adapter, session);
                return undefined;
              },
              reopen: true,
            },
          },
        ]
      : []),
    { label: 'Rules for every session', kind: vscode.QuickPickItemKind.Separator },
    {
      label: '$(add) Add a rule',
      detail: 'Allow, ask or block a website, MCP tool or shell command',
      followUp: { run: () => addPermissionRule(adapter), reopen: true },
    },
  ];
  for (const rule of rules.value.rules) {
    const decision = RULE_DECISIONS[rule.decision];
    items.push({
      label: `$(${decision.icon}) ${rule.label}`,
      description: `${decision.label}, ${RULE_KINDS[rule.kind]}`,
      actions: [
        removeAction(async () =>
          (await confirmRemoval(
            'Remove this permission rule?',
            `“${rule.label}” goes back to asking you first, in every session.`,
          ))
            ? adapter.call('savedPermissionsRemove', rule.id)
            : undefined,
        ),
      ],
    });
  }
  if (trusted !== undefined) {
    items.push({ label: 'Trusted folders', kind: vscode.QuickPickItemKind.Separator });
    if (trusted.status !== 'ok') {
      items.push({ label: `$(warning) ${trusted.reason}`, alwaysShow: true });
    } else if (trusted.value.folders.length === 0) {
      items.push({ label: 'No folders are trusted yet', alwaysShow: true });
    }
    for (const folder of trusted.status === 'ok' ? trusted.value.folders : []) {
      items.push({
        label: `$(folder) ${folder.path}`,
        description: 'The agent may read, edit and run commands here',
        ...(folder.trustedAt === undefined || folder.trustedAt === null
          ? {}
          : { detail: `Trusted ${new Date(folder.trustedAt).toLocaleString()}` }),
        actions: [
          {
            button: { iconPath: new vscode.ThemeIcon('trash'), tooltip: 'Stop trusting' },
            followUp: {
              run: async () => {
                const choice = await vscode.window.showWarningMessage(
                  `Stop trusting ${folder.path}?`,
                  {
                    modal: true,
                    detail: 'The AGI CLI asks again before it reads, edits or runs anything here.',
                  },
                  'Stop Trusting',
                );
                return choice === 'Stop Trusting'
                  ? adapter.call('trustedFoldersRevoke', folder.path)
                  : undefined;
              },
              reopen: true,
            },
          },
        ],
      });
    }
  }
  return { status: 'ok', value: items };
}

export async function manageSavedApprovals(
  adapter: CliCapabilityAdapter,
  session: SessionPermissions,
): Promise<void> {
  const [rules, tools, trust] = await Promise.all([
    adapter.offers('permissionRules'),
    adapter.offers('turnToolFilters'),
    adapter.offers('trust'),
  ]);
  if (rules) {
    return showManagedSurface(
      {
        title: `${PRODUCT_NAMES.code}, Permissions`,
        placeholder: 'What the agent can do in this session and in all sessions',
        empty: t('savedApprovals.empty'),
        load: () => loadPermissionsView(adapter, session, tools, trust),
      },
      'permissions',
    );
  }
  return showManagedSurface(
    {
      title: t('savedApprovals.title'),
      placeholder: t('savedApprovals.placeholder'),
      empty: t('savedApprovals.empty'),
      load: async () => {
        const result = await adapter.call<SavedPermissionList>('savedPermissions');
        if (result.status !== 'ok') return result;
        const items: ManagedItem[] = result.value.permissions.map((permission) => {
          const allowed = permission.decision === 'allow';
          return {
            label: `$(${allowed ? 'pass' : 'circle-slash'}) ${permission.label}`,
            description: allowed ? t('savedApprovals.allowed') : t('savedApprovals.denied'),
            detail: t(SAVED_PERMISSION_KINDS[permission.kind]),
            actions: [
              removeAction(async () =>
                (await confirmRemoval(
                  t('savedApprovals.removeTitle'),
                  allowed
                    ? t('savedApprovals.removeAllowed', { label: permission.label })
                    : t('savedApprovals.removeDenied', { label: permission.label }),
                ))
                  ? adapter.call('savedPermissionsRemove', permission.id)
                  : undefined,
              ),
            ],
          };
        });
        return { status: 'ok', value: items };
      },
    },
    t('savedApprovals.noun'),
  );
}

async function setProviderKey(
  adapter: CliCapabilityAdapter,
  provider: ProviderKeyList['providers'][number],
): ReturnType<ManagedRun> {
  const apiKey = await vscode.window.showInputBox({
    title: `${PRODUCT_NAMES.code}, ${provider.label} API key`,
    prompt: `Paste your ${provider.label} API key. Turns you send to ${provider.label} models are billed to it.`,
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() === '' ? 'Paste a key.' : undefined),
  });
  if (apiKey === undefined) return undefined;
  const result = await adapter.call<ProviderKeyList>(
    'providerKeysSet',
    provider.provider,
    apiKey.trim(),
  );
  if (result.status === 'ok') {
    void vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: ${provider.label} models are now under Your providers in the model picker.`,
      ),
    );
  }
  return result;
}

export async function manageProviderKeys(adapter: CliCapabilityAdapter): Promise<void> {
  return showManagedSurface(
    {
      title: `${PRODUCT_NAMES.code}, Provider API keys`,
      placeholder: 'Pick a provider to add or replace your own API key',
      empty: 'The AGI CLI lists no providers that take a key',
      load: async () => {
        const result = await adapter.call<ProviderKeyList>('providerKeys');
        if (result.status !== 'ok') return result;
        if (result.value.providers.length === 0) return { status: 'ok', value: [] };
        return {
          status: 'ok',
          value: [
            {
              label: `Keys are saved in ${result.value.storage}.`,
              kind: vscode.QuickPickItemKind.Separator,
            },
            ...result.value.providers.map((provider) => ({
              label: `$(${provider.configured ? 'key' : 'circle-large-outline'}) ${provider.label}`,
              description: provider.configured ? 'Key saved' : 'No key',
              detail: `Can also be read from ${provider.envVar}`,
              followUp: { run: () => setProviderKey(adapter, provider), reopen: true },
              ...(provider.configured
                ? {
                    actions: [
                      removeAction(async () =>
                        (await confirmRemoval(
                          `Remove your ${provider.label} API key?`,
                          `It is deleted from ${result.value.storage}, and ${provider.label} models leave Your providers until you add a key again.`,
                        ))
                          ? adapter.call('providerKeysRemove', provider.provider)
                          : undefined,
                      ),
                    ],
                  }
                : {}),
            })),
          ],
        };
      },
    },
    'provider API keys',
  );
}

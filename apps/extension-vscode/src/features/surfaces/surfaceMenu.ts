import {
  REMOTE_CONTROL_COMING_SOON_LABEL,
  REMOTE_CONTROL_RELEASE_STATE,
  remoteControlReleased,
  type RemoteControlReleaseState,
} from '@agiworkforce/types';
import type { SlashCommandSummary } from '@agiworkforce/types/protocol';

export interface SurfaceMenuItem {
  id: string;
  label: string;
  icon: string;
  command: string;
}

export const SURFACE_MENU_ITEMS: readonly SurfaceMenuItem[] = [
  {
    id: 'sessions',
    label: 'Sessions',
    icon: 'history',
    command: 'agi-workforce.showSessionsHistory',
  },
  {
    id: 'projects',
    label: 'Projects',
    icon: 'folder-library',
    command: 'agi-workforce.showProjects',
  },
  {
    id: 'artifacts',
    label: 'Artifacts',
    icon: 'file-code',
    command: 'agi-workforce.showArtifacts',
  },
  { id: 'work', label: 'Tasks', icon: 'cloud', command: 'agi-workforce.showWork' },
  { id: 'connectors', label: 'Connectors', icon: 'plug', command: 'agi-workforce.showConnectors' },
  { id: 'memory', label: 'Memory', icon: 'database', command: 'agi-workforce.memory' },
  {
    id: 'personalization',
    label: 'Personalization',
    icon: 'person',
    command: 'agi-workforce.personalize',
  },
  { id: 'skills', label: 'Skills', icon: 'library', command: 'agi-workforce.showSkills' },
  { id: 'plugins', label: 'Plugins', icon: 'extensions', command: 'agi-workforce.showPlugins' },
  { id: 'mcp', label: 'MCP servers', icon: 'mcp', command: 'agi-workforce.showMcpServers' },
  { id: 'agents', label: 'Agents', icon: 'robot', command: 'agi-workforce.showAgents' },
  { id: 'hooks', label: 'Hooks', icon: 'symbol-event', command: 'agi-workforce.showHooks' },
  {
    id: 'instructions',
    label: 'Instructions',
    icon: 'note',
    command: 'agi-workforce.showInstructions',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: 'settings-gear',
    command: 'agi-workforce.openSettings',
  },
  { id: 'account', label: 'Account', icon: 'account', command: 'agi-workforce.showAccountUsage' },
  { id: 'help', label: 'Help', icon: 'question', command: 'agi-workforce.showHelp' },
];

export const ACCOUNT_SURFACE_COMMANDS: Readonly<Record<string, string>> = {
  signIn: 'agi-workforce.signIn',
  signOut: 'agi-workforce.signOut',
  // The signed-out empty state's "Use your own key" (E43).
  providerKeys: 'agi-workforce.manageProviderKeys',
  // The empty state's pending sign-in row; both copy only while a sign-in waits.
  copySignInCode: 'agi-workforce.copySignInCode',
  copySignInLink: 'agi-workforce.copySignInLink',
};

export function commandForSurface(surfaceId: string): string | undefined {
  return (
    SURFACE_MENU_ITEMS.find((item) => item.id === surfaceId)?.command ??
    ACCOUNT_SURFACE_COMMANDS[surfaceId]
  );
}

export function remoteControlSlashDescription(
  state: RemoteControlReleaseState = REMOTE_CONTROL_RELEASE_STATE,
): string {
  return remoteControlReleased(state)
    ? "Continue this window's sessions from your phone"
    : REMOTE_CONTROL_COMING_SOON_LABEL;
}

export interface SlashCommandItem {
  name: string;
  description: string;
  command: string;
  aliases?: readonly string[];
  /** What is typed after the name goes with the command. */
  takesWords?: true;
}

export const BUILT_IN_SLASH_COMMANDS: readonly SlashCommandItem[] = [
  {
    name: '/model',
    description: 'Choose the model for this session',
    command: 'agi-workforce.selectModel',
    aliases: ['m', 'models', 'providers'],
  },
  {
    name: '/effort',
    description: 'Choose how hard the model reasons',
    command: 'agi-workforce.setAgentEffort',
  },
  {
    name: '/plan',
    description: 'Choose plan mode or another agent mode',
    command: 'agi-workforce.setAgentMode',
  },
  {
    name: '/compact',
    description: 'Summarize this session to free context',
    command: 'agi-workforce.compactConversation',
    takesWords: true,
  },
  {
    name: '/status',
    description: 'Session, model, context and plan usage',
    command: 'agi-workforce.showSessionStatus',
    aliases: ['context', 'ctx'],
  },
  {
    name: '/resume',
    description: 'Resume a developer session',
    command: 'agi-workforce.showSessionsHistory',
    aliases: ['sessions', 'history'],
  },
  {
    name: '/fork',
    description: 'Copy a session into a new one',
    command: 'agi-workforce.forkConversation',
    aliases: ['branch'],
  },
  {
    name: '/export',
    description: 'Copy or save this session as Markdown',
    command: 'agi-workforce.exportConversation',
  },
  {
    name: '/rewind',
    description: 'Go back to an earlier prompt: code, conversation or both',
    command: 'agi-workforce.showCheckpoints',
  },
  {
    name: '/worktree',
    description: 'Start a session in a new Git worktree',
    command: 'agi-workforce.newSessionInWorktree',
    aliases: ['wt'],
  },
  {
    name: '/cloud',
    description: 'Continue this session in the cloud',
    command: 'agi-workforce.continueInCloud',
  },
  {
    name: '/usage',
    description: 'Plan limits and usage for your account',
    command: 'agi-workforce.showAccountUsage',
    aliases: ['cost', 'extra-usage', 'pricing'],
  },
  {
    name: '/upgrade',
    description: 'Compare plans and upgrade',
    command: 'agi-workforce.openUpgrade',
  },
  {
    name: '/memory',
    description: 'Account memory and repository notes',
    command: 'agi-workforce.memory',
    aliases: ['mem'],
  },
  {
    name: '/personalize',
    description: 'How replies address you and read',
    command: 'agi-workforce.personalize',
  },
  { name: '/skills', description: 'Skills the CLI loads', command: 'agi-workforce.showSkills' },
  {
    name: '/plugins',
    description: 'Installed plugins',
    command: 'agi-workforce.showPlugins',
    aliases: ['plugin', 'marketplace', 'market'],
  },
  { name: '/mcp', description: 'MCP servers', command: 'agi-workforce.showMcpServers' },
  {
    name: '/agents',
    description: 'Agents that chats can hand work to',
    command: 'agi-workforce.showAgents',
  },
  { name: '/hooks', description: 'Hooks the CLI runs', command: 'agi-workforce.showHooks' },
  {
    name: '/permissions',
    description: 'What the agent may do: mode, tools, rules and trusted folders',
    command: 'agi-workforce.showSavedApprovals',
    aliases: ['perms', 'approvals'],
  },
  {
    name: '/schedule',
    description: 'Routines that run on a schedule',
    command: 'agi-workforce.showSchedules',
    aliases: ['routines'],
  },
  {
    name: '/remote-control',
    description: remoteControlSlashDescription(),
    command: 'agi-workforce.remoteControl',
  },
  {
    name: '/settings',
    description: 'Extension and runtime settings',
    command: 'agi-workforce.openSettings',
    aliases: ['config'],
  },
  {
    name: '/doctor',
    description: 'Check the AGI CLI this window runs',
    command: 'agi-workforce.checkCli',
    aliases: ['diagnose', 'health'],
  },
  {
    name: '/feedback',
    description: 'Send feedback or report a problem',
    command: 'agi-workforce.sendFeedback',
    aliases: ['bug'],
  },
  { name: '/login', description: 'Sign in to AGI', command: 'agi-workforce.signIn' },
  { name: '/logout', description: 'Sign out of AGI', command: 'agi-workforce.signOut' },
  {
    name: '/help',
    description: 'Help and keyboard shortcuts',
    command: 'agi-workforce.showHelp',
    aliases: ['h', '?'],
  },
  {
    name: '/clear',
    description: 'Start a new chat',
    command: 'agi-workforce.newConversation',
    aliases: ['new'],
  },
];

export const DRAFT_SLASH_COMMANDS: readonly Omit<SlashCommandItem, 'command'>[] = [
  {
    name: '/btw',
    description: 'Ask a side question that is not added to this chat',
    aliases: ['side'],
  },
];

export type SlashMenuAction =
  { kind: 'command'; command: string } | { kind: 'prompt' } | { kind: 'cli' };

export interface SlashMenuEntry {
  name: string;
  description: string;
  aliases?: readonly string[];
  /** Where words typed after the name go: into the chat with it, to the command, or nowhere. */
  words: 'message' | 'command' | 'none';
  action: SlashMenuAction;
}

function bareName(name: string): string {
  return name.replace(/^\//u, '').toLowerCase();
}

function extensionCommandFor<T extends Omit<SlashCommandItem, 'command'>>(
  names: readonly string[],
  extensionCommands: readonly T[],
): T | undefined {
  const wanted = new Set(names.map(bareName));
  return extensionCommands.find(
    (item) =>
      wanted.has(bareName(item.name)) || (item.aliases ?? []).some((alias) => wanted.has(alias)),
  );
}

/** What people reach for in a chat comes first; the rest follows by name. */
const USED_MOST: readonly string[] = [
  '/model',
  '/plan',
  '/compact',
  '/rewind',
  '/clear',
  '/resume',
];

function commandEntry(item: SlashCommandItem): SlashMenuEntry {
  return {
    name: `/${bareName(item.name)}`,
    description: item.description,
    ...(item.aliases === undefined
      ? {}
      : { aliases: item.aliases.map((alias) => `/${bareName(alias)}`) }),
    words: item.takesWords === true ? 'command' : 'none',
    action: { kind: 'command', command: item.command },
  };
}

/** What the panel needs to know of a command: how it is listed, and where typed words go. */
export function slashCommandForPanel({
  name,
  description,
  aliases,
  words,
}: SlashMenuEntry): Pick<SlashMenuEntry, 'name' | 'description' | 'aliases' | 'words'> {
  return { name, description, ...(aliases === undefined ? {} : { aliases }), words };
}

export function slashMenuEntries(
  listed: readonly SlashCommandSummary[],
  extensionCommands: readonly SlashCommandItem[] = BUILT_IN_SLASH_COMMANDS,
): SlashMenuEntry[] {
  const entries = new Map<string, SlashMenuEntry>();
  for (const command of listed) {
    const name = `/${bareName(command.name)}`;
    if (extensionCommandFor([command.name, ...command.aliases], DRAFT_SLASH_COMMANDS)) continue;
    const served = extensionCommandFor([command.name, ...command.aliases], extensionCommands);
    const servedName = served === undefined ? undefined : `/${bareName(served.name)}`;
    // A skill or a command file goes with the message, so it keeps a name of its own. What an
    // editor command is also called is no reason to take it away.
    const ownsName = command.prompt === true && servedName !== name;
    if (served !== undefined && servedName !== undefined && !ownsName) {
      if (!entries.has(servedName)) {
        entries.set(servedName, commandEntry(served));
      }
      continue;
    }
    const action: SlashMenuAction | undefined =
      command.prompt === true ? { kind: 'prompt' } : command.runnable ? { kind: 'cli' } : undefined;
    if (action === undefined || entries.has(name)) continue;
    entries.set(name, {
      name,
      description: command.description,
      words: action.kind === 'prompt' ? 'message' : 'none',
      action,
    });
  }
  for (const item of DRAFT_SLASH_COMMANDS) {
    entries.set(item.name, {
      name: item.name,
      description: item.description,
      words: 'message',
      action: { kind: 'prompt' },
    });
  }
  for (const item of extensionCommands) {
    const name = `/${bareName(item.name)}`;
    if (!entries.has(name)) entries.set(name, commandEntry(item));
  }
  const rank = ({ name }: SlashMenuEntry): number => {
    const place = USED_MOST.indexOf(name);
    return place === -1 ? USED_MOST.length : place;
  };
  return [...entries.values()].sort(
    (left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name),
  );
}

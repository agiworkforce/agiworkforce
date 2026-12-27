import type { CustomCommand } from '@shared/stores/web-settings-store';
import { sameSetting } from './unsent-settings';

export const CUSTOM_COMMANDS_NAMESPACE = 'custom_commands';

// A save replaces whole keys of this namespace, so each command has its own: of two open pages the
// later save must not undo the other. Null is a removed command. `commands` is the whole list that
// accounts saved before; pages only read it, and an entry is newer than its place on that list. The
// server folds it into entries at the first save (`settledCustomCommands`) and leaves it empty, which
// still tells an account that keeps no command from one that was never asked.
const COMMAND = 'command.';

export interface CustomCommandsNamespace {
  commands?: unknown;
  [command: `command.${string}`]: unknown;
}

function isCustomCommand(value: unknown): value is CustomCommand {
  if (!value || typeof value !== 'object') return false;
  const command = value as Record<string, unknown>;
  return (
    typeof command['id'] === 'string' &&
    typeof command['name'] === 'string' &&
    command['name'].length > 0 &&
    typeof command['description'] === 'string' &&
    typeof command['template'] === 'string'
  );
}

/**
 * The commands `stored` holds, over `known` or its old list: those in their order, then the others
 * by age, which their ids begin with. An entry this build cannot read is left out.
 */
export function readAccountCustomCommands(
  stored: CustomCommandsNamespace,
  known: readonly CustomCommand[] | null = null,
): CustomCommand[] | null {
  const entries = new Map<string, CustomCommand | null>();
  for (const [key, value] of Object.entries(stored)) {
    if (!key.startsWith(COMMAND)) continue;
    const id = key.slice(COMMAND.length);
    if (value === null || (isCustomCommand(value) && value.id === id)) entries.set(id, value);
  }
  const listed = known ?? (Array.isArray(stored.commands) ? stored.commands : null);
  if (listed === null && entries.size === 0) return null;
  const kept = (listed ?? []).filter(isCustomCommand);
  const own = kept.flatMap((command) => {
    const entry = entries.get(command.id);
    entries.delete(command.id);
    return entry === undefined ? [command] : entry ? [entry] : [];
  });
  const added = [...entries.values()].filter((command) => command !== null);
  return [...own, ...added.sort((a, b) => (a.id < b.id ? -1 : 1))];
}

/**
 * What the server keeps after a save: every command as its own entry, and nothing of a removed one,
 * neither its text on the old list nor a null in its place. A namespace with an entry this build
 * cannot read is kept as it is.
 */
export function settledCustomCommands(stored: CustomCommandsNamespace): CustomCommandsNamespace {
  const commands = readAccountCustomCommands(stored);
  const unreadable = Object.entries(stored).some(
    ([key, value]) =>
      key.startsWith(COMMAND) &&
      value !== null &&
      !(isCustomCommand(value) && COMMAND + value.id === key),
  );
  if (commands === null || unreadable) return stored;
  return {
    commands: [],
    ...Object.fromEntries(commands.map((command) => [COMMAND + command.id, command])),
  };
}

/** What to save so the account holds `next`: only the commands that differ, null for a removed one. */
export function customCommandsDelta(
  account: readonly CustomCommand[] | null,
  next: readonly CustomCommand[],
): Record<string, CustomCommand | null> | null {
  const held = new Map((account ?? []).map((command) => [command.id, command]));
  const delta: Record<string, CustomCommand | null> = {};
  for (const command of next) {
    if (!sameSetting(held.get(command.id), command)) delta[COMMAND + command.id] = command;
    held.delete(command.id);
  }
  for (const id of held.keys()) delta[COMMAND + id] = null;
  return Object.keys(delta).length > 0 ? delta : null;
}

/** The commands a save names, by id. */
export function savedCommandIds(patch: Record<string, unknown>): string[] {
  return Object.keys(patch).map((key) => key.slice(COMMAND.length));
}

export function mergeCustomCommands(
  account: readonly CustomCommand[],
  local: readonly CustomCommand[],
): CustomCommand[] {
  const names = new Set(account.map((command) => command.name));
  return [...account, ...local.filter((command) => !names.has(command.name))];
}

export function hydratedCustomCommands(params: {
  account: readonly CustomCommand[] | null;
  local: readonly CustomCommand[];
  localOwner: string | null;
  userId: string;
}): CustomCommand[] {
  const { account, local, localOwner, userId } = params;
  const localBelongsHere = localOwner === null || localOwner === userId;
  if (account === null) return localBelongsHere ? [...local] : [];
  return localOwner === null ? mergeCustomCommands(account, local) : [...account];
}

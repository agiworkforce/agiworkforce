import type * as vscode from 'vscode';
import { Config } from '../../platform/config';
import { enforceAgentModeConsent, type ExtensionAgentMode } from './agentModeConsent';

const CHAT_MODES_KEY = 'agiWorkforce.chatModes';
const WORKSPACE_EDIT_AUTOMATICALLY_KEY = 'agiWorkforce.editAutomaticallyThreads';
const EDIT_AUTOMATICALLY = 'edit-automatically';
const MAX_REMEMBERED_CHATS = 1_000;

type SavedMode = Exclude<ExtensionAgentMode, 'bypass'> | typeof EDIT_AUTOMATICALLY;

export interface ChatMode {
  mode: ExtensionAgentMode;
  editAutomatically: boolean;
}

export type ChatModeStores = Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState'>;

export interface ChatModeView {
  threadId(): string | undefined;
  chatMode(): ChatMode;
  adopt(mode: ChatMode): void;
}

const openViews = new WeakMap<vscode.Memento, Set<ChatModeView>>();

const FREEDOM: Readonly<Record<ExtensionAgentMode, number>> = {
  plan: 0,
  ask: 1,
  auto: 3,
  bypass: 4,
};

function freedomOf({ mode, editAutomatically }: ChatMode): number {
  return mode === 'auto' && editAutomatically ? 2 : FREEDOM[mode];
}

export function isStricter(mode: ChatMode, than: ChatMode): boolean {
  return freedomOf(mode) < freedomOf(than);
}

export function isSameMode(one: ChatMode, other: ChatMode): boolean {
  return freedomOf(one) === freedomOf(other);
}

export function strictestMode(first: ChatMode, ...others: readonly ChatMode[]): ChatMode {
  return others.reduce(
    (strictest, mode) => (isStricter(mode, strictest) ? mode : strictest),
    first,
  );
}

export function allowedMode({ mode, editAutomatically }: ChatMode): ChatMode {
  const allowed = enforceAgentModeConsent(mode);
  return { mode: allowed, editAutomatically: allowed === 'auto' && editAutomatically };
}

function savedModes(stores: ChatModeStores): Map<string, SavedMode> {
  return new Map(stores.globalState.get<Array<[string, SavedMode]>>(CHAT_MODES_KEY) ?? []);
}

function savedMode(stores: ChatModeStores, threadId: string): ChatMode | undefined {
  const saved = savedModes(stores).get(threadId);
  if (saved !== undefined) {
    return saved === EDIT_AUTOMATICALLY
      ? { mode: 'auto', editAutomatically: true }
      : { mode: saved, editAutomatically: false };
  }
  const editing = stores.workspaceState.get<string[]>(WORKSPACE_EDIT_AUTOMATICALLY_KEY) ?? [];
  return editing.includes(threadId) ? { mode: 'auto', editAutomatically: true } : undefined;
}

function viewsOf(stores: ChatModeStores, threadId: string): ChatModeView[] {
  return [...(openViews.get(stores.globalState) ?? [])].filter(
    (view) => view.threadId() === threadId,
  );
}

export function showChatMode(stores: ChatModeStores, view: ChatModeView): { dispose(): void } {
  const views = openViews.get(stores.globalState) ?? new Set<ChatModeView>();
  openViews.set(stores.globalState, views.add(view));
  return { dispose: () => views.delete(view) };
}

export function ownChatMode(stores: ChatModeStores, threadId: string): ChatMode | undefined {
  const [first, ...others] = viewsOf(stores, threadId).map((view) => view.chatMode());
  const own = first === undefined ? savedMode(stores, threadId) : strictestMode(first, ...others);
  return own === undefined ? undefined : allowedMode(own);
}

export function chatMode(stores: ChatModeStores, threadId?: string): ChatMode {
  return (
    (threadId === undefined ? undefined : ownChatMode(stores, threadId)) ?? {
      mode: Config.agentMode(),
      editAutomatically: false,
    }
  );
}

export async function rememberChatMode(
  stores: ChatModeStores,
  threadId: string,
  { mode, editAutomatically }: ChatMode,
): Promise<void> {
  if (mode === 'bypass') return;
  const saved: SavedMode = mode === 'auto' && editAutomatically ? EDIT_AUTOMATICALLY : mode;
  const modes = savedModes(stores);
  if (modes.get(threadId) === saved) return;
  modes.delete(threadId);
  modes.set(threadId, saved);
  await stores.globalState.update(CHAT_MODES_KEY, [...modes].slice(-MAX_REMEMBERED_CHATS));
}

export async function chooseChatMode(
  stores: ChatModeStores,
  threadId: string,
  mode: ChatMode,
  chosenIn: ChatModeView,
): Promise<void> {
  for (const view of viewsOf(stores, threadId)) if (view !== chosenIn) view.adopt(mode);
  await rememberChatMode(stores, threadId, mode);
}

export async function carryChatMode(
  stores: ChatModeStores,
  fromThreadId: string,
  toThreadId: string,
): Promise<void> {
  const own = ownChatMode(stores, fromThreadId);
  if (own !== undefined) await rememberChatMode(stores, toThreadId, own);
}

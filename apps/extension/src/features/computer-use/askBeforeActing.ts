import type { AlwaysAskReason } from './approvalPolicy';

export const ASK_BEFORE_ACTING_KEY = 'agi_cu_ask_before_acting';

export type BrowserPermissionMode = 'ask' | 'auto' | 'full' | 'yolo';

export const DEFAULT_BROWSER_PERMISSION_MODE: BrowserPermissionMode = 'auto';

const AUTO_STORED_VALUE = 'auto';

// The key predates Auto: true meant Ask first and false meant Full access, so
// those stored values keep their meaning and anything else is the Auto default.
export function readBrowserPermissionMode(stored: unknown): BrowserPermissionMode {
  if (stored === 'always-approve') return 'yolo';
  if (stored === true) return 'ask';
  if (stored === false) return 'full';
  return DEFAULT_BROWSER_PERMISSION_MODE;
}

export function browserPermissionModeToStored(mode: BrowserPermissionMode): boolean | string {
  if (mode === 'yolo') return 'always-approve';
  if (mode === 'ask') return true;
  if (mode === 'full') return false;
  return AUTO_STORED_VALUE;
}

export interface ActionApprovalContext {
  alwaysAsk: boolean;
  reason?: AlwaysAskReason;
  crucial: boolean;
  mode: BrowserPermissionMode;
  allowedForTask: boolean;
  readsOnly: boolean;
  siteApproved: () => Promise<boolean>;
}

// Full access promises to act without asking on approved sites only; a page
// reached through a one-time grant or a navigation still asks. Auto acts on the
// sites this task was given and stops only for a crucial action.
export async function actionNeedsApproval(context: ActionApprovalContext): Promise<boolean> {
  if (context.mode === 'yolo') {
    return (
      (context.alwaysAsk && (context.reason !== 'selection' || context.crucial)) ||
      !(await context.siteApproved().catch(() => false))
    );
  }
  if (context.alwaysAsk && (context.mode !== 'auto' || context.crucial)) return true;
  if (context.allowedForTask || context.readsOnly) return false;
  if (context.mode === 'ask') return true;
  if (context.mode === 'auto') return false;
  return !(await context.siteApproved().catch(() => false));
}

export function unattendedComposerTask(text: string): string | undefined {
  const command = /^(?:-yolo|--always-approve)(?:\s+|$)/u.exec(text.trimStart());
  return command ? text.trimStart().slice(command[0].length).trim() : undefined;
}

export interface BrowserPermissionModeStorage {
  get(key: string): Promise<Record<string, unknown>>;
  onChanged: {
    addListener(
      listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
    ): void;
    removeListener(
      listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
    ): void;
  };
}

export interface LiveBrowserPermissionMode {
  readonly current: BrowserPermissionMode;
  /** Reads the stored choice again; a read that fails settles on Ask, never on a looser mode. */
  refresh(): Promise<BrowserPermissionMode>;
  stop(): void;
}

/**
 * The approval mode a running task obeys. The preference can change while the
 * task runs, and a stricter choice must apply to the very next action, not to
 * the next task.
 */
export function trackBrowserPermissionMode(
  initial: BrowserPermissionMode,
  storage: BrowserPermissionModeStorage,
): LiveBrowserPermissionMode {
  let mode = initial;
  let version = 0;
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    if (area !== 'local' || !(ASK_BEFORE_ACTING_KEY in changes)) return;
    version += 1;
    mode = readBrowserPermissionMode(changes[ASK_BEFORE_ACTING_KEY]?.newValue);
  };
  storage.onChanged.addListener(onChanged);
  return {
    get current() {
      return mode;
    },
    async refresh() {
      const started = version;
      try {
        const stored = await storage.get(ASK_BEFORE_ACTING_KEY);
        if (version === started) mode = readBrowserPermissionMode(stored[ASK_BEFORE_ACTING_KEY]);
      } catch {
        if (version === started) mode = 'ask';
      }
      return mode;
    },
    stop() {
      storage.onChanged.removeListener(onChanged);
    },
  };
}

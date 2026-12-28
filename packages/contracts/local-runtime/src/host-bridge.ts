import { PRODUCT_LINK_TARGETS } from '@agiworkforce/types';
import type { DesktopRuntimeEvent, DesktopRuntimeResponse } from './protocol';
import type {
  HostQuickWritePanel,
  HostQuickWriteSettings,
  QuickWritePreferences,
} from './quick-write';

export const DESKTOP_DEEP_LINK_SCHEME = 'agiworkforce-cloud';

export const DESKTOP_DEEP_LINK_TARGETS = [
  'chat',
  'project',
  'settings',
  'code',
  ...PRODUCT_LINK_TARGETS,
] as const;

export const CODE_HOME_DEEP_LINK_ID = 'home';

export type DesktopDeepLinkTarget = (typeof DESKTOP_DEEP_LINK_TARGETS)[number];

export interface DesktopDeepLink {
  target: DesktopDeepLinkTarget;
  id: string;
}

export function desktopDeepLink(target: DesktopDeepLinkTarget, id: string): string {
  return `${DESKTOP_DEEP_LINK_SCHEME}://${target}/${encodeURIComponent(id)}`;
}

export function parseDesktopDeepLink(url: string): DesktopDeepLink | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${DESKTOP_DEEP_LINK_SCHEME}:`) return null;

  const target = parsed.host;
  if (!(DESKTOP_DEEP_LINK_TARGETS as readonly string[]).includes(target)) return null;

  let id: string;
  try {
    id = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').replace(/\/+$/, ''));
  } catch {
    return null;
  }
  if (id === '') return null;

  return { target: target as DesktopDeepLinkTarget, id };
}

/** Layout the shell holds across its windows and relaunches. */
export const WINDOW_LAYOUT_COMMANDS = ['window_layout_read', 'window_layout_write'] as const;

export type WindowLayoutCommand = (typeof WINDOW_LAYOUT_COMMANDS)[number];

/**
 * Sign-in providers the desktop window navigates to itself, so the provider's
 * callback lands in the window that holds the session. The shell's navigation
 * policy allows these hosts; a page reads the same list to know when a sign-in
 * it starts will leave for the user's browser instead.
 */
export const HOST_IN_WINDOW_SIGN_IN_HOSTS = [
  'accounts.google.com',
  'login.microsoftonline.com',
  'login.live.com',
  'appleid.apple.com',
] as const;

export function hostKeepsSignInInWindow(url: URL): boolean {
  return (
    url.protocol === 'https:' &&
    (HOST_IN_WINDOW_SIGN_IN_HOSTS as readonly string[]).includes(url.hostname)
  );
}

/**
 * What a native menu item or a platform shortcut asks the page to do.
 *
 * These are the actions the shell cannot carry out itself: the sidebar, the
 * shortcut sheet, search, the conversation's find and the chat list are the
 * page's, not the window's. The shell owns the menu, the page owns the
 * behaviour, and this union is the whole of what crosses between them. It is
 * deliberately small; a command the page cannot honour is a dead menu item.
 *
 * The page deploys on its own schedule, so it must ignore a command it does not
 * know, and a shell release must not send a command before the page that
 * answers it is live.
 */
export const HOST_COMMANDS = [
  'toggle-sidebar',
  'show-keyboard-shortcuts',
  'find',
  'find-next',
  'find-previous',
  'find-in-files',
  'open-search',
  'open-folder',
  'new-project',
  'previous-chat',
  'next-chat',
  'previous-tab',
  'next-tab',
  'new-tab',
  'new-temporary-chat',
  'send-feedback',
  'toggle-terminal',
  'toggle-side-chat',
  'start-performance-trace',
  'toggle-chat-tabs',
  'reopen-closed-tab',
  'focus-first-tab',
  'close-active-tab',
  'close-other-tabs',
  'close-tabs-to-the-right',
  'focus-second-tab',
  'focus-third-tab',
  'focus-fourth-tab',
  'focus-fifth-tab',
  'focus-sixth-tab',
  'focus-seventh-tab',
  'focus-eighth-tab',
  'toggle-changes',
  'toggle-files',
  'focus-follow-up',
  'stop-running-turns',
] as const;

export type HostCommand = (typeof HOST_COMMANDS)[number];

/**
 * How the shell asks the page in its window to open Settings over itself. A page
 * that does so cancels the event, which is its answer; a page that is older than
 * the shell lets it pass, and the shell then uses `HOST_SETTINGS_HASH`.
 */
export const HOST_OPEN_SETTINGS_EVENT = 'agi:open-settings';

/**
 * What the shell puts behind the address of a page that did not answer
 * `HOST_OPEN_SETTINGS_EVENT`. Every page follows this address, and an older
 * shell knows no other way, so it stays as it is.
 */
export const HOST_SETTINGS_HASH = '#settings/general';

/**
 * The shell says this before it loads another address over the page, for the New Chat of its menu.
 * The page saves the chat name that is being written and hands over what the shell waits for; a
 * page that is older than the shell hands over nothing.
 */
export const HOST_PAGE_LEAVING_EVENT = 'agi:page-leaving';

export interface HostPageLeaving {
  waitUntil(work: Promise<unknown>): void;
}

/** The id of the part of the Settings window that shows a section. The shell looks for it. */
export const HOST_SETTINGS_PANE_ID = 'settings-pane';

/** The panes of a coding session that the View menu shows and hides. */
export const HOST_PANES = ['changes', 'files'] as const;

export type HostPane = (typeof HOST_PANES)[number];

export interface HostPaneState {
  available: boolean;
  open: boolean;
}

export function isHostPane(value: unknown): value is HostPane {
  return typeof value === 'string' && (HOST_PANES as readonly string[]).includes(value);
}

export function isHostCommand(value: unknown): value is HostCommand {
  return typeof value === 'string' && (HOST_COMMANDS as readonly string[]).includes(value);
}

const MAX_REPORTED_TURNS = 200;
const MAX_TURN_ID_LENGTH = 200;

/** The chats and tasks a page has working, by the ids the page knows them under. */
export interface HostRunningTurns {
  running: readonly string[];
  /** Those of `running` whose turn has used this computer: its files, commands, Chrome or screen. */
  onThisComputer: readonly string[];
}

function turnIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const ids = value.filter(
    (id): id is string => typeof id === 'string' && id !== '' && id.length <= MAX_TURN_ID_LENGTH,
  );
  return [...new Set(ids)].slice(0, MAX_REPORTED_TURNS);
}

/** What a page said it has working, bounded, or null when that is not a report. */
export function readHostRunningTurns(value: unknown): HostRunningTurns | null {
  if (!value || typeof value !== 'object') return null;
  const report = value as Record<string, unknown>;
  const running = turnIds(report['running']);
  const onThisComputer = turnIds(report['onThisComputer']);
  if (!running || !onThisComputer) return null;
  return { running, onThisComputer: onThisComputer.filter((id) => running.includes(id)) };
}

/**
 * The desktop preferences the hosted page may read and change.
 *
 * The shell owns the values; this names them so the settings panel and the
 * main process cannot drift into two spellings of the same preference. An
 * empty accelerator means the user chose no shortcut, which is a setting
 * rather than a missing one.
 */
export const HOST_SHORTCUT_KEYS = [
  'quickAsk',
  'newChat',
  'screenshot',
  'windowShot',
  'voice',
  'voiceNewChat',
  'pasteLast',
  'stop',
] as const;

export type HostShortcutKey = (typeof HOST_SHORTCUT_KEYS)[number];

export const NO_HOST_SHORTCUT = '';

/**
 * The default chord for each shortcut and the alternatives offered beside it.
 *
 * One list, because the panel offering a chord the shell will not register, or
 * the shell defaulting to one the panel never shows, are the same defect seen
 * from two sides. `apps/desktop/electron/garnishCore.ts` and
 * `apps/desktop/src/lib/globalVoiceShortcut.ts` both read these.
 */
export const HOST_SHORTCUT_CHOICES: Record<HostShortcutKey, readonly string[]> = {
  quickAsk: ['Alt+Shift+Space', 'CommandOrControl+Shift+Space', 'CommandOrControl+Alt+A'],
  newChat: ['Alt+Shift+N', 'CommandOrControl+Alt+N', 'Alt+Space'],
  screenshot: ['CommandOrControl+Shift+2', 'CommandOrControl+Shift+4', 'CommandOrControl+Alt+S'],
  windowShot: ['CommandOrControl+Shift+1', 'CommandOrControl+Alt+W', 'Alt+Shift+W'],
  voice: ['Alt+Shift+V', 'CommandOrControl+Alt+V', 'CommandOrControl+Alt+D'],
  voiceNewChat: ['Alt+Shift+D', 'CommandOrControl+Alt+Y', 'Alt+Shift+J'],
  pasteLast: ['Control+Command+V', 'Alt+Shift+P', 'Alt+Shift+I'],
  stop: ['CommandOrControl+Alt+.', 'Alt+Shift+.', 'CommandOrControl+Alt+K'],
};

/**
 * On the page while it takes a dictation. The message box is hidden then, so
 * the shell reads this to know that the next press ends the dictation.
 */
export const DICTATION_ACTIVE_ATTRIBUTE = 'data-agi-dictating';

/**
 * On `<html>` while the inactivity limit hides the account. The shell reads it
 * before it puts words of that account anywhere.
 */
export const ACCOUNT_COVERED_ATTRIBUTE = 'data-account-covered';

/** These claim no key for the whole computer until the person chooses one. */
export const OFF_BY_DEFAULT_HOST_SHORTCUTS: readonly HostShortcutKey[] = [
  'voiceNewChat',
  'pasteLast',
];

export function defaultHostShortcut(key: HostShortcutKey): string {
  if (OFF_BY_DEFAULT_HOST_SHORTCUTS.includes(key)) return NO_HOST_SHORTCUT;
  return HOST_SHORTCUT_CHOICES[key][0] ?? NO_HOST_SHORTCUT;
}

/**
 * Stop is how a person halts an agent that is moving the pointer, from
 * whatever app is in front, so it is the one shortcut that is never off. The
 * panel does not offer none for it and the shell refuses none for it.
 */
export const ALWAYS_ON_HOST_SHORTCUTS: readonly HostShortcutKey[] = ['stop'];

export function hostShortcutMayBeOff(key: HostShortcutKey): boolean {
  return !ALWAYS_ON_HOST_SHORTCUTS.includes(key);
}

/**
 * What became of a shortcut the user asked for. `off` is the user's own
 * choice; the other three are the shell reporting that the chord did not take,
 * which the panel says out loud rather than showing a control that silently
 * does nothing.
 */
export const HOST_SHORTCUT_STATUSES = [
  'registered',
  'duplicate',
  'taken',
  'malformed',
  'off',
] as const;

export type HostShortcutStatus = (typeof HOST_SHORTCUT_STATUSES)[number];

/**
 * A chord as a person reads it. macOS writes modifiers as symbols with no
 * separator, which is what its own menus do, and every other platform spells
 * the portable `CommandOrControl` token as the key that platform actually
 * presses. The desktop settings panel and the shell's tray menu both show
 * chords, so the rendering lives here rather than in either of them.
 */
const MAC_MODIFIER_SYMBOLS: Record<string, string> = {
  commandorcontrol: '\u2318',
  cmdorctrl: '\u2318',
  command: '\u2318',
  cmd: '\u2318',
  control: '\u2303',
  ctrl: '\u2303',
  alt: '\u2325',
  option: '\u2325',
  shift: '\u21e7',
};

/**
 * Electron spells the `+` key as the word `Plus`, because the token is also its
 * separator. A macOS menu shows the character, and there is no separator to
 * confuse it with once the modifiers are symbols.
 */
const MAC_KEY_SYMBOLS: Record<string, string> = { plus: '+' };

export function describeAccelerator(accelerator: string, platform: string): string {
  if (accelerator === NO_HOST_SHORTCUT) return NO_HOST_SHORTCUT;
  const parts = accelerator.split('+');
  if (!platform.includes('darwin')) {
    return parts
      .map((part) => (/^(commandorcontrol|cmdorctrl)$/i.test(part) ? 'Ctrl' : part))
      .join('+');
  }
  return parts
    .map(
      (part) =>
        MAC_MODIFIER_SYMBOLS[part.toLowerCase()] ?? MAC_KEY_SYMBOLS[part.toLowerCase()] ?? part,
    )
    .join('');
}

export interface HostMenuShortcut {
  id: string;
  description: string;
  accelerator: string;
}

/**
 * The chords the desktop shell adds on top of the ones the page binds itself.
 *
 * A native menu accelerator never reaches the page, so the page cannot discover
 * these by listening; without a shared list the app's own shortcut sheet
 * describes a browser tab while the user is looking at a desktop window. The
 * shell builds its menu from these and the sheet renders them, so neither can
 * claim a chord the other does not have.
 *
 * The page's own bindings are not repeated here, and neither are the two
 * configurable global chords, which come from the user's preferences.
 */
export const HOST_MENU_SHORTCUTS: readonly HostMenuShortcut[] = [
  { id: 'host-new-chat', description: 'New chat', accelerator: 'CommandOrControl+N' },
  { id: 'host-new-window', description: 'New window', accelerator: 'CommandOrControl+Shift+N' },
  { id: 'host-settings', description: 'Settings', accelerator: 'CommandOrControl+,' },
  { id: 'host-close-window', description: 'Close window', accelerator: 'CommandOrControl+W' },
  { id: 'host-back', description: 'Back', accelerator: 'CommandOrControl+[' },
  { id: 'host-forward', description: 'Forward', accelerator: 'CommandOrControl+]' },
  { id: 'host-actual-size', description: 'Actual size', accelerator: 'CommandOrControl+0' },
  { id: 'host-zoom-in', description: 'Zoom in', accelerator: 'CommandOrControl+Plus' },
  { id: 'host-zoom-out', description: 'Zoom out', accelerator: 'CommandOrControl+-' },
  { id: 'host-find', description: 'Find', accelerator: 'CommandOrControl+F' },
  { id: 'host-find-next', description: 'Find next', accelerator: 'CommandOrControl+G' },
  { id: 'host-find-previous', description: 'Find previous', accelerator: 'CommandOrControl+Alt+G' },
  { id: 'host-open-folder', description: 'Open folder', accelerator: 'CommandOrControl+O' },
  {
    id: 'host-previous-chat',
    description: 'Previous chat',
    accelerator: 'CommandOrControl+Shift+[',
  },
  { id: 'host-next-chat', description: 'Next chat', accelerator: 'CommandOrControl+Shift+]' },
  { id: 'host-previous-tab', description: 'Previous tab', accelerator: 'Ctrl+Shift+Tab' },
  { id: 'host-next-tab', description: 'Next tab', accelerator: 'Ctrl+Tab' },
  { id: 'host-new-tab', description: 'New tab', accelerator: 'CommandOrControl+T' },
];

/**
 * The platform a `HostBridge.platform` value names, as a person would say it.
 *
 * The bridge carries an id (`electron-darwin`), which is the right thing to
 * branch on and the wrong thing to show. A platform this does not recognise
 * answers null so the surface says nothing rather than printing the id.
 */
const HOST_PLATFORM_NAMES: Record<string, string> = {
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
};

export function describeHostPlatform(platform: string): string | null {
  const suffix = platform.split('-').pop() ?? '';
  return HOST_PLATFORM_NAMES[suffix] ?? null;
}

export const SESSION_COMPLETION_ALERTS = ['never', 'background', 'always'] as const;

export type SessionCompletionAlerts = (typeof SESSION_COMPLETION_ALERTS)[number];

export const SESSION_COMPLETION_ALERT_LABELS: Record<SessionCompletionAlerts, string> = {
  never: 'Never',
  background: 'While the app is in the background',
  always: 'Always',
};

export const DEFAULT_SESSION_COMPLETION_ALERTS: SessionCompletionAlerts = 'background';

export interface HostPreferences {
  launchAtLogin: boolean;
  quickAskShortcut: string;
  screenshotShortcut: string;
  windowShotShortcut: string;
  voiceShortcut: string;
  showInMenuBar: boolean;
  /**
   * Where the AGI CLI lives when it is not on the PATH the app was launched
   * with. Empty means the shell resolves `agi` from that PATH, which is what a
   * terminal install already puts there.
   */
  cliPath: string;
  sessionCompletionAlerts: SessionCompletionAlerts;
  sessionApprovalAlerts: boolean;
  /**
   * Optional because the page is deployed ahead of the shells that host it: a
   * build from before these existed answers without them, and the panel offers
   * no control the shell would ignore.
   */
  stopShortcut?: string;
  newChatShortcut?: string;
  voiceNewChatShortcut?: string;
  /** Puts the last Quick Write text in again. Absent where there is no Quick Write. */
  pasteLastShortcut?: string;
  agentNotifications?: HostAgentNotificationPreferences;
  /**
   * Whether Quick Write is on: a held key, or the dictation shortcut pressed
   * while another app is in front, writes into that app.
   */
  quickWriteEnabled?: boolean;
  /** How Quick Write behaves. Absent where the shell has no Quick Write. */
  quickWrite?: QuickWritePreferences;
  /**
   * Whether the shell holds off system sleep while a local agent turn runs.
   * A paired phone following this computer holds it regardless, because the
   * session it drives ends when the computer sleeps.
   */
  preventSleepWhileRunning?: boolean;
  /**
   * Put in front of the branch the shell creates when a pull request is opened
   * from a worktree that has no branch of its own. Empty means no prefix.
   */
  worktreeBranchPrefix?: string;
  /**
   * The folder new worktrees are created in. Empty means the CLI's default.
   * A page cannot name a folder: writing an empty string restores the default,
   * and writing anything else opens the system folder picker, so the saved
   * path is always one the user chose there.
   */
  worktreeLocation?: string;
  /** Whether the system asks for a place for each file downloaded from the app's own windows. */
  askWhereToSave?: boolean;
  /**
   * The folder those files go to while it does not ask. Empty means the
   * system's Downloads folder. Written like `worktreeLocation`: a page never
   * names the folder, it only opens the system folder picker.
   */
  downloadFolder?: string;
  /**
   * Whether automatic update downloads wait while macOS reports the network as
   * constrained or expensive. Absent where the shell does not update itself.
   */
  pauseUpdatesOnLowData?: boolean;
  /** Days without activity after which a local session is archived; 0 is off. */
  autoArchiveIdleDays?: AutoArchiveIdleDays;
  /** How the terminal in coding sessions draws its cursor, copies and keeps history. */
  terminal?: HostTerminalPreferences;
  /**
   * Whether AGI Code opens in this app. Off until the person turns it on and
   * confirms in a native dialog; absent from shells that do not carry it.
   */
  agiCode?: boolean;
}

export const DEFAULT_WORKTREE_BRANCH_PREFIX = 'agi/';

export const MAX_WORKTREE_BRANCH_PREFIX_LENGTH = 40;

const WORKTREE_BRANCH_PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

export function isWorktreeBranchPrefix(value: string): boolean {
  if (value === '') return true;
  return (
    value.length <= MAX_WORKTREE_BRANCH_PREFIX_LENGTH &&
    WORKTREE_BRANCH_PREFIX_PATTERN.test(value) &&
    !value.includes('..') &&
    !value.includes('//') &&
    !value.includes('/.') &&
    !value.endsWith('.')
  );
}

export const AUTO_ARCHIVE_IDLE_DAYS = [0, 7, 14, 30] as const;

export type AutoArchiveIdleDays = (typeof AUTO_ARCHIVE_IDLE_DAYS)[number];

export function isAutoArchiveIdleDays(value: unknown): value is AutoArchiveIdleDays {
  return (AUTO_ARCHIVE_IDLE_DAYS as readonly unknown[]).includes(value);
}

export const TERMINAL_CURSOR_STYLES = ['block', 'bar', 'underline'] as const;

export type TerminalCursorStyle = (typeof TERMINAL_CURSOR_STYLES)[number];

export const TERMINAL_SCROLLBACK_LINES = [1_000, 5_000, 10_000, 50_000] as const;

export type TerminalScrollbackLines = (typeof TERMINAL_SCROLLBACK_LINES)[number];

export interface HostTerminalPreferences {
  cursorStyle: TerminalCursorStyle;
  cursorBlink: boolean;
  copyOnSelect: boolean;
  scrollback: TerminalScrollbackLines;
}

export const DEFAULT_TERMINAL_PREFERENCES: HostTerminalPreferences = {
  cursorStyle: 'block',
  cursorBlink: true,
  copyOnSelect: false,
  scrollback: 5_000,
};

export function normalizeTerminalPreferences(
  raw: unknown,
  fallback: HostTerminalPreferences = DEFAULT_TERMINAL_PREFERENCES,
): HostTerminalPreferences {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const cursorStyle = source['cursorStyle'];
  const scrollback = source['scrollback'];
  return {
    cursorStyle: (TERMINAL_CURSOR_STYLES as readonly unknown[]).includes(cursorStyle)
      ? (cursorStyle as TerminalCursorStyle)
      : fallback.cursorStyle,
    cursorBlink:
      typeof source['cursorBlink'] === 'boolean' ? source['cursorBlink'] : fallback.cursorBlink,
    copyOnSelect:
      typeof source['copyOnSelect'] === 'boolean' ? source['copyOnSelect'] : fallback.copyOnSelect,
    scrollback: (TERMINAL_SCROLLBACK_LINES as readonly unknown[]).includes(scrollback)
      ? (scrollback as TerminalScrollbackLines)
      : fallback.scrollback,
  };
}

export const HOST_SHORTCUT_PREFERENCE_KEYS: Record<HostShortcutKey, keyof HostPreferences> = {
  quickAsk: 'quickAskShortcut',
  newChat: 'newChatShortcut',
  screenshot: 'screenshotShortcut',
  windowShot: 'windowShotShortcut',
  voice: 'voiceShortcut',
  voiceNewChat: 'voiceNewChatShortcut',
  pasteLast: 'pasteLastShortcut',
  stop: 'stopShortcut',
};

/**
 * When the desktop shell raises a native notification for a local coding
 * agent. `unfocused` stays quiet while any AGI Cloud window is in front.
 */
export const HOST_AGENT_NOTIFICATION_MODES = ['always', 'unfocused', 'never'] as const;

export type HostAgentNotificationMode = (typeof HOST_AGENT_NOTIFICATION_MODES)[number];

export const HOST_AGENT_NOTIFICATION_KINDS = [
  'approval',
  'question',
  'turn-complete',
  'turn-failed',
] as const;

export type HostAgentNotificationKind = (typeof HOST_AGENT_NOTIFICATION_KINDS)[number];

export interface HostAgentNotificationPreferences {
  when: HostAgentNotificationMode;
  muted: HostAgentNotificationKind[];
  sound: boolean;
  /**
   * Whether a notification raised while no app window is in front also bounces
   * the Dock icon on macOS or flashes the taskbar button elsewhere. Optional
   * because a shell that predates it answers without it, and the panel offers
   * no row that shell would ignore.
   */
  drawAttention?: boolean;
}

export const DEFAULT_HOST_AGENT_NOTIFICATIONS: HostAgentNotificationPreferences = {
  when: 'unfocused',
  muted: [],
  sound: true,
  drawAttention: false,
};

export interface HostPreferencesState {
  preferences: HostPreferences;
  /** Partial for the same reason as `stopShortcut`: an older shell reports fewer keys. */
  shortcutStatus: Partial<Record<HostShortcutKey, HostShortcutStatus>>;
  /**
   * Why a write was not taken, for the person to read. It is a value and not a
   * rejection because Electron rewrites the text of a rejected call, so the
   * page could no longer tell the shell's own sentence from a runtime error.
   */
  refusal?: string;
}

export interface HostNotifyRequest {
  title: string;
  body?: string;
  /**
   * Where clicking the notification takes the user. Delivered back through the
   * deep-link subscription rather than a second channel, so one router in the
   * page resolves both an external `agiworkforce-cloud://` open and a click on
   * a notification the page itself raised.
   */
  deepLink?: string;
}

/**
 * What a build of this app offers the page it hosts, and what it installs over
 * itself to become a newer one.
 *
 * `available` false with `version` equal to `currentVersion` is the answer
 * before any release is published, not a failure: the release route reports no
 * signed installer and the shell says so rather than throwing.
 *
 * A shell that updates in place reports `downloading` while it fetches the
 * newer build and `readyToInstall` once a restart would apply it; then
 * `restartToUpdate` restarts into it. `openUpdateInstaller` only ever opens
 * `downloadUrl`, the signed installer to fetch by hand.
 */
export interface HostUpdateAvailability {
  available: boolean;
  currentVersion: string;
  /** Restart target when ready; empty if that staged identity is unknown. */
  version: string;
  publishedAt?: string;
  downloadUrl: string;
  installsAutomatically?: boolean;
  nativeUpdateState?: 'unsupported' | 'idle' | 'checking' | 'downloading' | 'ready' | 'failed';
  /** Null means a package is staged but its version is unknown. */
  stagedVersion?: string | null;
  /** Published metadata, independent of the staged package identified by version. */
  latestVersion?: string;
  metadataError?: string;
  readyToInstall?: boolean;
  downloading?: boolean;
  /** The shell downloads this version later, because macOS says to spare the network it is on. */
  waitingForNetwork?: boolean;
  /** ISO timestamp of the shell's most recent check, scheduled or asked for. */
  checkedAt?: string;
  /**
   * Why the check did not complete, for the person to read. When it is present
   * nothing else here describes a published version.
   */
  failure?: string;
}

/**
 * Whether the window hosting the page can step back or forward through its
 * own history. The shell reads this from the window's session history, which
 * also holds the sign-in pages a page's `history` object cannot see.
 */
export interface HostNavigationState {
  canGoBack: boolean;
  canGoForward: boolean;
}

export const HOST_NAVIGATION_DIRECTIONS = ['back', 'forward'] as const;

export type HostNavigationDirection = (typeof HOST_NAVIGATION_DIRECTIONS)[number];

export function isHostNavigationDirection(value: unknown): value is HostNavigationDirection {
  return (
    typeof value === 'string' && (HOST_NAVIGATION_DIRECTIONS as readonly string[]).includes(value)
  );
}

export const NO_HOST_NAVIGATION: HostNavigationState = { canGoBack: false, canGoForward: false };

export function isHostNavigationState(value: unknown): value is HostNavigationState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Record<string, unknown>;
  return typeof state['canGoBack'] === 'boolean' && typeof state['canGoForward'] === 'boolean';
}

/**
 * The IPC channels behind `HostBridge.navigation`: `read` and `go` are
 * invoked by the page, `changed` is sent by the shell after every navigation
 * of the window that hosts it.
 */
export const HOST_NAVIGATION_CHANNELS = {
  read: 'agi:navigation-read',
  go: 'agi:navigation-go',
  changed: 'agi:navigation-changed',
} as const;

/**
 * Back and forward for the window hosting the page. Each call acts on that
 * window alone, never on whichever window happens to be in front.
 */
export interface HostNavigation {
  read(): Promise<HostNavigationState>;
  /** Resolves once the step is asked for; the new state arrives through `onChange`. */
  go(direction: HostNavigationDirection): Promise<void>;
  onChange(callback: (state: HostNavigationState) => void): () => void;
}

/**
 * The IPC channels behind `HostBridge.zoom`: `read` is invoked by the page,
 * `changed` is sent by the shell after it changes the window's zoom.
 */
export const HOST_ZOOM_CHANNELS = {
  read: 'agi:zoom-read',
  changed: 'agi:zoom-changed',
} as const;

/** The page's zoom factor: 1 is 100%, and the shell steps it by 1.2 either way. */
export const DEFAULT_HOST_ZOOM_FACTOR = 1;

/**
 * Whether a value from the shell is a zoom factor a layout can divide by.
 * Anything else is read as no zoom, so a malformed message cannot collapse the
 * reserved title strip to nothing or blow it up.
 */
export function isHostZoomFactor(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * The zoom factor of the window hosting the page, as the shell holds it.
 *
 * The page cannot work this out for itself: `outerWidth / innerWidth` is a
 * ratio of two sizes measured at different moments, and after a window resize
 * it reads a stale zoom until the next resize, which left the title-strip
 * controls over the window buttons.
 */
export interface HostZoom {
  read(): Promise<number>;
  onChange(callback: (factor: number) => void): () => void;
}

/**
 * The IPC channels behind `HostBridge.fullScreen`: `read` is invoked by the
 * page, `changed` is sent by the shell when its window enters or leaves full
 * screen.
 */
export const HOST_FULL_SCREEN_CHANNELS = {
  read: 'agi:full-screen-read',
  changed: 'agi:full-screen-changed',
} as const;

/**
 * Whether the window hosting the page fills the screen. The window buttons are
 * gone then, so the page keeps no room for them and nothing drags the window.
 */
export interface HostFullScreen {
  read(): Promise<boolean>;
  onChange(callback: (fullScreen: boolean) => void): () => void;
}

/**
 * What asking the shell to restart into a downloaded update did: `restarting`
 * when the app is quitting to install it, `deferred` when the user chose to
 * keep work that a restart would stop, and `not-ready` when no downloaded
 * update is waiting.
 */
export type HostRestartOutcome = 'restarting' | 'deferred' | 'not-ready';

/**
 * What the desktop shell offers a page it hosts.
 *
 * `apps/web` runs unchanged in a browser, where `window.agiHost` is absent and
 * every desktop-only control stays unrendered. The Electron preload adds
 * members beyond these; those stay in the desktop's own contract because a
 * hosted page has no business driving the window or the account bridge. The
 * updater is here instead, because the page is the shell's only settings
 * surface and a check reachable solely from the tray is one most users never
 * find.
 */
export type HostShell = 'tauri' | 'electron';

export interface HostBridge {
  readonly platform: string;
  /**
   * Which shell hosts the page. `platform` names the operating system and
   * cannot answer this: both shells run on all three.
   */
  readonly shell: HostShell;
  readonly appVersion: string;
  readonly browserSignIn?: { readonly cancellation: true };
  /**
   * The shell runs a device step of one id once: a page that asks for it again,
   * after a reload or from another window, gets the same step and its answer.
   */
  readonly deviceSteps?: { readonly rejoin: true };
  invokeRuntime<T = unknown>(
    command: string,
    args?: Record<string, unknown>,
  ): Promise<DesktopRuntimeResponse<T>>;
  onDeepLink(callback: (url: string) => void): () => void;
  onVoiceHotkey(callback: () => void): () => void;
  /**
   * Progress from a runtime command that outlives its response, which today is
   * a local command's output arriving line by line while it still runs.
   */
  onRuntimeEvent(callback: (event: DesktopRuntimeEvent) => void): () => void;
  onHostCommand(callback: (command: HostCommand) => void): () => void;
  /**
   * Tells the window menu whether this page has a terminal pane, and whether
   * that pane is open. Absent on a shell that predates the menu item.
   */
  setTerminalState?(state: { available: boolean; open: boolean }): void;
  /**
   * Tells the window menu whether this page can open a side chat, and whether
   * that pane is open. Absent on a shell that predates the menu item.
   */
  setSideChatState?(state: { available: boolean; open: boolean }): void;
  /**
   * Whether the front page has one of these panes, and whether it is open. The
   * View menu enables and names its item by it. Absent on a shell that predates
   * it.
   */
  setPaneState?(pane: HostPane, state: HostPaneState): void;
  /**
   * Tells the shell which chats and tasks this page has working, so Stop Agents
   * can say what it stopped and quitting can say what it cuts off. A page sends
   * it once when it opens, also with nothing working: a page that never did is
   * one the shell cannot speak for. Absent on a shell that predates it.
   */
  setRunningTurns?(turns: HostRunningTurns): void;
  readPreferences(): Promise<HostPreferencesState>;
  /** Answers with what is in force, and with `refusal` when the shell did not take the change. */
  writePreferences(patch: Partial<HostPreferences>): Promise<HostPreferencesState>;
  openExternal(url: string): Promise<void>;
  notify(request: HostNotifyRequest): Promise<void>;
  checkForUpdate(): Promise<HostUpdateAvailability>;
  openUpdateInstaller(): Promise<void>;
  /**
   * Absent from shells that predate it; those never report `readyToInstall`.
   * Shells that predate the outcome resolve with nothing.
   */
  restartToUpdate?(): Promise<HostRestartOutcome | void>;
  /** Present only in a shell with Quick Write: what its settings page needs. */
  readonly quickWrite?: HostQuickWriteSettings;
  /** Present only in the window the shell opens over another app for Quick Write. */
  readonly quickWritePanel?: HostQuickWritePanel;
  /**
   * Present only in a shell that draws its own window history controls in the
   * page. A browser has its own, and an older shell lacks it, so the page draws
   * back and forward only when this exists.
   */
  readonly navigation?: HostNavigation;
  /**
   * Present only in a shell that holds the window's zoom factor for the page.
   * The page falls back to estimating it from the window's sizes when this is
   * absent, which is what a shell that predates it needs.
   */
  readonly zoom?: HostZoom;
  /** Absent from shells that predate it, where the page keeps the window buttons' room. */
  readonly fullScreen?: HostFullScreen;
}

declare global {
  interface Window {
    agiHost?: HostBridge;
  }
}

export function getHostBridge(): HostBridge | null {
  if (typeof window === 'undefined') return null;
  return window.agiHost ?? null;
}

/**
 * Whether this shell has a Local mode at all.
 *
 * AGI Cloud is the Electron shell and answers every turn in the cloud
 * (D-2026-09-15-04), so it offers no on-device model, no server address and no
 * local provider credential. A bridge that names no shell is an older build
 * than this page and is read as Cloud-only: guessing the other way renders the
 * one surface that decision forbids.
 */
export function hostHasLocalMode(bridge: HostBridge | null | undefined): boolean {
  return bridge?.shell === 'tauri';
}

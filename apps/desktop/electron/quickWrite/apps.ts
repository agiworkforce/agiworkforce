import type {
  QuickWriteApp,
  QuickWriteAppKind,
  QuickWriteContextRule,
} from '@agiworkforce/local-runtime-contract';
import { saysPrivate } from './privateWindows';

/**
 * Apps Quick Write never types into, whatever the person's own list says. A
 * terminal runs what is typed, and a password manager or a sign-in prompt is
 * where a misheard word becomes a secret. Matched by exact identifier, or by
 * prefix where one ends in a dot.
 */
const TERMINALS: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.Terminal', name: 'Terminal' },
  { bundleId: 'com.googlecode.iterm2', name: 'iTerm' },
  { bundleId: 'dev.warp.', name: 'Warp' },
  { bundleId: 'com.mitchellh.ghostty', name: 'Ghostty' },
  { bundleId: 'net.kovidgoyal.kitty', name: 'kitty' },
  { bundleId: 'org.alacritty', name: 'Alacritty' },
  { bundleId: 'com.github.wez.wezterm', name: 'WezTerm' },
  { bundleId: 'co.zeit.hyper', name: 'Hyper' },
  { bundleId: 'org.tabby', name: 'Tabby' },
  { bundleId: 'com.termius-dmg.mac', name: 'Termius' },
  { bundleId: 'dev.commandline.waveterm', name: 'Wave' },
  { bundleId: 'com.raphaelamorim.rio', name: 'Rio' },
];

/**
 * What is typed here arrives on another computer, where it can land in a shell,
 * and some of these apps garble it. The text is copied instead.
 */
const REMOTE_SCREENS: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.ScreenSharing', name: 'Screen Sharing' },
  { bundleId: 'com.microsoft.rdc.macos', name: 'Windows App' },
  { bundleId: 'com.citrix.receiver.', name: 'Citrix Workspace' },
  { bundleId: 'com.omnissa.horizon.', name: 'Omnissa Horizon' },
  { bundleId: 'com.teamviewer.TeamViewer', name: 'TeamViewer' },
  { bundleId: 'com.philandro.anydesk', name: 'AnyDesk' },
  { bundleId: 'com.p5sys.jump.mac.viewer.', name: 'Jump Desktop' },
  { bundleId: 'com.realvnc.rvncconnect', name: 'RealVNC Connect' },
  { bundleId: 'com.lemonmojo.RoyalTSX.App', name: 'Royal TSX' },
  { bundleId: 'com.carriez.rustdesk', name: 'RustDesk' },
  { bundleId: 'com.nomachine.nxdock', name: 'NoMachine' },
  { bundleId: 'com.moonlight-stream.Moonlight', name: 'Moonlight' },
  { bundleId: 'tv.parsec.www', name: 'Parsec' },
  { bundleId: 'com.parallels.desktop.console', name: 'Parallels Desktop' },
  { bundleId: 'com.utmapp.UTM', name: 'UTM' },
];

const PASSWORD_APPS: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.Passwords', name: 'Passwords' },
  { bundleId: 'com.apple.keychainaccess', name: 'Keychain Access' },
  { bundleId: 'com.1password.', name: '1Password' },
  { bundleId: 'com.agilebits.', name: '1Password 7' },
  { bundleId: 'com.bitwarden.desktop', name: 'Bitwarden' },
  { bundleId: 'com.lastpass.', name: 'LastPass' },
  { bundleId: 'com.dashlane.', name: 'Dashlane' },
  { bundleId: 'org.keepassxc.keepassxc', name: 'KeePassXC' },
  { bundleId: 'com.markmcguill.strongbox', name: 'Strongbox' },
  { bundleId: 'in.sinew.', name: 'Enpass' },
  { bundleId: 'me.proton.pass.', name: 'Proton Pass' },
  { bundleId: 'com.nordpass.', name: 'NordPass' },
  { bundleId: 'com.keepersecurity.', name: 'Keeper' },
  { bundleId: 'com.callpod.keepermac.lite', name: 'Keeper' },
  { bundleId: 'com.siber.roboform', name: 'RoboForm' },
];

const SIGN_IN_PROMPTS: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.SecurityAgent', name: 'macOS sign-in' },
  { bundleId: 'com.apple.LocalAuthentication.UIAgent', name: 'Touch ID' },
  { bundleId: 'com.apple.loginwindow', name: 'Login window' },
];

function named(list: readonly QuickWriteApp[], bundleId: string | null): boolean {
  if (bundleId === null) return false;
  const id = bundleId.toLowerCase();
  return list.some((app) => {
    const known = app.bundleId.toLowerCase();
    return known.endsWith('.') ? id.startsWith(known) : id === known;
  });
}

/** The built-in list as the settings page shows it. */
export function builtInExclusions(): QuickWriteApp[] {
  return [...TERMINALS, ...REMOTE_SCREENS, ...PASSWORD_APPS];
}

const CODE_EDITORS: readonly QuickWriteApp[] = [
  { bundleId: 'com.microsoft.VSCode', name: 'Visual Studio Code' },
  { bundleId: 'com.microsoft.VSCodeInsiders', name: 'Visual Studio Code Insiders' },
  { bundleId: 'com.vscodium', name: 'VSCodium' },
  { bundleId: 'com.todesktop.230313mzl4w4u92', name: 'Cursor' },
  { bundleId: 'com.exafunction.windsurf', name: 'Windsurf' },
  { bundleId: 'com.apple.dt.Xcode', name: 'Xcode' },
  { bundleId: 'com.jetbrains.', name: 'JetBrains' },
  { bundleId: 'com.google.android.studio', name: 'Android Studio' },
  { bundleId: 'com.sublimetext.', name: 'Sublime Text' },
  { bundleId: 'dev.zed.', name: 'Zed' },
  { bundleId: 'com.panic.Nova', name: 'Nova' },
  { bundleId: 'com.barebones.bbedit', name: 'BBEdit' },
];

const MAIL: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.mail', name: 'Mail' },
  { bundleId: 'com.microsoft.Outlook', name: 'Outlook' },
  { bundleId: 'com.readdle.', name: 'Spark' },
  { bundleId: 'com.superhuman.', name: 'Superhuman' },
  { bundleId: 'com.mimestream.Mimestream', name: 'Mimestream' },
];

const CHAT: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.MobileSMS', name: 'Messages' },
  { bundleId: 'com.tinyspeck.slackmacgap', name: 'Slack' },
  { bundleId: 'com.hnc.Discord', name: 'Discord' },
  { bundleId: 'net.whatsapp.WhatsApp', name: 'WhatsApp' },
  { bundleId: 'ru.keepcoder.Telegram', name: 'Telegram' },
  { bundleId: 'com.microsoft.teams2', name: 'Teams' },
  { bundleId: 'org.whispersystems.signal-desktop', name: 'Signal' },
];

const DOCUMENTS: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.TextEdit', name: 'TextEdit' },
  { bundleId: 'com.apple.Notes', name: 'Notes' },
  { bundleId: 'com.apple.iWork.', name: 'Pages' },
  { bundleId: 'com.microsoft.Word', name: 'Word' },
  { bundleId: 'notion.id', name: 'Notion' },
  { bundleId: 'md.obsidian', name: 'Obsidian' },
  { bundleId: 'net.shinyfrog.bear', name: 'Bear' },
];

const BROWSERS: readonly QuickWriteApp[] = [
  { bundleId: 'com.apple.Safari', name: 'Safari' },
  { bundleId: 'com.apple.SafariTechnologyPreview', name: 'Safari Technology Preview' },
  { bundleId: 'com.google.Chrome', name: 'Chrome' },
  { bundleId: 'com.google.Chrome.', name: 'Chrome' },
  { bundleId: 'org.chromium.Chromium', name: 'Chromium' },
  { bundleId: 'com.microsoft.edgemac', name: 'Edge' },
  { bundleId: 'org.mozilla.', name: 'Firefox' },
  { bundleId: 'com.brave.Browser', name: 'Brave' },
  { bundleId: 'company.thebrowser.', name: 'Arc' },
  { bundleId: 'com.vivaldi.Vivaldi', name: 'Vivaldi' },
  { bundleId: 'com.operasoftware.', name: 'Opera' },
  { bundleId: 'com.kagi.kagimacOS', name: 'Orion' },
  { bundleId: 'com.duckduckgo.macos.browser', name: 'DuckDuckGo' },
];

const SITE_KINDS: ReadonlyArray<[RegExp, QuickWriteAppKind]> = [
  [/^(mail\.google\.com|outlook\.(live|office)\.com|mail\.proton\.me|mail\.yahoo\.com)$/u, 'mail'],
  [/^(app\.slack\.com|discord\.com|web\.whatsapp\.com|teams\.microsoft\.com)$/u, 'chat'],
  [/^(docs\.google\.com|www\.notion\.so)$/u, 'document'],
];

export interface FocusReading {
  app: string;
  pid: number;
  bundleId: string | null;
  /** `unknown` is an app that says nothing about its focus; it is not a refusal. */
  editable: 'yes' | 'no' | 'unknown';
  secure: boolean;
  /** The field belongs to a terminal, in an app that is not one by name. */
  terminal: boolean;
  /** macOS may hand this app a web address to open. */
  browser: boolean;
  window: string | null;
  /** The page a person sees, never a frame inside it. */
  address: string | null;
  selection: string;
  selectionCut: boolean;
  /** One character on each side of the cursor; null when the app does not say. */
  before: string | null;
  after: string | null;
}

export function siteOf(address: string | null): string | null {
  if (address === null) return null;
  try {
    const url = new URL(address);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.hostname : null;
  } catch {
    return null;
  }
}

export function isBrowser(focus: Pick<FocusReading, 'bundleId' | 'browser'>): boolean {
  return focus.browser || named(BROWSERS, focus.bundleId);
}

export function appKind(
  bundleId: string | null,
  focus: Pick<FocusReading, 'bundleId' | 'browser' | 'address'> | null,
): QuickWriteAppKind {
  if (named(MAIL, bundleId)) return 'mail';
  if (named(CHAT, bundleId)) return 'chat';
  if (named(CODE_EDITORS, bundleId)) return 'code';
  if (named(DOCUMENTS, bundleId)) return 'document';
  if (!focus) return 'other';
  const site = siteOf(focus.address);
  const known = SITE_KINDS.find(([pattern]) => site !== null && pattern.test(site))?.[1];
  return known ?? (isBrowser(focus) ? 'browser' : 'other');
}

export type Standing =
  /** Text may go in. */
  | 'open'
  /** Never typed into; what was said can still be copied. */
  | 'excluded'
  /** Nothing is recorded or copied here. */
  | 'guarded';

/**
 * What Quick Write may do in the app in front, from what is known before
 * anything about its focused field is.
 */
export function standingOf(bundleId: string | null, excluded: readonly QuickWriteApp[]): Standing {
  if (named(SIGN_IN_PROMPTS, bundleId) || named(PASSWORD_APPS, bundleId)) return 'guarded';
  if (named(TERMINALS, bundleId) || named(REMOTE_SCREENS, bundleId)) return 'excluded';
  return excluded.some((app) => app.bundleId === bundleId) ? 'excluded' : 'open';
}

/**
 * A private window is one the person asked to leave no trace of. A browser
 * that does not say what its window is called is treated as private, because
 * the question cannot be answered.
 */
export function isPrivateWindow(
  focus: Pick<FocusReading, 'bundleId' | 'browser' | 'window'>,
): boolean {
  if (!isBrowser(focus)) return false;
  // How a browser that is not listed marks a private window is not known.
  if (!named(BROWSERS, focus.bundleId)) return true;
  return focus.window === null || saysPrivate(focus.window);
}

/**
 * What a saved answer about reading windows is kept under. Anything that shows
 * a web page is asked about page by page, so one answer never covers the web.
 */
export function contextSubject(
  focus: Pick<FocusReading, 'app' | 'bundleId' | 'browser' | 'address'>,
): Pick<QuickWriteContextRule, 'kind' | 'subject' | 'label'> | null {
  const site = siteOf(focus.address);
  if (site !== null) return { kind: 'site', subject: site, label: site };
  return focus.bundleId === null || isBrowser(focus)
    ? null
    : { kind: 'app', subject: focus.bundleId, label: focus.app };
}

export function contextRuleFor(
  rules: readonly QuickWriteContextRule[],
  subject: Pick<QuickWriteContextRule, 'kind' | 'subject'>,
): QuickWriteContextRule | null {
  return (
    rules.find((rule) => rule.kind === subject.kind && rule.subject === subject.subject) ?? null
  );
}

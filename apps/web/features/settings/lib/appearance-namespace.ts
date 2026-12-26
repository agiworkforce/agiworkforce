import { SHOW_MODEL_NAME_KEY } from '@agiworkforce/types';
import type { ShortcutChord } from '@agiworkforce/unified-chat';
import { isCodeThemeId, type CodeThemeId } from '@agiworkforce/unified-chat/shiki-highlighter';
import type {
  AccentColor,
  ChatFont,
  ChatTextSize,
  FollowUpBehavior,
  MotionPreference,
  VoiceSpeed,
} from '@shared/stores/web-settings-store';
import { sameSetting } from './unsent-settings';

export const APPEARANCE_NAMESPACE = 'appearance';
export const LANGUAGE_NAMESPACE = 'language';

export type SyncedTheme = 'light' | 'dark' | 'system';

export interface AppearanceSettings {
  theme: SyncedTheme;
  accentColor: AccentColor;
  chatFont: ChatFont;
  chatTextSize: ChatTextSize;
  motion: MotionPreference;
  highContrast: boolean;
  codeBlockWrap: boolean;
  codeTheme: CodeThemeId;
  sendWithEnter: boolean;
  followUpSuggestionsEnabled: boolean;
  showModelName: boolean;
  followUpBehavior: FollowUpBehavior;
  dictationEnabled: boolean;
  voiceSpeed: VoiceSpeed;
  hiddenNavIds: string[];
  shortcutBindings: Record<string, ShortcutChord>;
  disabledShortcutIds: string[];
}

export interface AppearanceNamespace {
  theme?: SyncedTheme;
  accentColor?: string;
  font?: string;
  textSize?: ChatTextSize;
  motion?: MotionPreference;
  highContrast?: boolean;
  codeBlockWrap?: boolean;
  codeTheme?: CodeThemeId;
  sendWithEnter?: boolean;
  followUpSuggestions?: boolean;
  [SHOW_MODEL_NAME_KEY]?: boolean;
  followUpBehavior?: FollowUpBehavior;
  dictationEnabled?: boolean;
  voiceSpeed?: VoiceSpeed;
  [hidden: `hiddenNav.${string}`]: true | null | undefined;
  [keys: `shortcutKeys.${string}`]: ShortcutChord | null | undefined;
  [off: `shortcutOff.${string}`]: true | null | undefined;
}

type EntrySettings = Pick<
  AppearanceSettings,
  'hiddenNavIds' | 'shortcutBindings' | 'disabledShortcutIds'
>;

// Mobile's vocabulary (cloudSettingsMapping.ts), so the two surfaces share one
// copy. Mobile's 'neutral' has no web equivalent and is absent from the reverse
// map on purpose: hydrating it must leave web alone.
const ACCENT_TO_CLOUD: Readonly<Record<AccentColor, string>> = {
  default: 'blue',
  green: 'green',
  blue: 'blue',
  violet: 'violet',
  rose: 'rose',
};

const CLOUD_TO_ACCENT: Readonly<Record<string, AccentColor>> = {
  amber: 'default',
  green: 'green',
  blue: 'blue',
  violet: 'violet',
  rose: 'rose',
};

const FONT_TO_CLOUD: Readonly<Record<ChatFont, string>> = {
  default: 'default',
  sans: 'system',
  serif: 'serif',
  dyslexic: 'dyslexic',
};

const CLOUD_TO_FONT: Readonly<Record<string, ChatFont>> = {
  default: 'default',
  system: 'sans',
  sans: 'sans',
  serif: 'serif',
  dyslexic: 'dyslexic',
};

const THEMES: readonly SyncedTheme[] = ['light', 'dark', 'system'];
const TEXT_SIZES: readonly ChatTextSize[] = ['small', 'default', 'large'];
const MOTIONS: readonly MotionPreference[] = ['system', 'reduced'];
const VOICE_SPEEDS: readonly VoiceSpeed[] = ['slow', 'normal', 'fast'];
// A save replaces whole keys of this namespace, so each shortcut and each sidebar item has its own:
// browsers that change different ones must not undo each other. Null is a default chosen on purpose;
// a missing key is one the account has never been told about, which a browser may still have to send.
const HIDDEN_NAV = 'hiddenNav.';
const SHORTCUT_KEYS = 'shortcutKeys.';
const SHORTCUT_OFF = 'shortcutOff.';
const ENTRY_PREFIXES = [HIDDEN_NAV, SHORTCUT_KEYS, SHORTCUT_OFF];
/** Where accounts saved before sidebar items had their own entries still hold them. */
export const HIDDEN_NAV_LIST = 'hiddenNavIds';
const CHORD_MODIFIERS = ['ctrl', 'meta', 'control', 'shift', 'alt'] as const;
const FOLLOW_UP_BEHAVIORS: readonly FollowUpBehavior[] = ['queue', 'steer'];

function oneOf<T extends string>(options: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

function boolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
    ? (value as string[])
    : undefined;
}

function isChord(value: unknown): value is ShortcutChord {
  if (!value || typeof value !== 'object') return false;
  const { key, ...held } = value as Record<string, unknown>;
  return (
    typeof key === 'string' &&
    key !== '' &&
    (held['ctrl'] === true || held['meta'] === true) &&
    held['alt'] !== true &&
    CHORD_MODIFIERS.every(
      (modifier) => held[modifier] === undefined || typeof held[modifier] === 'boolean',
    )
  );
}

function isOwnEntryKey(key: string): boolean {
  return ENTRY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function isOwnEntry(key: string, value: unknown): boolean {
  if (!isOwnEntryKey(key)) return false;
  return value === null || (key.startsWith(SHORTCUT_KEYS) ? isChord(value) : value === true);
}

/** What a stored namespace says about single entries, leaving out what this build cannot read. */
export function storedEntries(stored: unknown): Record<string, unknown> {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).filter(([key, value]) => isOwnEntry(key, value)),
  );
}

export function entriesAsStored(settings: EntrySettings): Record<string, unknown> {
  return Object.fromEntries([
    ...(settings.hiddenNavIds ?? []).map((id) => [HIDDEN_NAV + id, true]),
    ...Object.entries(settings.shortcutBindings ?? {}).map(([id, chord]) => [
      SHORTCUT_KEYS + id,
      chord,
    ]),
    ...(settings.disabledShortcutIds ?? []).map((id) => [SHORTCUT_OFF + id, true]),
  ]);
}

/** The settings here with `entries` over them; one that no entry names stays as it is. */
export function withStoredEntries(
  settings: EntrySettings,
  entries: Record<string, unknown>,
): EntrySettings {
  const merged = Object.entries({ ...entriesAsStored(settings), ...entries }).filter(
    ([, value]) => value !== null,
  );
  const named = (prefix: string) =>
    merged
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value] as const);
  return {
    hiddenNavIds: named(HIDDEN_NAV).map(([id]) => id),
    shortcutBindings: Object.fromEntries(named(SHORTCUT_KEYS)) as Record<string, ShortcutChord>,
    disabledShortcutIds: named(SHORTCUT_OFF).map(([id]) => id),
  };
}

/**
 * `stored` with an entry for every sidebar item its old list settled: those on it are hidden, and
 * one hidden only here (`local`) is shown again. An entry of its own is newer than the list.
 */
export function withHiddenNavEntries(
  stored: AppearanceNamespace,
  local: readonly string[],
): AppearanceNamespace {
  const listed = stringList((stored as Record<string, unknown> | null)?.[HIDDEN_NAV_LIST]);
  if (!listed) return stored;
  return {
    ...Object.fromEntries(local.map((id) => [HIDDEN_NAV + id, null])),
    ...Object.fromEntries(listed.map((id) => [HIDDEN_NAV + id, true])),
    ...stored,
  };
}

/** The single changes in an unsent change of the old list, as [entry key, value, what it replaced]. */
export function hiddenNavListChanges(value: unknown, base: unknown) {
  const now = stringList(value) ?? [];
  const before = stringList(base) ?? [];
  const held = (list: string[], id: string) => (list.includes(id) ? true : null);
  return [...new Set([...now, ...before])]
    .filter((id) => now.includes(id) !== before.includes(id))
    .map((id) => [HIDDEN_NAV + id, held(now, id), held(before, id)] as const);
}

export function toAppearanceNamespace(settings: AppearanceSettings): Required<AppearanceNamespace> {
  return {
    theme: settings.theme,
    accentColor: ACCENT_TO_CLOUD[settings.accentColor],
    font: FONT_TO_CLOUD[settings.chatFont],
    textSize: settings.chatTextSize,
    motion: settings.motion,
    highContrast: settings.highContrast,
    codeBlockWrap: settings.codeBlockWrap,
    codeTheme: settings.codeTheme,
    sendWithEnter: settings.sendWithEnter,
    followUpSuggestions: settings.followUpSuggestionsEnabled,
    [SHOW_MODEL_NAME_KEY]: settings.showModelName,
    followUpBehavior: settings.followUpBehavior,
    dictationEnabled: settings.dictationEnabled,
    voiceSpeed: settings.voiceSpeed,
    ...entriesAsStored(settings),
  };
}

export function fromAppearanceNamespace(
  stored: unknown,
): Partial<Omit<AppearanceSettings, keyof EntrySettings>> {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const source = stored as Record<string, unknown>;
  const patch: ReturnType<typeof fromAppearanceNamespace> = {};

  const theme = oneOf(THEMES, source['theme']);
  if (theme) patch.theme = theme;

  const accent = typeof source['accentColor'] === 'string' ? source['accentColor'] : '';
  if (CLOUD_TO_ACCENT[accent]) patch.accentColor = CLOUD_TO_ACCENT[accent];

  const font = typeof source['font'] === 'string' ? source['font'] : '';
  if (CLOUD_TO_FONT[font]) patch.chatFont = CLOUD_TO_FONT[font];

  const textSize = oneOf(TEXT_SIZES, source['textSize']);
  if (textSize) patch.chatTextSize = textSize;

  const motion = oneOf(MOTIONS, source['motion']);
  if (motion) patch.motion = motion;

  const highContrast = boolean(source['highContrast']);
  if (highContrast !== undefined) patch.highContrast = highContrast;

  const codeBlockWrap = boolean(source['codeBlockWrap']);
  if (codeBlockWrap !== undefined) patch.codeBlockWrap = codeBlockWrap;

  if (isCodeThemeId(source['codeTheme'])) patch.codeTheme = source['codeTheme'];

  const sendWithEnter = boolean(source['sendWithEnter']);
  if (sendWithEnter !== undefined) patch.sendWithEnter = sendWithEnter;

  const followUpSuggestions = boolean(source['followUpSuggestions']);
  if (followUpSuggestions !== undefined) patch.followUpSuggestionsEnabled = followUpSuggestions;

  const showModelName = boolean(source[SHOW_MODEL_NAME_KEY]);
  if (showModelName !== undefined) patch.showModelName = showModelName;

  const followUpBehavior = oneOf(FOLLOW_UP_BEHAVIORS, source['followUpBehavior']);
  if (followUpBehavior) patch.followUpBehavior = followUpBehavior;

  const dictationEnabled = boolean(source['dictationEnabled']);
  if (dictationEnabled !== undefined) patch.dictationEnabled = dictationEnabled;

  const voiceSpeed = oneOf(VOICE_SPEEDS, source['voiceSpeed']);
  if (voiceSpeed) patch.voiceSpeed = voiceSpeed;

  return patch;
}

export function appearanceDelta(
  acknowledged: AppearanceNamespace | null,
  next: Required<AppearanceNamespace>,
): AppearanceNamespace | null {
  if (!acknowledged) return next;
  const delta: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    const previous = (acknowledged as Record<string, unknown>)[key];
    if (!sameSetting(previous, value)) delta[key] = value;
  }
  for (const [key, value] of Object.entries(storedEntries(acknowledged))) {
    if (value !== null && !(key in next)) delta[key] = null;
  }
  return Object.keys(delta).length > 0 ? (delta as AppearanceNamespace) : null;
}

export function acknowledgedAppearance(
  stored: AppearanceNamespace | null,
  local: Required<AppearanceNamespace>,
): AppearanceNamespace | null {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return stored;
  const acknowledged: Record<string, unknown> = { ...stored };
  const localValues = local as Record<string, unknown>;
  for (const [key, value] of Object.entries(stored)) {
    if (!(key in localValues) || isOwnEntry(key, value)) continue;
    if (Object.keys(fromAppearanceNamespace({ [key]: value })).length > 0) continue;
    acknowledged[key] = localValues[key];
  }
  return acknowledged as AppearanceNamespace;
}

export function acknowledgedOverShown(
  stored: AppearanceNamespace | null,
  shown: Required<AppearanceNamespace>,
): AppearanceNamespace {
  return { ...shown, ...acknowledgedAppearance(stored, shown) };
}

export function readStoredLocale(stored: unknown, supported: readonly string[]): string | null {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  const locale = (stored as Record<string, unknown>)['locale'];
  return typeof locale === 'string' && supported.includes(locale) ? locale : null;
}

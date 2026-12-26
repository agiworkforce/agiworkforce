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
  hiddenNavIds?: string[];
  shortcutBindings?: Record<string, ShortcutChord>;
  disabledShortcutIds?: string[];
}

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
// Browsers recorded shortcuts before accounts kept them. A browser without any must not send its
// empty list first, or it replaces the keys another browser still has to send.
const UNSAID_WHEN_EMPTY: ReadonlySet<string> = new Set(['shortcutBindings', 'disabledShortcutIds']);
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

function isChordRecord(value: unknown): value is Record<string, ShortcutChord> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every(isChord)
  );
}

function isEmptyCollection(value: unknown): boolean {
  return !!value && typeof value === 'object' && Object.keys(value).length === 0;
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
    hiddenNavIds: settings.hiddenNavIds,
    shortcutBindings: settings.shortcutBindings,
    disabledShortcutIds: settings.disabledShortcutIds,
  };
}

export function fromAppearanceNamespace(stored: unknown): Partial<AppearanceSettings> {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const source = stored as Record<string, unknown>;
  const patch: Partial<AppearanceSettings> = {};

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

  const hiddenNavIds = stringList(source['hiddenNavIds']);
  if (hiddenNavIds) patch.hiddenNavIds = hiddenNavIds;

  if (isChordRecord(source['shortcutBindings'])) {
    patch.shortcutBindings = source['shortcutBindings'];
  }

  const disabledShortcutIds = stringList(source['disabledShortcutIds']);
  if (disabledShortcutIds) patch.disabledShortcutIds = disabledShortcutIds;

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
    if (previous === undefined && UNSAID_WHEN_EMPTY.has(key) && isEmptyCollection(value)) continue;
    if (!sameSetting(previous, value)) delta[key] = value;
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
    if (!(key in localValues)) continue;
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

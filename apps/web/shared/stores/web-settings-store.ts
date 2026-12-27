'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { FollowUpQueueMode, ShortcutChord } from '@agiworkforce/unified-chat';
import { DEFAULT_CODE_THEME, type CodeThemeId } from '@agiworkforce/unified-chat/shiki-highlighter';
import { SHOW_MODEL_NAME_DEFAULT } from '@agiworkforce/types';

export type ChatTextSize = 'small' | 'default' | 'large';

export type AccentColor = 'default' | 'green' | 'blue' | 'violet' | 'rose';

export const ACCENT_COLORS: ReadonlyArray<{ value: AccentColor; label: string }> = [
  { value: 'default', label: 'Blue' },
  { value: 'green', label: 'Green' },
  { value: 'violet', label: 'Violet' },
  { value: 'rose', label: 'Rose' },
];

export interface CustomCommand {
  id: string;
  name: string;
  description: string;
  template: string;
}

export function isCustomCommandNameTaken(
  commands: readonly CustomCommand[],
  name: string,
  exceptId?: string,
): boolean {
  return commands.some((command) => command.id !== exceptId && command.name === name);
}

export type MotionPreference = 'system' | 'reduced';

/** 'default' leaves the app's own prose font in place. */
export type ChatFont = 'default' | 'sans' | 'serif' | 'dyslexic';

export type VoiceSpeed = 'slow' | 'normal' | 'fast';

export type FollowUpBehavior = 'queue' | 'steer';

/** SpeechSynthesisUtterance.rate for each voice speed. */
export const VOICE_SPEED_RATES: Readonly<Record<VoiceSpeed, number>> = {
  slow: 0.8,
  normal: 1.05,
  fast: 1.35,
};

interface SettingsState {
  chatTextSize: ChatTextSize;
  motion: MotionPreference;
  chatFont: ChatFont;
  voiceSpeed: VoiceSpeed;
  /** Shortcut ids the user switched off. Read by use-keyboard-shortcuts. */
  disabledShortcutIds: string[];
  /** Key combinations the user recorded in place of a shortcut's default, by shortcut id. */
  shortcutBindings: Record<string, ShortcutChord>;
  /** Sidebar destinations the user hid. Chat is never hideable. */
  hiddenNavIds: string[];
  /** Destinations under the sidebar's More row that the person pinned to the main list. */
  pinnedNavIds: string[];
  /** The sidebar's More row is open. */
  navMoreOpen: boolean;
  /** Pinned, Projects and Recents in the order the person dragged them to. */
  sidebarSectionOrder: string[];
  /** Code rail items the user pinned (true) or moved under More (false), by item id. */
  codeRailPins: Record<string, boolean>;
  /** The Code first-run setup was finished, skipped, or found unnecessary. */
  codeFirstRunCompleted: boolean;
  /**
   * Start every new conversation as a temporary chat. Honoured at creation by
   * useConversations, so the very first message is never persisted.
   */
  newChatsTemporary: boolean;
  /** Composer microphone dictation. Read by the composer's dictation entry point. */
  dictationEnabled: boolean;
  /** A follow-up sent while a local coding agent works; steer joins the running turn. */
  codeFollowUpQueueMode: FollowUpQueueMode;
  codeBlockWrap: boolean;
  codeTheme: CodeThemeId;
  sendWithEnter: boolean;
  followUpSuggestionsEnabled: boolean;
  /** "Show model name under responses": the model and effort line under each reply. */
  showModelName: boolean;
  /**
   * A follow-up sent while a cloud chat reply runs. Steer stops the reply, so
   * queue is the default and Enter never interrupts a reply unasked.
   */
  followUpBehavior: FollowUpBehavior;
  accentColor: AccentColor;
  highContrast: boolean;
  customCommands: CustomCommand[];
  customCommandsOwner: string | null;
  /**
   * The account whose appearance and language these values are: null for this device's own
   * choices, and never a user id after a reset, so the next account's sync saves none of them.
   */
  appearanceOwner: string | null;
  setChatTextSize: (size: ChatTextSize) => void;
  setMotion: (motion: MotionPreference) => void;
  setChatFont: (font: ChatFont) => void;
  setVoiceSpeed: (speed: VoiceSpeed) => void;
  setShortcutEnabled: (id: string, enabled: boolean) => void;
  setShortcutBinding: (id: string, chord: ShortcutChord | null) => void;
  restoreShortcutDefaults: () => void;
  setNavItemVisible: (id: string, visible: boolean) => void;
  setNavItemPinned: (id: string, pinned: boolean) => void;
  setNavMoreOpen: (open: boolean) => void;
  setSidebarSectionOrder: (order: string[]) => void;
  setCodeRailItemPinned: (id: string, pinned: boolean) => void;
  setCodeFirstRunCompleted: (completed: boolean) => void;
  setNewChatsTemporary: (temporary: boolean) => void;
  setDictationEnabled: (enabled: boolean) => void;
  setCodeFollowUpQueueMode: (mode: FollowUpQueueMode) => void;
  setCodeBlockWrap: (wrap: boolean) => void;
  setCodeTheme: (theme: CodeThemeId) => void;
  setSendWithEnter: (enabled: boolean) => void;
  setFollowUpSuggestionsEnabled: (enabled: boolean) => void;
  setShowModelName: (show: boolean) => void;
  setFollowUpBehavior: (behavior: FollowUpBehavior) => void;
  setAccentColor: (accent: AccentColor) => void;
  setHighContrast: (on: boolean) => void;
  addCustomCommand: (cmd: Omit<CustomCommand, 'id'>) => void;
  updateCustomCommand: (id: string, cmd: Partial<Omit<CustomCommand, 'id'>>) => void;
  deleteCustomCommand: (id: string) => void;
  reset: () => void;
}

const LEFT_BY_AN_ACCOUNT = '';

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, _get, api) => ({
      chatTextSize: 'default',
      motion: 'system',
      chatFont: 'default',
      voiceSpeed: 'normal',
      disabledShortcutIds: [],
      shortcutBindings: {},
      hiddenNavIds: [],
      pinnedNavIds: [],
      navMoreOpen: false,
      sidebarSectionOrder: [],
      codeRailPins: {},
      codeFirstRunCompleted: false,
      newChatsTemporary: false,
      dictationEnabled: true,
      codeFollowUpQueueMode: 'steer',
      codeBlockWrap: false,
      codeTheme: DEFAULT_CODE_THEME,
      sendWithEnter: true,
      followUpSuggestionsEnabled: true,
      showModelName: SHOW_MODEL_NAME_DEFAULT,
      followUpBehavior: 'queue',
      accentColor: 'default',
      highContrast: false,
      customCommands: [],
      customCommandsOwner: null,
      appearanceOwner: null,
      setChatTextSize: (size) => set({ chatTextSize: size }),
      setMotion: (motion) => set({ motion }),
      setChatFont: (chatFont) => set({ chatFont }),
      setVoiceSpeed: (voiceSpeed) => set({ voiceSpeed }),
      setShortcutEnabled: (id, isEnabled) =>
        set((s) => ({
          disabledShortcutIds: isEnabled
            ? s.disabledShortcutIds.filter((entry) => entry !== id)
            : s.disabledShortcutIds.includes(id)
              ? s.disabledShortcutIds
              : [...s.disabledShortcutIds, id],
        })),
      setShortcutBinding: (id, chord) =>
        set((s) => {
          const { [id]: _replaced, ...rest } = s.shortcutBindings ?? {};
          return { shortcutBindings: chord ? { ...rest, [id]: chord } : rest };
        }),
      restoreShortcutDefaults: () => set({ disabledShortcutIds: [], shortcutBindings: {} }),
      setNewChatsTemporary: (temporary) => set({ newChatsTemporary: temporary }),
      setDictationEnabled: (enabled) => set({ dictationEnabled: enabled }),
      setCodeFollowUpQueueMode: (codeFollowUpQueueMode) => set({ codeFollowUpQueueMode }),
      setNavItemVisible: (id, visible) =>
        set((s) => ({
          hiddenNavIds: visible
            ? s.hiddenNavIds.filter((entry) => entry !== id)
            : s.hiddenNavIds.includes(id)
              ? s.hiddenNavIds
              : [...s.hiddenNavIds, id],
        })),
      setNavItemPinned: (id, pinned) =>
        set((s) => {
          const current = s.pinnedNavIds ?? [];
          return {
            pinnedNavIds: pinned
              ? current.includes(id)
                ? current
                : [...current, id]
              : current.filter((entry) => entry !== id),
          };
        }),
      setNavMoreOpen: (navMoreOpen) => set({ navMoreOpen }),
      setSidebarSectionOrder: (sidebarSectionOrder) => set({ sidebarSectionOrder }),
      setCodeRailItemPinned: (id, pinned) =>
        set((s) => ({ codeRailPins: { ...s.codeRailPins, [id]: pinned } })),
      setCodeFirstRunCompleted: (codeFirstRunCompleted) => set({ codeFirstRunCompleted }),
      setCodeBlockWrap: (wrap) => set({ codeBlockWrap: wrap }),
      setCodeTheme: (codeTheme) => set({ codeTheme }),
      setSendWithEnter: (sendWithEnter) => set({ sendWithEnter }),
      setFollowUpSuggestionsEnabled: (enabled) => set({ followUpSuggestionsEnabled: enabled }),
      setShowModelName: (showModelName) => set({ showModelName }),
      setFollowUpBehavior: (followUpBehavior) => set({ followUpBehavior }),
      setAccentColor: (accent) => set({ accentColor: accent }),
      setHighContrast: (on) => set({ highContrast: on }),
      addCustomCommand: (cmd) =>
        set((s) =>
          isCustomCommandNameTaken(s.customCommands, cmd.name)
            ? s
            : {
                customCommands: [
                  ...s.customCommands,
                  {
                    ...cmd,
                    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  },
                ],
              },
        ),
      updateCustomCommand: (id, patch) =>
        set((s) => {
          const current = s.customCommands.find((c) => c.id === id);
          if (!current) return s;
          const nextName = patch.name ?? current.name;
          if (nextName !== current.name && isCustomCommandNameTaken(s.customCommands, nextName, id))
            return s;
          return {
            customCommands: s.customCommands.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          };
        }),
      deleteCustomCommand: (id) =>
        set((s) => ({ customCommands: s.customCommands.filter((c) => c.id !== id) })),
      reset: () => set({ ...api.getInitialState(), appearanceOwner: LEFT_BY_AN_ACCOUNT }),
    }),
    {
      name: 'agiworkforce-web-settings',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Archive,
  Brain,
  CircleHelp,
  Code,
  Database,
  FileText,
  Globe,
  History,
  Image,
  LayoutList,
  ListChecks,
  Minimize2,
  MonitorPlay,
  Pencil,
  Pin,
  Share2,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Terminal,
  Undo2,
} from '@agiworkforce/icons';
import type {
  AvailableChatSlashCommand,
  ChatSlashCommandId,
} from '@features/chat/lib/chat-slash-commands';
import { useTranslation } from 'react-i18next';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import {
  loadInstalledPlugins,
  type InstalledPlugin,
} from '@features/chat/services/installed-plugins';
import {
  BUILT_IN_SLASH_COMMANDS,
  SUGGESTED_SLASH_SKILL_LIMIT,
  SUGGESTED_SLASH_SKILL_NAMES,
  SlashCommandList,
  filterSlashCommandsByCapability,
  useCapabilities,
  type CommandSuggestion,
  type SlashCommandIconName,
} from '@agiworkforce/unified-chat';
import { AnchoredComposerMenu } from './AnchoredComposerMenu';

const SLASH_ICONS: Record<SlashCommandIconName, React.ElementType> = {
  Globe,
  Brain,
  Image,
  FileText,
  Code,
  MonitorPlay,
  Terminal,
  Database,
  Undo2,
  Minimize2,
  Sparkles,
  History,
  ListChecks,
  CircleHelp,
};

const CHAT_COMMAND_ICONS: Record<ChatSlashCommandId, React.ElementType> = {
  new: SquarePen,
  rename: Pencil,
  archive: Archive,
  pin: Pin,
  share: Share2,
  model: SlidersHorizontal,
  status: LayoutList,
};

interface SkillMeta {
  name: string;
  description: string;
  source?: string;
  requiredTools?: readonly string[];
}

const REQUIREMENT_SEPARATOR = ' · ';
const BUNDLED_SKILL_SOURCE = 'bundled';
const BUNDLED_GROUP_LABEL = 'Skills';
const COMMANDS_GROUP_LABEL = 'Commands';
const OWN_SKILLS_GROUP_LABEL = 'Your skills';
const PLUGIN_SOURCE_SUFFIX = 'plugin';
const ALL_SKILLS_ROW_ID = 'all-skills';
const NO_TOOLS: readonly string[] = [];

function skillRequirementNote(tools: readonly string[] | undefined): string {
  return tools?.length ? `Needs ${tools.join(', ')}` : '';
}

interface SuggestionGroup {
  label?: string;
  suggestions: CommandSuggestion[];
}

function byCommand(left: CommandSuggestion, right: CommandSuggestion): number {
  return left.command.localeCompare(right.command);
}

function matchRank(suggestion: CommandSuggestion, query: string): number | null {
  const name = (suggestion.id?.replace(/^skill:/, '') ?? suggestion.command.slice(1)).toLowerCase();
  const label = suggestion.command.slice(1).toLowerCase();
  if (name.startsWith(query) || label.startsWith(query)) return 0;
  if (name.includes(query) || label.includes(query)) return 1;
  return null;
}

function filterGroup(group: SuggestionGroup, query: string): CommandSuggestion[] {
  if (query === '') return group.suggestions;
  return group.suggestions
    .map((suggestion) => ({ suggestion, rank: matchRank(suggestion, query) }))
    .filter(
      (entry): entry is { suggestion: CommandSuggestion; rank: number } => entry.rank !== null,
    )
    .sort((left, right) => left.rank - right.rank)
    .map((entry) => entry.suggestion);
}

export interface SlashCommandMenuHandle {
  handleKey: (key: string) => boolean;
}

interface SlashCommandMenuProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  query: string;
  onSelect: (command: string) => void;
  onClose: () => void;
  skills: readonly SkillMeta[];
  onSkillSelect?: (skillName: string) => void;
  imageCommandAvailable: boolean;
  codeCommandAvailable: boolean;
  /** Conversation commands whose actions the host supplied; none by default. */
  chatCommands?: readonly AvailableChatSlashCommand[];
  /** Tools the account's turns cannot run; a skill that needs one is left out of Suggested. */
  unavailableSkillTools?: readonly string[];
}

const NO_CHAT_COMMANDS: readonly AvailableChatSlashCommand[] = [];

export const SlashCommandMenu = forwardRef<SlashCommandMenuHandle, SlashCommandMenuProps>(
  function SlashCommandMenu(
    {
      anchorRef,
      query,
      onSelect,
      onClose,
      onSkillSelect,
      skills,
      imageCommandAvailable,
      codeCommandAvailable,
      chatCommands = NO_CHAT_COMMANDS,
      unavailableSkillTools = NO_TOOLS,
    },
    ref,
  ) {
    const { t } = useTranslation('chat');
    const [allSkillsOpen, setAllSkillsOpen] = useState(false);
    const focusFirstSkillRef = useRef(false);
    const customCommands = useSettingsStore((state) => state.customCommands);
    const capabilities = useCapabilities();
    const [activeIndex, setActiveIndex] = useState(0);
    const previousQueryRef = useRef(query);
    const [installedPlugins, setInstalledPlugins] = useState<readonly InstalledPlugin[]>([]);

    useEffect(() => {
      let cancelled = false;
      loadInstalledPlugins().then(
        (entries) => {
          if (!cancelled) setInstalledPlugins(entries);
        },
        (error: unknown) => {
          console.warn('[slash-commands] Installed plugin commands are unavailable:', error);
        },
      );
      return () => {
        cancelled = true;
      };
    }, []);

    const suggestions = useMemo<CommandSuggestion[]>(() => {
      const builtIns = filterSlashCommandsByCapability(
        BUILT_IN_SLASH_COMMANDS,
        (capability) => capabilities[capability],
      )
        .filter((command) => command.id !== 'image' || imageCommandAvailable)
        .filter((command) => command.id !== 'code' || codeCommandAvailable)
        .map((command): CommandSuggestion => {
          const Icon = SLASH_ICONS[command.iconName];
          return {
            id: command.id,
            command: command.label,
            description: command.description,
            example: command.example,
            icon: <Icon className="h-4 w-4 text-muted-foreground" />,
          };
        });

      const chat = chatCommands.map((command): CommandSuggestion => {
        const Icon = CHAT_COMMAND_ICONS[command.id];
        return {
          id: command.id,
          command: command.label,
          description: command.description,
          example: command.example,
          icon: <Icon className="h-4 w-4 text-muted-foreground" />,
        };
      });

      const custom = customCommands.map((command): CommandSuggestion => ({
        id: command.id,
        command: `/${command.name}`,
        description: command.description || command.template.slice(0, 60),
        icon: <Terminal className="h-4 w-4 text-muted-foreground" />,
      }));

      const toSuggestion = (skill: SkillMeta, pluginName?: string): CommandSuggestion => {
        const notes = [
          skillRequirementNote(skill.requiredTools),
          pluginName ? `${pluginName} ${PLUGIN_SOURCE_SUFFIX}` : '',
        ].filter(Boolean);
        return {
          id: `skill:${skill.name}`,
          command: `/${skill.name}`,
          description: [skill.description, ...notes].filter(Boolean).join(REQUIREMENT_SEPARATOR),
          icon: <Sparkles className="h-4 w-4 text-accent-text" />,
          isSkill: true,
        };
      };

      const byName = new Map(skills.map((skill) => [skill.name, skill]));
      const claimed = new Set<string>();
      const own: CommandSuggestion[] = [];
      for (const skill of skills) {
        if (skill.source === BUNDLED_SKILL_SOURCE) continue;
        claimed.add(skill.name);
        own.push(toSuggestion(skill));
      }

      const pluginGroups: SuggestionGroup[] = [];
      for (const plugin of installedPlugins) {
        const suggestions: CommandSuggestion[] = [];
        for (const name of plugin.skills) {
          if (claimed.has(name)) continue;
          const skill = byName.get(name);
          if (!skill) continue;
          claimed.add(name);
          suggestions.push(toSuggestion(skill, plugin.name));
        }
        if (suggestions.length > 0) {
          pluginGroups.push({ label: plugin.name, suggestions: suggestions.sort(byCommand) });
        }
      }

      const bundled = skills
        .filter((skill) => !claimed.has(skill.name))
        .map((skill) => toSuggestion(skill))
        .sort(byCommand);

      const bundledByName = new Map(bundled.map((suggestion) => [suggestion.id, suggestion]));
      const suggested = SUGGESTED_SLASH_SKILL_NAMES.flatMap((name) => {
        const skill = byName.get(name);
        const suggestion = bundledByName.get(`skill:${name}`);
        if (!skill || !suggestion) return [];
        const blocked = skill.requiredTools?.some((tool) => unavailableSkillTools.includes(tool));
        return blocked ? [] : [suggestion];
      }).slice(0, SUGGESTED_SLASH_SKILL_LIMIT);

      const suggestedLabel = t('composer.suggestedSkills', { defaultValue: 'Suggested skills' });
      const showSuggested = query === '' && !allSkillsOpen && suggested.length > 0;
      const skillGroup: SuggestionGroup = showSuggested
        ? {
            label: suggestedLabel,
            suggestions: [
              ...suggested,
              {
                id: ALL_SKILLS_ROW_ID,
                command: t('composer.allSkills', { defaultValue: 'All skills' }),
                description: '',
                expandsList: true,
              },
            ],
          }
        : { label: BUNDLED_GROUP_LABEL, suggestions: bundled };

      const groups: SuggestionGroup[] = [
        { label: COMMANDS_GROUP_LABEL, suggestions: [...builtIns, ...chat, ...custom] },
        { label: OWN_SKILLS_GROUP_LABEL, suggestions: own.sort(byCommand) },
        ...pluginGroups,
        skillGroup,
      ];

      const normalizedQuery = query.toLowerCase();
      return groups.flatMap((group) => {
        const matches = filterGroup(group, normalizedQuery);
        if (matches.length === 0) return [];
        return group.label
          ? matches.map((suggestion) => ({ ...suggestion, groupLabel: group.label }))
          : matches;
      });
    }, [
      allSkillsOpen,
      chatCommands,
      codeCommandAvailable,
      customCommands,
      imageCommandAvailable,
      installedPlugins,
      capabilities,
      query,
      skills,
      t,
      unavailableSkillTools,
    ]);

    useEffect(() => {
      if (!focusFirstSkillRef.current || !allSkillsOpen) return;
      focusFirstSkillRef.current = false;
      const first = suggestions.findIndex((entry) => entry.groupLabel === BUNDLED_GROUP_LABEL);
      if (first >= 0) setActiveIndex(first);
    }, [allSkillsOpen, suggestions]);

    useEffect(() => {
      if (previousQueryRef.current === query) return;
      previousQueryRef.current = query;
      setActiveIndex(0);
    }, [query]);

    useEffect(() => {
      if (activeIndex < suggestions.length) return;
      setActiveIndex(Math.max(0, suggestions.length - 1));
    }, [activeIndex, suggestions.length]);

    const handleSelect = useCallback(
      (suggestion: CommandSuggestion) => {
        const id = suggestion.id ?? suggestion.command.slice(1);
        if (id === ALL_SKILLS_ROW_ID) {
          focusFirstSkillRef.current = true;
          setAllSkillsOpen(true);
          return;
        }
        if (id.startsWith('skill:')) {
          onSkillSelect?.(id.slice('skill:'.length));
        } else {
          onSelect(id);
        }
        onClose();
      },
      [onClose, onSelect, onSkillSelect],
    );

    useImperativeHandle(
      ref,
      () => ({
        handleKey(key: string): boolean {
          if (suggestions.length === 0) return false;
          if (key === 'ArrowUp') {
            setActiveIndex((index) => (index - 1 + suggestions.length) % suggestions.length);
            return true;
          }
          if (key === 'ArrowDown') {
            setActiveIndex((index) => (index + 1) % suggestions.length);
            return true;
          }
          if (key === 'Enter' || key === 'Tab') {
            const suggestion = suggestions[activeIndex];
            if (suggestion) handleSelect(suggestion);
            return true;
          }
          if (key === 'Escape') {
            onClose();
            return true;
          }
          return false;
        },
      }),
      [activeIndex, handleSelect, onClose, suggestions],
    );

    return (
      <AnchoredComposerMenu
        anchorRef={anchorRef}
        open={suggestions.length > 0}
        label="Slash commands"
        autoFocusFirstItem={false}
        onRequestClose={onClose}
        matchAnchorWidth
      >
        <SlashCommandList
          suggestions={suggestions}
          selectedIndex={activeIndex}
          onSelect={handleSelect}
          onHover={setActiveIndex}
        />
      </AnchoredComposerMenu>
    );
  },
);

'use client';

/**
 * The composer's "+" panel: Skills, Connectors and Plugins are rows that expand
 * or open the settings pane.
 */

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Brain,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  ImagePlus,
  LibraryBig,
  ListChecks,
  Lock,
  Monitor,
  MonitorPlay,
  MoreHorizontal,
  Palette,
  Paperclip,
  Scale,
  ShieldCheck,
  Telescope,
  Terminal,
  Video,
  X,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  useUiTranslation,
} from '@agiworkforce/ui';
import { Portal as TooltipPortal } from '@radix-ui/react-tooltip';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { cn } from '@shared/lib/utils';
import { useActiveStyleName } from './StyleMenu';
import {
  CONNECTORS_COMING_SOON_LABEL,
  CONNECTORS_COMING_SOON_MESSAGE,
  connectorReleased,
  connectorsReleased,
  hasReleasedConnectors,
  interactionMode,
  type SendPreviewPresentation,
} from '@agiworkforce/types';
import { planCapabilityEntitlementHint } from '@/features/billing/lib/plan-capability-release';
import { buildSettingsBrowseHash, buildSettingsCustomConnectorHash } from '@/features/directory';
import { SKILL_CREATOR_SKILL_NAME } from '@/features/directory/constants';
import {
  RECORD_SKILL_TITLE,
  SkillRecorder,
  useSkillRecorderEntry,
  type SkillRecorderEntry,
} from '@/features/skill-recorder';
import { findShortcut, formatShortcutKeys } from '@agiworkforce/unified-chat';
import { safePlatform } from '@shared/utils/browser-utils';
import type { LibraryItem } from '@agiworkforce/cloud-contracts';
import {
  CHAT_OUTPUT_FORMATS,
  CHAT_OUTPUT_FORMAT_LABEL,
  type ChatOutputFormat,
} from '@/lib/chat-output-format';
import { toUserMessage } from '@/lib/user-error-message';
import {
  FREE_MEDIA_LIMITED_LABEL,
  freeMediaAccess,
  type FreeMediaAccess,
} from '@/features/models/lib/free-media';
import { ConnectorToggleRow } from './ConnectorToggleRow';
import { LimitedBadge } from './LimitedBadge';
import {
  COMPOSER_FILES_ATTACH_FAILED_COPY,
  COMPOSER_FILES_ATTACH_LABEL_PREFIX,
  COMPOSER_FILES_BROWSE_LABEL,
  COMPOSER_FILES_EMPTY_COPY,
  COMPOSER_FILES_LOADING_LABEL,
  LIBRARY_PATH,
  libraryFileGlyph,
  libraryItemToFile,
  useLibraryFiles,
} from './library-files';
import type { SkillItem } from '@features/chat/hooks/use-skills-list';
import {
  loadInstalledPlugins,
  type InstalledPlugin,
} from '@features/chat/services/installed-plugins';
import { AnchoredComposerMenu } from './AnchoredComposerMenu';
import { BOX_ROW_ITEM_CLASS } from './message-box';
import { PermissionMenuContent } from './PermissionMenu';
import {
  TEMPORARY_CHAT_END_LABEL,
  TEMPORARY_CHAT_LABEL,
  TEMPORARY_CHAT_PRIVACY_EXPLANATION,
  TEMPORARY_CHAT_RETENTION_NOTE,
} from '@/lib/temporary-chat-policy';
import { RESOURCE_RECOVERY_WINDOW_DAYS } from '@/lib/resources/deletion-policies';
import { toast } from 'sonner';
import {
  fetchPreferenceNamespace,
  readAutonomousToolApprovalsAllowed,
  savePreferenceNamespace,
} from '@/app/settings/_lib/preferences-client';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  TOOL_APPROVAL_POLICY_OPTIONS,
  TOOL_APPROVAL_PREFERENCE_NAMESPACE,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES,
  isToolApprovalPolicy,
  toolApprovalPolicyOption,
  type ToolApprovalPolicy,
  type ToolApprovalPolicyOption,
  type ToolApprovalPreferences,
} from '@shared/types/toolApprovalPolicy';

const MENU_LABEL = 'More composer options';
const ROW_LABEL_ATTACH = 'Add photos & files';
const ATTACH_SHORTCUT = findShortcut('composer-add-files');
const ROW_LABEL_RECORD_SKILL = RECORD_SKILL_TITLE;
const BADGE_RECORDING = 'Recording';
const RECORDING_ATTACHED_TOAST = 'Screenshots attached. Say what the skill should do, then send.';
const RECORDING_PARTLY_ATTACHED_TOAST =
  'Some screenshots were not attached. They are still in your recording.';
const RECORDING_NOT_ATTACHED_TOAST =
  'No screenshots were attached. They are still in your recording.';
const ATTACH_RETENTION_NOTE = `Saved to your Library. Deleted files can be restored for ${RESOURCE_RECOVERY_WINDOW_DAYS} days.`;
const TEMPORARY_ATTACH_RETENTION_NOTE = 'Not saved to your Library. Deleted with this chat.';
const ROW_LABEL_LIBRARY = 'Add from library';
const ROW_LABEL_IMAGE = 'Create image';
const ROW_LABEL_VIDEO = 'Create video';
export const ROW_LABEL_FOLDER = 'Add working folder';
export const ROW_LABEL_LOCAL_FOLDER = 'Attach from local folder';
const LOCAL_FOLDER_ATTACH_EVENT = 'agi:composer-attach-local-folder';

export function requestLocalFolderAttach(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(LOCAL_FOLDER_ATTACH_EVENT));
}

export function onLocalFolderAttachRequest(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(LOCAL_FOLDER_ATTACH_EVENT, handler);
  return () => window.removeEventListener(LOCAL_FOLDER_ATTACH_EVENT, handler);
}
const ROW_LABEL_CLIPBOARD = 'Attach clipboard';
const ROW_LABEL_CLIPBOARD_BUSY = 'Reading clipboard…';
const ROW_LABEL_LOCAL_COMMAND = 'Run a local command';
const ROW_LABEL_BROWSER = 'Use the browser';
const ROW_LABEL_DEVICE_STEPS = 'Use this computer';
const DEVICE_STEPS_TITLE = 'Lets AGI use your approved folders, apps and browser.';
const ROW_LABEL_SKILLS = 'Skills';
const ROW_LABEL_CONNECTORS = 'Connectors';

const ROW_LABEL_PLUGINS = 'Plugins';
const ROW_LABEL_RESEARCH = interactionMode('research').label;
const ROW_LABEL_COUNCIL = interactionMode('council').label;
const ROW_LABEL_STUDY = 'Study';
const STUDY_PATH = '/chat/study';
const ROW_LABEL_OUTPUT = 'Output';
const ROW_LABEL_MEMORY = 'Memory';
const ROW_LABEL_MORE = 'More';
const ROW_LABEL_TEMPORARY_SAVING = `${TEMPORARY_CHAT_LABEL}, saving…`;
const ROW_LABEL_OPEN_CONNECTORS = 'Manage connectors';
const ROW_LABEL_FIRST_CONNECTOR = 'Connect an app';
const ROW_LABEL_ADD_CUSTOM_CONNECTOR = 'Add custom connector';
const ROW_LABEL_MANAGE_SKILLS = 'Manage skills';
const ROW_LABEL_SEE_SKILLS = 'See skills';
const ROW_LABEL_MANAGE_PLUGINS = 'Manage plugins';
const ROW_LABEL_OPEN_PLUGIN = 'Open plugin';
const SKILLS_EMPTY_COPY = 'A skill teaches AGI how you want a task done.';
const CATALOG_SKILL_SOURCE = 'bundled';
const PLUGINS_EMPTY_COPY = 'No plugins installed yet.';
const PLUGINS_LOADING_LABEL = 'Loading plugins';
const PLUGINS_FAILED_COPY = 'Your plugins could not be loaded.';
const PLUGINS_RETRY_LABEL = 'Try again';
const SETTINGS_SECTION_CONNECTORS = 'connectors';
const SETTINGS_SECTION_SKILLS = 'skills';
const SETTINGS_SECTION_PLUGINS = 'plugins';
const CONNECTORS_EMPTY_COPY = 'Connect an app you use, and AGI can work with it.';
const SUBMENU_ROW_CLASS =
  'flex w-full items-center gap-3 rounded-lg py-2 ps-8 pe-3 text-start text-sm transition-colors hover:bg-muted';
const NESTED_ROW_CLASS =
  'flex w-full items-center gap-3 rounded-lg py-2 ps-12 pe-3 text-start text-sm transition-colors hover:bg-muted';
const SUBMENU_EMPTY_CLASS = 'px-3 py-2 ps-8 text-caption text-muted-foreground';
const SUBMENU_MANAGE_CLASS =
  'flex w-full items-center gap-3 rounded-lg py-2 ps-8 pe-3 text-start text-sm text-muted-foreground transition-colors hover:bg-muted';
const BADGE_CHECKING = 'Checking';
const BADGE_RETRY = 'Retry';
const BADGE_UNAVAILABLE = 'Unavailable';
const BADGE_UPGRADE = 'Upgrade';
const BADGE_NOT_USED_HERE = 'Not used here';
const BADGE_NOT_SUPPORTED = 'Not supported';
const PLAN_UNVERIFIED_TITLE = 'Your plan could not be verified. Click to retry.';
const PLAN_CHECKING_TITLE = 'Checking your plan.';
const IMAGE_ENTITLEMENT_HINT = planCapabilityEntitlementHint('image_generation');
const VIDEO_ENTITLEMENT_HINT = planCapabilityEntitlementHint('video_generation');
const FOLDER_UNSUPPORTED_TITLE = 'Folder access is not supported in this browser';
const CLEAR_FOLDER_LABEL = 'Clear working folder';

const ROW_CLASS = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors';
const ROW_HOVER_CLASS = 'hover:bg-muted';
const ROW_DISABLED_CLASS = 'cursor-not-allowed opacity-50';
const GLYPH_CLASS = 'h-4 w-4 shrink-0';
const BADGE_BASE_CLASS = 'shrink-0 rounded-compact px-2 py-0.5 text-caption font-semibold';
const BADGE_MUTED_CLASS = 'bg-muted text-muted-foreground';
const BADGE_UPGRADE_CLASS = 'bg-muted text-primary';
const DIVIDER_CLASS = 'my-1 border-t border-border';
const TEMPORARY_EXPLANATION_CLASS = 'px-3 pb-1 ps-10 text-caption text-muted-foreground';
const MEDIA_OFFER_NOTE_CLASS = 'px-3 pb-1 ps-10 text-xs text-muted-foreground';
const CHAT_PANEL_CLASS = 'w-80 p-1.5';

type SettingsBrowseSection = Parameters<typeof buildSettingsBrowseHash>[0];

function openDirectorySettings(props: ComposerPlusMenuProps, section: SettingsBrowseSection): void {
  props.closeMenu();
  if (typeof window !== 'undefined') {
    window.location.hash = buildSettingsBrowseHash(section);
  }
  props.onOpenSettings(section);
}

function openCustomConnectorForm(props: ComposerPlusMenuProps): void {
  props.closeMenu();
  if (typeof window !== 'undefined') {
    window.location.hash = buildSettingsCustomConnectorHash();
  }
  props.onOpenSettings(SETTINGS_SECTION_CONNECTORS);
}

export type MediaAvailabilityStatus = 'loading' | 'ready' | 'error';

export interface ComposerPlusMenuConnector {
  id: string;
  toolId?: string;
  label: string;
  name: string;
  iconBg: string;
  iconText: string;
  description?: string;
}

export function connectorToggleId(connector: ComposerPlusMenuConnector): string {
  return connector.toolId ?? connector.id;
}

interface MediaGate {
  billingPolicyReady: boolean;
  billingPolicyError: boolean;
  availabilityStatus: MediaAvailabilityStatus;
  modelsAvailable: boolean;
  access: FreeMediaAccess;
  offerChecking: boolean;
  noun: string;
  entitlementHint: string;
}

interface MediaBadge {
  label: string;
  upgrade: boolean;
  limited?: boolean;
}

function mediaAccess(access: FreeMediaAccess | undefined, planIncludes: boolean): FreeMediaAccess {
  return access ?? freeMediaAccess({ planIncludes, offer: null });
}

function titleCase(value: string): string {
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

function mediaGateTitle(gate: MediaGate): string | undefined {
  if (!gate.billingPolicyReady) {
    return gate.billingPolicyError ? PLAN_UNVERIFIED_TITLE : PLAN_CHECKING_TITLE;
  }
  if (gate.access.label === 'unknown')
    return `Free ${gate.noun} availability could not be checked. Click to retry.`;
  if (gate.availabilityStatus === 'loading') return `Checking configured ${gate.noun} providers.`;
  if (gate.availabilityStatus === 'error') {
    return `${titleCase(gate.noun)} provider availability could not be checked. Click to retry.`;
  }
  if (!gate.modelsAvailable) return `This deployment is not ready for ${gate.noun} generation.`;
  if (gate.access.label !== 'upgrade') return undefined;
  return gate.offerChecking
    ? `Checking ${gate.noun} generation for your plan.`
    : gate.entitlementHint;
}

function mediaGateBadge(gate: MediaGate): MediaBadge | null {
  if (!gate.billingPolicyReady) {
    return { label: gate.billingPolicyError ? BADGE_RETRY : BADGE_CHECKING, upgrade: false };
  }
  if (gate.access.label === 'unknown') {
    return { label: gate.offerChecking ? BADGE_CHECKING : BADGE_RETRY, upgrade: false };
  }
  if (gate.availabilityStatus !== 'ready' || !gate.modelsAvailable) {
    return {
      label: gate.availabilityStatus === 'loading' ? BADGE_CHECKING : BADGE_UNAVAILABLE,
      upgrade: false,
    };
  }
  if (gate.access.label === 'limited') {
    return { label: FREE_MEDIA_LIMITED_LABEL, upgrade: false, limited: true };
  }
  if (gate.access.label === 'upgrade') {
    return gate.offerChecking
      ? { label: BADGE_CHECKING, upgrade: false }
      : { label: BADGE_UPGRADE, upgrade: true };
  }
  return null;
}

function RowBadge({ badge }: { badge: MediaBadge }) {
  if (badge.limited) return <LimitedBadge />;
  return (
    <span className={cn(BADGE_BASE_CLASS, badge.upgrade ? BADGE_UPGRADE_CLASS : BADGE_MUTED_CLASS)}>
      {badge.label}
    </span>
  );
}

/**
 * Plugins' own mark: a block grid plus a connection point, distinct from the
 * generic `Globe` glyph `Web search` uses. Shared by the + menu's Plugins row
 * and the Work bar's Plugins entry so neither falls back to a mismatched
 * icon when the account has no connected connectors to show instead.
 */
export function PluginsGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <path d="M11.5 9v6M9 11.5h6" />
    </svg>
  );
}

export function ConnectorsGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <circle cx="3.5" cy="8" r="2" />
      <circle cx="12.5" cy="8" r="2" />
      <path d="M5.5 8h5" />
    </svg>
  );
}

/** Toggle row used in the + menu for connected send options. */
function MenuToggleRow({
  icon: Icon,
  label,
  checked,
  onToggle,
  disabled,
  title,
  reason,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  /** Shown in a tooltip when the row is disabled (e.g. no search path). */
  title?: string;
  /** Why the row is disabled, printed under it so touch and keyboard users read it too. */
  reason?: string;
  /** What choosing the row does, in a line under its name while it can be chosen. */
  detail?: string;
}) {
  const row = (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={title}
      aria-pressed={checked}
      className={cn(ROW_CLASS, disabled ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS)}
    >
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="min-w-0 flex-1 text-start">
        {label}
        {detail && !disabled ? (
          <span className="block text-caption text-muted-foreground">{detail}</span>
        ) : null}
      </span>
      {checked && <Check className="h-4 w-4 text-foreground" />}
    </button>
  );

  if (disabled && reason) {
    return (
      <>
        {row}
        <p
          data-testid="menu-row-reason"
          className="-mt-1 mb-1 ps-10 pe-3 text-xs text-muted-foreground"
        >
          {reason}
        </p>
      </>
    );
  }

  if (!disabled || !title) return row;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="block">
            {row}
          </span>
        </TooltipTrigger>
        <TooltipPortal>
          <TooltipContent side="right">{title}</TooltipContent>
        </TooltipPortal>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * The toggle, what it costs the user, and the way out, together.
 *
 * The retention note is three sentences and only ever reached a pointer, as a
 * tooltip the row renders when it is disabled. The clause a user needs before
 * they type is on screen instead, and ending the chat is a named action:
 * a temporary chat keeps no messages, so walking away from it and closing it
 * are the same move, and only one of them says so first.
 */
function TemporaryChatRows({
  temporaryChatSaving,
  isIncognito,
  canToggleIncognito,
  onToggleIncognito,
  canEndTemporaryChat,
  onEndTemporaryChat,
}: Pick<
  ComposerPlusMenuProps,
  | 'temporaryChatSaving'
  | 'isIncognito'
  | 'canToggleIncognito'
  | 'onToggleIncognito'
  | 'canEndTemporaryChat'
  | 'onEndTemporaryChat'
>) {
  return (
    <>
      <MenuToggleRow
        icon={EyeOff}
        label={temporaryChatSaving ? ROW_LABEL_TEMPORARY_SAVING : TEMPORARY_CHAT_LABEL}
        checked={isIncognito}
        onToggle={onToggleIncognito}
        disabled={!canToggleIncognito}
        title={TEMPORARY_CHAT_RETENTION_NOTE}
      />
      <p className={TEMPORARY_EXPLANATION_CLASS}>{TEMPORARY_CHAT_PRIVACY_EXPLANATION}</p>
      {canEndTemporaryChat && (
        <button
          type="button"
          onClick={onEndTemporaryChat}
          className={cn(ROW_CLASS, ROW_HOVER_CLASS, 'text-muted-foreground')}
        >
          <X className={GLYPH_CLASS} />
          <span className="flex-1 text-start">{TEMPORARY_CHAT_END_LABEL}</span>
        </button>
      )}
    </>
  );
}

/**
 * One connector row inside the Connectors submenu. `role="menuitemcheckbox"`
 * is the correct ARIA role for a toggleable item in a menu (as opposed to
 * `MenuToggleRow`'s plain `aria-pressed` button, used for composer-wide
 * capability toggles rather than a list of named items).
 *
 * Deliberately a plain focusable button, not a `useMenuKeyboard` panel: this
 * submenu renders inside `AnchoredComposerMenu`, which already runs its own
 * document-capture-phase Arrow/Home/End/Escape handling over every focusable
 * element in the popover. A second capture-phase listener here would not
 * replace that one -- both run on every keypress -- and would fight it for
 * which "next item" wins.
 */
/** A connected connector as the Work palette shows it: mark, name, capability line. */
export interface ComposerPlusMenuProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  open: boolean;
  onRequestClose: () => void;
  closeMenu: () => void;
  onAddFiles: () => void;
  /** Resolves true when the draft took the file. */
  onAttachLibraryFile: (file: File) => Promise<boolean>;
  mediaModeActive: boolean;
  mediaModeNoun: string;
  /**
   * Whether attaching a file does nothing in the current mode. Image mode now
   * edits an attached picture, so it is no longer the same answer as
   * `mediaModeActive`, which still governs the rows that only chat can use.
   */
  attachmentsUnavailable: boolean;
  attachmentUnavailableTitle?: string;
  /** The plan's attachment limits, shown under the attach row. */
  attachLimitNote?: string;

  billingPolicyReady: boolean;
  billingPolicyError: boolean;
  mediaAvailabilityStatus: MediaAvailabilityStatus;

  hostCanGenerateImage: boolean;
  imageModelsAvailable: boolean;
  canUseImageGeneration: boolean;
  imageAccess?: FreeMediaAccess;
  imageOfferNote?: string | null;
  freeMediaOfferChecking?: boolean;
  imageMode: boolean;
  onCreateImage: () => void;

  hostCanGenerateVideo: boolean;
  videoModelsAvailable: boolean;
  canUseVideoGeneration: boolean;
  videoAccess?: FreeMediaAccess;
  videoOfferNote?: string | null;
  videoMode: boolean;
  onCreateVideo: () => void;

  showLocalFolderRow: boolean;
  onAttachFromLocalFolder: () => void;

  showDesktopActionRows: boolean;
  isReadingClipboard: boolean;
  onAttachClipboard: () => void;
  onRunLocalCommand: () => void;
  onUseBrowser: () => void;
  deviceStepsEnabled: boolean;
  onToggleDeviceSteps: () => void;

  showWorkingFolderRow: boolean;
  canPickFolder: boolean;
  folderName: string | null;
  onPickFolder: () => void;
  onClearFolder: () => void;

  selectedSkillName: string | null;
  onOpenSettings: (section: string) => void;
  /** Opens the response-style list; absent where a style does not apply, such as media modes. */
  onOpenStyle?: () => void;

  sendPreviewPresentation?: SendPreviewPresentation;
  connectorsSubmenuOpen: boolean;
  onToggleConnectorsSubmenu: () => void;
  connectorsNeedUpgrade?: boolean;
  connectorsLoading: boolean;
  connectors: ComposerPlusMenuConnector[];
  disabledConnectorIds: string[];
  onSetConnectorEnabled: (connectorId: string, enabled: boolean) => void;

  webSearchEnabled: boolean;

  researchEnabled: boolean;
  researchDisabled: boolean;
  researchTitle?: string;
  onToggleResearch: () => void;
  /** Set when the plan lacks Deep Research: the row then offers Upgrade instead of toggling. */
  onResearchUpgrade?: () => void;
  /** Set when the plan could not be verified: the row then retries the check instead of toggling. */
  onResearchRetryPlan?: () => void;

  /** Absent where the chat cannot run a council at all. */
  council?: ComposerPlusMenuCouncil;

  codeExecutionEnabled: boolean;
  codeExecutionDisabled: boolean;
  codeExecutionTitle?: string;
  onToggleCodeExecution: () => void;

  officeOutputFormat: ChatOutputFormat | null;
  officeCreationDisabled: boolean;
  officeCreationTitle?: string;
  onSelectOfficeOutput: (format: ChatOutputFormat | null) => void;

  memoryEnabled: boolean;
  memoryDisabled: boolean;
  memoryTitle?: string;
  onToggleMemory: () => void;

  showTemporaryChat: boolean;
  temporaryChatSaving: boolean;
  isIncognito: boolean;
  canToggleIncognito: boolean;
  onToggleIncognito: () => void;
  canEndTemporaryChat: boolean;
  onEndTemporaryChat: () => void;

  skills: SkillItem[];
  onSelectSkill: (skillName: string) => void;
}

/** The Council row: armed for the next message, or the one step that would open it. */
export interface ComposerPlusMenuCouncil {
  enabled: boolean;
  onToggleCouncil: () => void;
  /** Why it cannot be chosen here; absent while it can. */
  unavailableReason?: string;
  /** Set when the plan lacks Council: the row then offers Upgrade instead of arming it. */
  onUpgrade?: () => void;
  /** Set when the plan could not be verified: the row then retries the check. */
  onRetryPlan?: () => void;
}

type MenuProps = ComposerPlusMenuProps & { recordSkill: SkillRecorderEntry };

export function ComposerPlusMenu(props: ComposerPlusMenuProps) {
  const { anchorRef, contentRef, open, onRequestClose } = props;
  const recordSkill = useSkillRecorderEntry();
  const { onAttachLibraryFile, onSelectSkill, skills } = props;

  const draftSkillFromRecording = useCallback(
    async (files: File[]): Promise<File[]> => {
      const outcomes = files.map((file) => onAttachLibraryFile(file));
      const taken = (await Promise.all(outcomes)).flatMap((attached, index) => {
        const file = files[index];
        return attached && file ? [file] : [];
      });
      if (taken.length === 0) {
        toast.error(RECORDING_NOT_ATTACHED_TOAST);
        return taken;
      }
      if (skills.some((skill) => skill.name === SKILL_CREATOR_SKILL_NAME)) {
        onSelectSkill(SKILL_CREATOR_SKILL_NAME);
      }
      toast.success(
        taken.length === files.length ? RECORDING_ATTACHED_TOAST : RECORDING_PARTLY_ATTACHED_TOAST,
      );
      return taken;
    },
    [onAttachLibraryFile, onSelectSkill, skills],
  );

  return (
    <>
      <AnchoredComposerMenu
        anchorRef={anchorRef}
        open={open}
        label={MENU_LABEL}
        onRequestClose={onRequestClose}
        align="start"
        contentRef={contentRef}
        autoFocusFirstItem
        className={CHAT_PANEL_CLASS}
      >
        <ChatMenu {...props} recordSkill={recordSkill} />
      </AnchoredComposerMenu>
      {recordSkill.hosted && (
        <SkillRecorder
          id={recordSkill.recorderId}
          onDraftSkill={draftSkillFromRecording}
          draftBlockedReason={
            props.attachmentsUnavailable ? attachmentUnavailableReason(props) : null
          }
        />
      )}
    </>
  );
}

function RecordSkillRow({ props }: { props: MenuProps }) {
  const { recordSkill } = props;
  return (
    <button
      type="button"
      onClick={() => {
        props.closeMenu();
        recordSkill.open();
      }}
      disabled={recordSkill.recording}
      className={cn(ROW_CLASS, recordSkill.recording ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS)}
    >
      <Video className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex-1 text-start">{ROW_LABEL_RECORD_SKILL}</span>
      {recordSkill.recording && <RowBadge badge={{ label: BADGE_RECORDING, upgrade: false }} />}
    </button>
  );
}

function ResearchRow({ props }: { props: ComposerPlusMenuProps }) {
  const action = props.onResearchRetryPlan
    ? {
        onSelect: props.onResearchRetryPlan,
        title: PLAN_UNVERIFIED_TITLE,
        badge: { label: BADGE_RETRY, upgrade: false },
      }
    : props.onResearchUpgrade
      ? {
          onSelect: props.onResearchUpgrade,
          title: undefined,
          badge: { label: BADGE_UPGRADE, upgrade: true },
        }
      : null;
  if (action) {
    return (
      <button
        type="button"
        onClick={action.onSelect}
        title={action.title}
        className={cn(ROW_CLASS, ROW_HOVER_CLASS)}
      >
        <Telescope className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
        <span className="flex-1 text-start">{ROW_LABEL_RESEARCH}</span>
        <RowBadge badge={action.badge} />
      </button>
    );
  }
  return (
    <MenuToggleRow
      icon={Telescope}
      label={ROW_LABEL_RESEARCH}
      checked={props.researchEnabled}
      onToggle={props.onToggleResearch}
      disabled={props.researchDisabled}
      title={props.researchTitle}
      {...(props.researchDisabled && props.researchTitle ? { reason: props.researchTitle } : {})}
    />
  );
}

function CouncilRow({ council }: { council: ComposerPlusMenuCouncil }) {
  const { t } = useUiTranslation('chat');
  const action = council.onRetryPlan
    ? {
        onSelect: council.onRetryPlan,
        title: PLAN_UNVERIFIED_TITLE,
        badge: { label: BADGE_RETRY, upgrade: false },
      }
    : council.onUpgrade
      ? {
          onSelect: council.onUpgrade,
          title: undefined,
          badge: { label: BADGE_UPGRADE, upgrade: true },
        }
      : null;
  if (action) {
    return (
      <button
        type="button"
        onClick={action.onSelect}
        title={action.title}
        className={cn(ROW_CLASS, ROW_HOVER_CLASS)}
      >
        <Scale className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
        <span className="flex-1 text-start">{ROW_LABEL_COUNCIL}</span>
        <RowBadge badge={action.badge} />
      </button>
    );
  }
  return (
    <MenuToggleRow
      icon={Scale}
      label={ROW_LABEL_COUNCIL}
      checked={council.enabled}
      onToggle={council.onToggleCouncil}
      disabled={council.unavailableReason !== undefined}
      detail={t(
        'council.menu.about',
        'Several models answer together. Very high cost: uses much more of your limit.',
      )}
      {...(council.unavailableReason
        ? { title: council.unavailableReason, reason: council.unavailableReason }
        : {})}
    />
  );
}

function ImageRow({ props }: { props: ComposerPlusMenuProps }) {
  const gate: MediaGate = {
    billingPolicyReady: props.billingPolicyReady,
    billingPolicyError: props.billingPolicyError,
    availabilityStatus: props.mediaAvailabilityStatus,
    modelsAvailable: props.imageModelsAvailable,
    access: mediaAccess(props.imageAccess, props.canUseImageGeneration),
    offerChecking: props.freeMediaOfferChecking === true,
    noun: 'image',
    entitlementHint: IMAGE_ENTITLEMENT_HINT,
  };
  const badge = mediaGateBadge(gate);
  const note = badge?.limited ? (props.imageOfferNote ?? null) : null;
  const noteId = useId();
  return (
    <>
      <button
        type="button"
        onClick={props.onCreateImage}
        title={mediaGateTitle(gate)}
        aria-describedby={note ? noteId : undefined}
        className={cn(ROW_CLASS, ROW_HOVER_CLASS, props.imageMode && 'text-primary')}
      >
        <ImagePlus
          className={cn(GLYPH_CLASS, props.imageMode ? 'text-primary' : 'text-muted-foreground')}
        />
        <span className="flex-1 text-start">{ROW_LABEL_IMAGE}</span>
        {badge && <RowBadge badge={badge} />}
      </button>
      {note && (
        <p id={noteId} className={MEDIA_OFFER_NOTE_CLASS}>
          {note}
        </p>
      )}
    </>
  );
}

function VideoRow({ props }: { props: ComposerPlusMenuProps }) {
  const gate: MediaGate = {
    billingPolicyReady: props.billingPolicyReady,
    billingPolicyError: props.billingPolicyError,
    availabilityStatus: props.mediaAvailabilityStatus,
    modelsAvailable: props.videoModelsAvailable,
    access: mediaAccess(props.videoAccess, props.canUseVideoGeneration),
    offerChecking: props.freeMediaOfferChecking === true,
    noun: 'video',
    entitlementHint: VIDEO_ENTITLEMENT_HINT,
  };
  const badge = mediaGateBadge(gate);
  const note = badge?.limited ? (props.videoOfferNote ?? null) : null;
  const noteId = useId();
  return (
    <>
      <button
        type="button"
        onClick={props.onCreateVideo}
        title={mediaGateTitle(gate)}
        aria-describedby={note ? noteId : undefined}
        className={cn(ROW_CLASS, ROW_HOVER_CLASS, props.videoMode && 'text-primary')}
      >
        <Video
          className={cn(GLYPH_CLASS, props.videoMode ? 'text-primary' : 'text-muted-foreground')}
        />
        <span className="flex-1 text-start">{ROW_LABEL_VIDEO}</span>
        {badge && <RowBadge badge={badge} />}
      </button>
      {note && (
        <p id={noteId} className={MEDIA_OFFER_NOTE_CLASS}>
          {note}
        </p>
      )}
    </>
  );
}

function StyleRow({ props }: { props: ComposerPlusMenuProps }) {
  const { t } = useTranslation('chat');
  const activeName = useActiveStyleName();
  const label = t('composer.style', { defaultValue: 'Style' });
  if (!props.onOpenStyle) return null;
  return (
    <button
      type="button"
      onClick={props.onOpenStyle}
      className={cn(ROW_CLASS, ROW_HOVER_CLASS, activeName && 'text-primary')}
    >
      <Palette className={cn(GLYPH_CLASS, activeName ? 'text-primary' : 'text-muted-foreground')} />
      <span className="flex-1 text-start">{activeName ? `${label}: ${activeName}` : label}</span>
    </button>
  );
}

function StudyRow({ props }: { props: ComposerPlusMenuProps }) {
  return (
    <Link href={STUDY_PATH} onClick={props.closeMenu} className={cn(ROW_CLASS, ROW_HOVER_CLASS)}>
      <BookOpen className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex-1 text-start">{ROW_LABEL_STUDY}</span>
    </Link>
  );
}

export function attachmentUnavailableNotice(input: {
  attachmentUnavailableTitle?: string;
  mediaModeNoun: string;
}): string {
  return (
    input.attachmentUnavailableTitle ??
    `${input.mediaModeNoun} generation works from your prompt only. Leave ${input.mediaModeNoun.toLowerCase()} mode to attach files.`
  );
}

function attachmentUnavailableReason(props: ComposerPlusMenuProps): string {
  return attachmentUnavailableNotice(props);
}

function AttachRow({ props }: { props: ComposerPlusMenuProps }) {
  return (
    <button
      type="button"
      onClick={props.onAddFiles}
      disabled={props.attachmentsUnavailable}
      aria-keyshortcuts={attachShortcutAria()}
      title={
        props.attachmentsUnavailable
          ? attachmentUnavailableReason(props)
          : props.isIncognito
            ? TEMPORARY_ATTACH_RETENTION_NOTE
            : ATTACH_RETENTION_NOTE
      }
      className={cn(ROW_CLASS, props.attachmentsUnavailable ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS)}
    >
      <Paperclip className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex min-w-0 flex-1 flex-col text-start">
        <span className="truncate">{ROW_LABEL_ATTACH}</span>
        {props.attachLimitNote && !props.attachmentsUnavailable && (
          <span className="truncate text-caption text-muted-foreground">
            {props.attachLimitNote}
          </span>
        )}
      </span>
      {props.attachmentsUnavailable ? (
        <RowBadge
          badge={{
            label: props.attachmentUnavailableTitle ? BADGE_NOT_SUPPORTED : BADGE_NOT_USED_HERE,
            upgrade: false,
          }}
        />
      ) : (
        <AttachShortcutHint />
      )}
    </button>
  );
}

function attachShortcutAria(): string | undefined {
  if (!ATTACH_SHORTCUT) return undefined;
  const platformKey = safePlatform.isMac() ? 'Meta' : 'Control';
  return [platformKey, ATTACH_SHORTCUT.shift && 'Shift', ATTACH_SHORTCUT.key]
    .filter(Boolean)
    .join('+');
}

function AttachShortcutHint() {
  if (!ATTACH_SHORTCUT) return null;
  const isMac = safePlatform.isMac();
  const keys = formatShortcutKeys(ATTACH_SHORTCUT, isMac);
  return (
    <kbd
      aria-hidden="true"
      data-testid="composer-attach-shortcut"
      className="shrink-0 font-sans text-sm text-muted-foreground"
    >
      {keys.join(isMac ? '' : '+')}
    </kbd>
  );
}

const OUTPUT_GLYPH: Readonly<
  Record<ChatOutputFormat, React.ComponentType<{ className?: string }>>
> = {
  docx: FileText,
  pptx: MonitorPlay,
  xlsx: FileSpreadsheet,
};

function OutputRows({ props }: { props: ComposerPlusMenuProps }) {
  const [expanded, setExpanded] = useState(false);
  const active = props.officeOutputFormat;
  const open = expanded && !props.officeCreationDisabled;
  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={open}
        disabled={props.officeCreationDisabled}
        title={props.officeCreationTitle}
        className={cn(
          ROW_CLASS,
          props.officeCreationDisabled ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS,
          active && 'text-primary',
        )}
      >
        <FileText className={cn(GLYPH_CLASS, active ? 'text-primary' : 'text-muted-foreground')} />
        <span className="flex-1 text-start">
          {active ? `${ROW_LABEL_OUTPUT}: ${CHAT_OUTPUT_FORMAT_LABEL[active]}` : ROW_LABEL_OUTPUT}
        </span>
        <ChevronRight
          className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-90')}
        />
      </button>
      {open && (
        <div role="group" aria-label={ROW_LABEL_OUTPUT} className="space-y-0.5 pb-1">
          {CHAT_OUTPUT_FORMATS.map((format) => {
            const Glyph = OUTPUT_GLYPH[format];
            const checked = active === format;
            return (
              <button
                key={format}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => props.onSelectOfficeOutput(checked ? null : format)}
                className={SUBMENU_ROW_CLASS}
              >
                <Glyph className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
                <span className="flex-1 text-start">{CHAT_OUTPUT_FORMAT_LABEL[format]}</span>
                {checked && <Check className="h-4 w-4 text-foreground" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

function LibraryRows({ props }: { props: ComposerPlusMenuProps }) {
  const [expanded, setExpanded] = useState(false);
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const unavailable = props.attachmentsUnavailable;
  const library = useLibraryFiles(expanded && props.open && !unavailable, '');
  const error = attachError ?? library.error;

  const attach = async (item: LibraryItem) => {
    setAttachingId(item.id);
    setAttachError(null);
    try {
      props.onAttachLibraryFile(await libraryItemToFile(item));
      props.closeMenu();
    } catch (caught) {
      setAttachError(toUserMessage(caught, COMPOSER_FILES_ATTACH_FAILED_COPY));
    } finally {
      setAttachingId(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded && !unavailable}
        disabled={unavailable}
        title={unavailable ? attachmentUnavailableReason(props) : undefined}
        className={cn(ROW_CLASS, unavailable ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS)}
      >
        <LibraryBig className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
        <span className="flex-1 text-start">{ROW_LABEL_LIBRARY}</span>
        <ChevronRight
          className={cn(
            'h-4 w-4 text-muted-foreground transition-transform',
            expanded && !unavailable && 'rotate-90',
          )}
        />
      </button>
      {expanded && !unavailable && (
        <div
          role="group"
          aria-label={ROW_LABEL_LIBRARY}
          aria-busy={library.loading}
          className="space-y-0.5 pb-1"
        >
          {error ? <p className={cn(SUBMENU_EMPTY_CLASS, 'text-danger-text')}>{error}</p> : null}
          {library.loading && library.items.length === 0 ? (
            <div className="flex items-center gap-2 py-2 ps-8 pe-3">
              <Spinner size="sm" aria-label={COMPOSER_FILES_LOADING_LABEL} />
              <span className="text-caption text-muted-foreground">
                {COMPOSER_FILES_LOADING_LABEL}
              </span>
            </div>
          ) : library.items.length === 0 && !library.error ? (
            <p className={SUBMENU_EMPTY_CLASS}>{COMPOSER_FILES_EMPTY_COPY}</p>
          ) : (
            library.items.map((item) => {
              const Glyph = libraryFileGlyph(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void attach(item)}
                  disabled={attachingId !== null}
                  aria-label={`${COMPOSER_FILES_ATTACH_LABEL_PREFIX} ${item.file_name}`}
                  className={SUBMENU_ROW_CLASS}
                >
                  {attachingId === item.id ? (
                    <Spinner size="sm" className={GLYPH_CLASS} />
                  ) : (
                    <Glyph aria-hidden className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
                  )}
                  <span className="min-w-0 flex-1 truncate">{item.file_name}</span>
                </button>
              );
            })
          )}
          <Link
            href={LIBRARY_PATH}
            role="menuitem"
            onClick={props.closeMenu}
            className={SUBMENU_MANAGE_CLASS}
          >
            {COMPOSER_FILES_BROWSE_LABEL}
          </Link>
        </div>
      )}
    </>
  );
}

function LocalFolderRow({ props }: { props: ComposerPlusMenuProps }) {
  return (
    <button
      type="button"
      onClick={props.onAttachFromLocalFolder}
      disabled={props.attachmentsUnavailable}
      className={cn(ROW_CLASS, props.attachmentsUnavailable ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS)}
    >
      <FolderOpen className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex-1 text-start">{ROW_LABEL_LOCAL_FOLDER}</span>
      {props.attachmentsUnavailable && (
        <RowBadge badge={{ label: BADGE_NOT_USED_HERE, upgrade: false }} />
      )}
    </button>
  );
}

function ClipboardRow({ props }: { props: ComposerPlusMenuProps }) {
  const unavailable = props.attachmentsUnavailable;
  return (
    <button
      type="button"
      onClick={props.onAttachClipboard}
      disabled={unavailable || props.isReadingClipboard}
      className={cn(
        ROW_CLASS,
        unavailable || props.isReadingClipboard ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS,
      )}
    >
      <Copy className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex-1 text-start">
        {props.isReadingClipboard ? ROW_LABEL_CLIPBOARD_BUSY : ROW_LABEL_CLIPBOARD}
      </span>
      {unavailable && <RowBadge badge={{ label: BADGE_NOT_USED_HERE, upgrade: false }} />}
    </button>
  );
}

function LocalCommandRow({ props }: { props: ComposerPlusMenuProps }) {
  return (
    <button
      type="button"
      onClick={props.onRunLocalCommand}
      className={cn(ROW_CLASS, ROW_HOVER_CLASS)}
    >
      <Terminal className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex-1 text-start">{ROW_LABEL_LOCAL_COMMAND}</span>
    </button>
  );
}

function BrowserRow({ props }: { props: ComposerPlusMenuProps }) {
  return (
    <button type="button" onClick={props.onUseBrowser} className={cn(ROW_CLASS, ROW_HOVER_CLASS)}>
      <Globe className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
      <span className="flex-1 text-start">{ROW_LABEL_BROWSER}</span>
    </button>
  );
}

function WorkingFolderRow({ props }: { props: ComposerPlusMenuProps }) {
  const { folderName, canPickFolder } = props;
  const pickerRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex items-center gap-1">
      <button
        ref={pickerRef}
        type="button"
        disabled={!canPickFolder}
        title={
          canPickFolder
            ? folderName
              ? `Working folder: ${folderName}`
              : undefined
            : FOLDER_UNSUPPORTED_TITLE
        }
        onClick={props.onPickFolder}
        className={cn(
          ROW_CLASS,
          'min-w-0 flex-1',
          !canPickFolder && ROW_DISABLED_CLASS,
          canPickFolder && folderName ? cn('text-primary', ROW_HOVER_CLASS) : ROW_HOVER_CLASS,
        )}
      >
        {folderName ? (
          <FolderOpen className={cn(GLYPH_CLASS, 'text-primary')} />
        ) : (
          <Folder className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
        )}
        <span className="flex-1 truncate text-start">
          {folderName ? folderName : ROW_LABEL_FOLDER}
        </span>
        {!canPickFolder && (
          <span className="text-caption text-muted-foreground">{BADGE_NOT_SUPPORTED}</span>
        )}
      </button>
      {folderName && (
        <button
          type="button"
          onClick={() => {
            props.onClearFolder();
            pickerRef.current?.focus();
          }}
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11',
            ROW_HOVER_CLASS,
          )}
          aria-label={CLEAR_FOLDER_LABEL}
          title={CLEAR_FOLDER_LABEL}
        >
          <X aria-hidden className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function ChatMenu(props: MenuProps) {
  const connectors = props.connectors.filter((connector) =>
    connectorReleased(connectorToggleId(connector)),
  );
  const enabledConnector = (connector: ComposerPlusMenuConnector) =>
    !props.disabledConnectorIds.includes(connectorToggleId(connector));
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [expandedPluginId, setExpandedPluginId] = useState<string | null>(null);
  const [installedPlugins, setInstalledPlugins] = useState<InstalledPlugin[] | null>(null);
  const [pluginsFailed, setPluginsFailed] = useState(false);
  const skillNames = useMemo(
    () => new Set(props.skills.map((skill) => skill.name)),
    [props.skills],
  );
  const ownSkills = useMemo(
    () => props.skills.filter((skill) => skill.source !== CATALOG_SKILL_SOURCE),
    [props.skills],
  );

  useEffect(() => {
    if (!pluginsOpen || installedPlugins !== null || pluginsFailed) return;
    let cancelled = false;
    loadInstalledPlugins().then(
      (entries) => {
        if (!cancelled) setInstalledPlugins(entries);
      },
      () => {
        if (!cancelled) setPluginsFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pluginsOpen, installedPlugins, pluginsFailed]);

  const selectSkill = (name: string) => {
    props.onSelectSkill(name);
    props.closeMenu();
  };
  const openPlugin = (pluginId: string) => {
    props.closeMenu();
    if (typeof window !== 'undefined') {
      window.location.hash = buildSettingsBrowseHash(SETTINGS_SECTION_PLUGINS, pluginId);
    }
    props.onOpenSettings(SETTINGS_SECTION_PLUGINS);
  };

  return (
    <>
      <AttachRow props={props} />
      {props.recordSkill.available && <RecordSkillRow props={props} />}
      <LibraryRows props={props} />
      {props.showLocalFolderRow && <LocalFolderRow props={props} />}
      {props.showDesktopActionRows && <ClipboardRow props={props} />}
      {props.showDesktopActionRows && <LocalCommandRow props={props} />}
      {props.showDesktopActionRows && <BrowserRow props={props} />}
      {props.showDesktopActionRows && (
        <MenuToggleRow
          icon={Monitor}
          label={ROW_LABEL_DEVICE_STEPS}
          checked={props.deviceStepsEnabled}
          onToggle={props.onToggleDeviceSteps}
          title={DEVICE_STEPS_TITLE}
        />
      )}

      {/* Design revision 2, D-5: attach, library, connectors, skills, Deep
          Research and create image first; the remaining tools follow. */}
      {hasReleasedConnectors() ? (
        <button
          type="button"
          onClick={props.onToggleConnectorsSubmenu}
          aria-expanded={props.connectorsSubmenuOpen}
          className={cn(ROW_CLASS, ROW_HOVER_CLASS)}
        >
          <ConnectorsGlyph className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
          <span className="flex-1 text-start">{ROW_LABEL_CONNECTORS}</span>
          {props.connectorsNeedUpgrade && (
            <RowBadge badge={{ label: BADGE_UPGRADE, upgrade: true }} />
          )}
          <ChevronRight
            className={cn(
              'h-4 w-4 text-muted-foreground transition-transform',
              props.connectorsSubmenuOpen && 'rotate-90',
            )}
          />
        </button>
      ) : (
        <button
          type="button"
          disabled
          aria-label={`${ROW_LABEL_CONNECTORS}, ${CONNECTORS_COMING_SOON_LABEL}`}
          title={CONNECTORS_COMING_SOON_MESSAGE}
          data-testid="composer-connectors-coming-soon"
          className={cn(ROW_CLASS, 'cursor-not-allowed text-muted-foreground')}
        >
          <Lock aria-hidden className={GLYPH_CLASS} />
          <span className="flex-1 text-start">{ROW_LABEL_CONNECTORS}</span>
          <span className="shrink-0 text-caption">{CONNECTORS_COMING_SOON_LABEL}</span>
        </button>
      )}
      {hasReleasedConnectors() && props.connectorsSubmenuOpen && (
        <div role="group" aria-label={ROW_LABEL_CONNECTORS} className="space-y-0.5 pb-1">
          {connectors.length === 0 ? (
            <p className="px-3 py-2 ps-8 text-caption text-muted-foreground">
              {CONNECTORS_EMPTY_COPY}
            </p>
          ) : (
            connectors.map((connector) => (
              <ConnectorToggleRow
                key={connector.id}
                indented
                connector={connector}
                label={connector.label}
                checked={enabledConnector(connector)}
                onToggle={() =>
                  props.onSetConnectorEnabled(
                    connectorToggleId(connector),
                    !enabledConnector(connector),
                  )
                }
              />
            ))
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => openDirectorySettings(props, SETTINGS_SECTION_CONNECTORS)}
            className={SUBMENU_MANAGE_CLASS}
          >
            {connectors.length === 0 ? ROW_LABEL_FIRST_CONNECTOR : ROW_LABEL_OPEN_CONNECTORS}
          </button>
          {connectorsReleased() ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => openCustomConnectorForm(props)}
              className={SUBMENU_MANAGE_CLASS}
            >
              {ROW_LABEL_ADD_CUSTOM_CONNECTOR}
            </button>
          ) : null}
        </div>
      )}
      <button
        type="button"
        onClick={() => setSkillsOpen((open) => !open)}
        aria-expanded={skillsOpen}
        className={cn(ROW_CLASS, ROW_HOVER_CLASS, props.selectedSkillName && 'text-primary')}
      >
        <BookOpen
          className={cn(
            GLYPH_CLASS,
            props.selectedSkillName ? 'text-primary' : 'text-muted-foreground',
          )}
        />
        <span className="flex-1 text-start">{props.selectedSkillName ?? ROW_LABEL_SKILLS}</span>
        <ChevronRight
          className={cn(
            'h-4 w-4 text-muted-foreground transition-transform',
            skillsOpen && 'rotate-90',
          )}
        />
      </button>
      {skillsOpen && (
        <div role="group" aria-label={ROW_LABEL_SKILLS} className="space-y-0.5 pb-1">
          {ownSkills.length === 0 ? (
            <p className={SUBMENU_EMPTY_CLASS}>{SKILLS_EMPTY_COPY}</p>
          ) : (
            ownSkills.map((skill) => (
              <button
                key={skill.name}
                type="button"
                role="menuitem"
                title={skill.description}
                onClick={() => selectSkill(skill.name)}
                className={cn(
                  SUBMENU_ROW_CLASS,
                  props.selectedSkillName === skill.name && 'text-primary',
                )}
              >
                <BookOpen className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
                <span className="flex-1 truncate">{skill.name}</span>
              </button>
            ))
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => openDirectorySettings(props, SETTINGS_SECTION_SKILLS)}
            className={SUBMENU_MANAGE_CLASS}
          >
            {ownSkills.length === 0 ? ROW_LABEL_SEE_SKILLS : ROW_LABEL_MANAGE_SKILLS}
          </button>
        </div>
      )}

      <ResearchRow props={props} />

      {props.council ? <CouncilRow council={props.council} /> : null}

      {props.hostCanGenerateImage && <ImageRow props={props} />}

      <button
        type="button"
        onClick={() => setMoreOpen((open) => !open)}
        aria-expanded={moreOpen}
        className={cn(ROW_CLASS, ROW_HOVER_CLASS)}
      >
        <MoreHorizontal className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
        <span className="flex-1 text-start">{ROW_LABEL_MORE}</span>
        <ChevronRight
          className={cn(
            'h-4 w-4 text-muted-foreground transition-transform',
            moreOpen && 'rotate-90',
          )}
        />
      </button>

      {moreOpen && (
        <div role="group" aria-label={ROW_LABEL_MORE} className="space-y-0.5">
          {props.hostCanGenerateVideo && <VideoRow props={props} />}

          {props.showWorkingFolderRow && <WorkingFolderRow props={props} />}

          <StudyRow props={props} />

          <StyleRow props={props} />

          <OutputRows props={props} />

          <MenuToggleRow
            icon={Brain}
            label={ROW_LABEL_MEMORY}
            checked={props.memoryEnabled}
            onToggle={props.onToggleMemory}
            disabled={props.memoryDisabled}
            title={props.memoryTitle}
            {...(props.memoryDisabled && props.memoryTitle ? { reason: props.memoryTitle } : {})}
          />

          <button
            type="button"
            onClick={() => setPluginsOpen((open) => !open)}
            aria-expanded={pluginsOpen}
            className={cn(ROW_CLASS, ROW_HOVER_CLASS)}
          >
            <PluginsGlyph className={GLYPH_CLASS} />
            <span className="flex-1 text-start">{ROW_LABEL_PLUGINS}</span>
            <ChevronRight
              className={cn(
                'h-4 w-4 text-muted-foreground transition-transform',
                pluginsOpen && 'rotate-90',
              )}
            />
          </button>
          {pluginsOpen && (
            <div role="group" aria-label={ROW_LABEL_PLUGINS} className="space-y-0.5 pb-1">
              {pluginsFailed ? (
                <div role="alert" className={SUBMENU_EMPTY_CLASS}>
                  <p>{PLUGINS_FAILED_COPY}</p>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setPluginsFailed(false)}
                    className="mt-1 min-h-6 font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2"
                  >
                    {PLUGINS_RETRY_LABEL}
                  </button>
                </div>
              ) : installedPlugins === null ? (
                <div className="flex justify-center py-2">
                  <Spinner size="sm" aria-label={PLUGINS_LOADING_LABEL} />
                </div>
              ) : installedPlugins.length === 0 ? (
                <p className={SUBMENU_EMPTY_CLASS}>{PLUGINS_EMPTY_COPY}</p>
              ) : (
                installedPlugins.map((plugin) => {
                  const expanded = expandedPluginId === plugin.id;
                  const pluginSkills = plugin.skills.filter((name) => skillNames.has(name));
                  return (
                    <React.Fragment key={plugin.id}>
                      <button
                        type="button"
                        role="menuitem"
                        aria-expanded={expanded}
                        onClick={() => setExpandedPluginId(expanded ? null : plugin.id)}
                        className={SUBMENU_ROW_CLASS}
                      >
                        <span className="flex-1 truncate">{plugin.name}</span>
                        <ChevronRight
                          className={cn(
                            'h-4 w-4 text-muted-foreground transition-transform',
                            expanded && 'rotate-90',
                          )}
                        />
                      </button>
                      {expanded &&
                        (pluginSkills.length > 0 ? (
                          pluginSkills.map((name) => (
                            <button
                              key={name}
                              type="button"
                              role="menuitem"
                              onClick={() => selectSkill(name)}
                              className={cn(
                                NESTED_ROW_CLASS,
                                props.selectedSkillName === name && 'text-primary',
                              )}
                            >
                              <BookOpen className={cn(GLYPH_CLASS, 'text-muted-foreground')} />
                              <span className="flex-1 truncate">{name}</span>
                            </button>
                          ))
                        ) : (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => openPlugin(plugin.id)}
                            className={cn(NESTED_ROW_CLASS, 'text-muted-foreground')}
                          >
                            {ROW_LABEL_OPEN_PLUGIN}
                          </button>
                        ))}
                    </React.Fragment>
                  );
                })
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => openDirectorySettings(props, SETTINGS_SECTION_PLUGINS)}
                className={SUBMENU_MANAGE_CLASS}
              >
                {ROW_LABEL_MANAGE_PLUGINS}
              </button>
            </div>
          )}

          <div className={DIVIDER_CLASS} />

          {props.showTemporaryChat && <TemporaryChatRows {...props} />}
        </div>
      )}
    </>
  );
}

const APPROVAL_MODE_MENU_LABEL = 'Tool approvals';
const APPROVAL_MODE_SCOPE_NOTE = 'Applies to every chat on this account.';
const APPROVAL_MODE_SAVE_FAILED = 'Could not change tool approvals. Try again.';
const AUTONOMOUS_APPROVAL_POLICY: ToolApprovalPolicy = 'autonomous';
const PLAN_ROW = 'plan';

interface ApprovalModeState {
  policy: ToolApprovalPolicy;
  autonomyAllowed: boolean;
}

const UNREAD_APPROVAL_STATE: ApprovalModeState = {
  policy: DEFAULT_TOOL_APPROVAL_POLICY,
  autonomyAllowed: false,
};

/** A way to work that belongs to this chat alone, offered below the account's choices. */
export interface ComposerPlanChoice {
  on: boolean;
  label: string;
  hint: string;
  onChange: (on: boolean) => void;
}

export function ComposerApprovalModeControl({
  disabled = false,
  plan,
}: {
  disabled?: boolean;
  plan?: ComposerPlanChoice | undefined;
}) {
  const { t } = useUiTranslation('chat');
  const [readState, setState] = useState<ApprovalModeState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const state = readState ?? (loadFailed && plan ? UNREAD_APPROVAL_STATE : null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchPreferenceNamespace<ToolApprovalPreferences>(
        TOOL_APPROVAL_PREFERENCE_NAMESPACE,
        WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES,
      ),
      readAutonomousToolApprovalsAllowed().catch(() => false),
    ])
      .then(([preferences, autonomyAllowed]) => {
        if (!cancelled) setState({ policy: preferences.defaultPolicy, autonomyAllowed });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(
    async (next: ToolApprovalPolicy) => {
      if (!state) return;
      const previous = state.policy;
      setState({ ...state, policy: next });
      setSaving(true);
      try {
        await savePreferenceNamespace<ToolApprovalPreferences>(TOOL_APPROVAL_PREFERENCE_NAMESPACE, {
          defaultPolicy: next,
        });
      } catch {
        setState((current) => (current ? { ...current, policy: previous } : current));
        toast.error(t('approvalMode.saveFailed', APPROVAL_MODE_SAVE_FAILED));
      } finally {
        setSaving(false);
      }
    },
    [state, t],
  );

  // The control now sits in the footer in Chat too (R3-9); a policy it cannot
  // read, as for a signed-out visitor, shows no control rather than throwing.
  if ((loadFailed && !plan) || (state && !isToolApprovalPolicy(state.policy))) return null;

  const appliedPolicy =
    state && (state.policy !== AUTONOMOUS_APPROVAL_POLICY || state.autonomyAllowed)
      ? state.policy
      : DEFAULT_TOOL_APPROVAL_POLICY;
  const inWords = ({ policy, shortLabel, label, hint }: ToolApprovalPolicyOption) => ({
    policy,
    shortLabel: t(`approvalMode.${policy}.short`, shortLabel),
    label: t(`approvalMode.${policy}.label`, label),
    hint: t(`approvalMode.${policy}.hint`, hint),
  });
  const planning = plan?.on === true;
  const applied = state && !planning ? inWords(toolApprovalPolicyOption(appliedPolicy)) : null;
  const word = planning ? plan.label : applied?.shortLabel;
  const Glyph = planning ? ListChecks : ShieldCheck;
  const options = TOOL_APPROVAL_POLICY_OPTIONS.filter(
    (option) => option.policy !== AUTONOMOUS_APPROVAL_POLICY || state?.autonomyAllowed === true,
  ).map(inWords);
  const menuLabel = t('approvalMode.title', APPROVAL_MODE_MENU_LABEL);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="composer-approval-mode"
          disabled={disabled || state === null}
          aria-busy={state === null || saving}
          aria-label={
            applied
              ? `${menuLabel}: ${applied.shortLabel}, ${applied.label}`
              : planning
                ? `${menuLabel}: ${plan.label}`
                : menuLabel
          }
          title={planning ? plan.hint : applied?.hint}
          className={BOX_ROW_ITEM_CLASS}
        >
          {state === null || saving ? (
            <span
              className="h-3 w-3 shrink-0 animate-spin rounded-full border-[1.5px] border-border border-t-foreground"
              aria-hidden="true"
            />
          ) : (
            <Glyph
              className="hidden h-4 w-4 shrink-0 @max-[32.5rem]/composer:block"
              aria-hidden="true"
            />
          )}
          {word && <span className="whitespace-nowrap @max-[32.5rem]/composer:hidden">{word}</span>}
        </button>
      </DropdownMenuTrigger>
      <PermissionMenuContent<ToolApprovalPolicy | typeof PLAN_ROW>
        heading={menuLabel}
        rows={options.map((option) => ({
          value: option.policy,
          label: option.shortLabel,
          hint: option.hint,
        }))}
        moreRows={plan ? [{ value: PLAN_ROW, label: plan.label, hint: plan.hint }] : []}
        value={planning ? PLAN_ROW : appliedPolicy}
        note={t('approvalMode.scope', APPROVAL_MODE_SCOPE_NOTE)}
        disabled={saving}
        onChange={(value) => {
          if (value === PLAN_ROW) {
            plan?.onChange(true);
            return;
          }
          if (planning) plan?.onChange(false);
          if (value !== appliedPolicy) void persist(value);
        }}
      />
    </DropdownMenu>
  );
}

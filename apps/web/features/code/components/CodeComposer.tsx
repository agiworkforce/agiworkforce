'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { AttachmentPreview } from '@features/chat/components/Composer/AttachmentPreview';
import { useCodeImages } from '../hooks/use-code-images';
import {
  ArrowUp,
  CircleDot,
  Clock,
  Cloud,
  Code2,
  Folder,
  GitBranch,
  ImagePlus,
  Lock,
  Mic,
  Monitor,
  Plug,
  Plus,
  Search,
  Terminal,
} from '@agiworkforce/icons';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Spinner,
} from '@agiworkforce/ui';
import {
  CLOUD_CODE_DEFAULT_TURN_MODE,
  CLOUD_CODE_GOAL_COMMANDS,
  cloudCodeRepositoryLabel,
  describeCloudCodeRuntime,
  type CloudCodeNetworkAccess,
  type CloudCodeRepositoryReference,
  type CloudCodeRuntime,
  type CloudCodeSession,
  type CloudCodeTurnMode,
} from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
  developerEffortLadder,
  developerEffortLevels,
  type DeveloperAgentMode,
  type DeveloperReasoningEffort,
} from '@agiworkforce/local-runtime-contract';
import type { DeveloperSessionTrustMode } from '@agiworkforce/types/protocol';
import Link from 'next/link';
import { SlashCommandMenu, type CommandSuggestion } from '@agiworkforce/unified-chat';
import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { MESSAGE_BOX_BUTTON_CLASS } from '@features/chat/components/Composer/message-box';
import { SendButton } from '@features/chat/components/Composer/SendButton';
import { ComposerApprovalModeControl } from '@features/chat/components/Composer/ComposerPlusMenu';
import { messageInputLabel } from '@features/chat/components/Composer/ComposerInput';
import { composerFocusEvents } from '@agiworkforce/unified-chat/composer-focus';
import { DictationStrip } from '@features/chat/components/Composer/DictationStrip';
import { getProviderModeForModel } from '@shared/lib/provider-mode-for-model';
import {
  DICTATION_DISABLED_IN_SETTINGS,
  dictationSwitchedOffReason,
  useDictation,
} from '@features/chat/hooks/use-dictation';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { safePlatform } from '@shared/utils/browser-utils';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import { openUpgrade } from '@shared/lib/app-commands';
import {
  listLocalBranches,
  switchLocalBranch,
  useDeveloperCapabilities,
} from '@/features/desktop-host';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { toUserMessage } from '@/lib/user-error-message';
import {
  CODE_COPY,
  CODE_GOAL_COMMAND_DESCRIPTIONS,
  CODE_LIMITS,
  CODE_NETWORK_OPTIONS,
  CODE_ROUTES,
  DEFAULT_CODE_ENVIRONMENT,
  DEFAULT_NETWORK_ACCESS,
  DEFAULT_RUNTIME_ID,
  REPOSITORY_MINIMUM_NETWORK_ACCESS,
  environmentChipLabel,
  githubAccessAction,
  type CodeEnvironment,
} from '../code-surface';
import {
  LOCAL_CODE_COPY,
  LOCAL_AGENT_MODE_HINTS,
  type LocalFolderChoice,
  type LocalModelChoice,
  type LocalPlacement,
  type LocalProviderSetup,
} from '../local-code';
import { LocalModelChip } from './LocalModelChip';
import { CloudModelChip } from './CloudModelChip';
import { CODE_FIELD_CLASS, CodeMessageBox } from './CodeMessageBox';
import { CodePlaceItem } from './CodePlaceItem';
import { CodeSessionPlace } from './CodeSessionPlace';
import { RouteFact } from './CodeModelPanel';
import { CodeSendMenu } from './CodeSendMenu';
import { LocalFolderItems, type LocalFolderItemsProps } from './LocalFolderItems';
import { LocalTurnControls } from './LocalTurnControls';
import { PlacementChoice } from './PlacementChoice';
import { keyCaps } from '../prompt-keys';
import { CodeGitHubAuthorizationLink } from './CodeGitHubAuthorizationLink';
import { runtimeHelpText, type HarnessModelChoice } from '../code-runtime';
import { useCodeRepositories, type CodeRepositoryState } from '../hooks/use-code-repositories';
import { useCodeBranches } from '../hooks/use-code-branches';
import {
  canonicalGitHubRepositoryBranch,
  canonicalGitHubRepositoryUrl,
  type CloudCodeApi,
  type CloudCodeRepository,
} from '@agiworkforce/cloud-contracts';
import styles from '../CloudCodePage.module.css';

const CHIP_GLYPH_SIZE = 14;
const POPOVER_WIDTH = 320;
const POPOVER_OFFSET = 8;
const ENTER_KEY = 'Enter';
const ESCAPE_KEY = 'Escape';
const SEND_AND_STAY_SHORTCUTS = 'Meta+Enter Control+Enter';
const COMMAND_QUERY = /^\/[a-z-]*$/i;
const PLAN_TURN_MODE = 'plan' satisfies CloudCodeTurnMode;
const DRAFT_AGENT_MODES = DEVELOPER_AGENT_MODES.filter((mode) => mode !== 'bypass');

export interface CodeDraft {
  environment: CodeEnvironment;
  localRootId: string | null;
  localModelId: string;
  networkAccess: CloudCodeNetworkAccess;
  fullNetworkAccepted: boolean;
  extraHosts: string;
  runtimeId: string;
  harnessCredential: string;
  harnessModelId: string;
  repositoryUrl: string;
  repositoryBranch: string;
  repository: CloudCodeRepositoryReference | null;
}

export const EMPTY_CODE_DRAFT: CodeDraft = {
  environment: DEFAULT_CODE_ENVIRONMENT,
  localRootId: null,
  localModelId: '',
  networkAccess: DEFAULT_NETWORK_ACCESS,
  fullNetworkAccepted: false,
  extraHosts: '',
  runtimeId: DEFAULT_RUNTIME_ID,
  harnessCredential: '',
  harnessModelId: '',
  repositoryUrl: '',
  repositoryBranch: '',
  repository: null,
};

export interface CodeLocalState {
  agentMode: DeveloperAgentMode;
  supported: boolean;
  /** The shell can start a session in a new worktree, so the placement choice is offered. */
  worktrees: boolean;
  folders: LocalFolderChoice[];
  models: LocalModelChoice[];
  setups: LocalProviderSetup[];
  modelId: string;
  modelTrustMode: DeveloperSessionTrustMode | null;
  /** The boundary a session on a model runs in, or null when the host does not say. */
  routeOf: (modelId: string) => DeveloperSessionTrustMode | null;
  modelUnreachable: boolean;
  adding: boolean;
  /** Where a new local session runs: the folder itself or a new worktree of it. */
  placement: LocalPlacement;
  /** What the first turn runs with. Null leaves it to the runtime's own default. */
  reasoningEffort: DeveloperReasoningEffort | null;
  defaultReasoningEffort: DeveloperReasoningEffort | null;
  onAgentModeChange: (mode: DeveloperAgentMode) => void;
  onReasoningEffortChange: (effort: DeveloperReasoningEffort) => void;
  onAddFolder: () => void;
  onAddRepository: () => void;
  onModelChange: (modelId: string) => void;
  onBranchSwitched: () => void;
  onPlacementChange: (placement: LocalPlacement) => void;
}

function draftRepositoryLabel(draft: CodeDraft): string {
  return draft.repository
    ? draft.repository.fullName
    : cloudCodeRepositoryLabel(draft.repositoryUrl);
}

function draftHasRepository(draft: CodeDraft): boolean {
  return draft.repository !== null || draft.repositoryUrl.trim().length > 0;
}

export interface CodeRepositoryEntry {
  url: string;
  branch: string;
}

function EnvironmentSettings({
  draft,
  runtimes,
  harnessModels,
  disabled,
  onDraftChange,
  onOpenEmpty,
}: {
  draft: CodeDraft;
  runtimes: CloudCodeRuntime[];
  harnessModels: readonly HarnessModelChoice[];
  disabled: boolean;
  onDraftChange: (patch: Partial<CodeDraft>) => void;
  onOpenEmpty?: () => void;
}) {
  const runtimeFieldId = useId();
  const runtimeHelpId = `${runtimeFieldId}-help`;
  const extraHostsFieldId = useId();
  const extraHostsHelpId = `${extraHostsFieldId}-help`;
  const credentialFieldId = useId();
  const harnessModelFieldId = useId();
  const credentialHelpId = `${credentialFieldId}-help`;
  const harnesses = runtimes.filter((runtime) => runtime.kind === 'harness');
  const images = runtimes.filter((runtime) => runtime.kind === 'image');
  const selectedRuntime = runtimes.find((runtime) => runtime.id === draft.runtimeId) ?? null;

  return (
    <div className={styles['popover']}>
      <span className={styles['popoverHeading']}>{CODE_COPY.environmentHeading}</span>
      <div
        className={styles['optionList']}
        role="radiogroup"
        aria-label={CODE_COPY.environmentHeading}
      >
        {CODE_NETWORK_OPTIONS.map((option) => (
          <label
            key={option.id}
            className={`${styles['option']} ${
              draft.networkAccess === option.id ? styles['optionSelected'] : ''
            }`}
          >
            <input
              type="radio"
              name="code-network-access"
              value={option.id}
              checked={draft.networkAccess === option.id}
              onChange={() =>
                onDraftChange({
                  networkAccess: option.id,
                  ...(option.id === 'full' ? {} : { fullNetworkAccepted: false }),
                })
              }
            />
            <span>
              <span className={styles['optionLabel']}>{option.label}</span>
              <span className={styles['optionCopy']}>{option.description}</span>
            </span>
          </label>
        ))}
      </div>

      {draft.networkAccess === 'full' ? (
        <label className={styles['acknowledgement']}>
          <input
            type="checkbox"
            checked={draft.fullNetworkAccepted}
            onChange={(event) => onDraftChange({ fullNetworkAccepted: event.target.checked })}
          />
          <span>{CODE_COPY.fullNetworkAcknowledgement}</span>
        </label>
      ) : (
        <div className={styles['formField']}>
          <label className={styles['formLabel']} htmlFor={extraHostsFieldId}>
            {CODE_COPY.extraHostsLabel}
          </label>
          <input
            id={extraHostsFieldId}
            aria-describedby={extraHostsHelpId}
            className={styles['textInput']}
            value={draft.extraHosts}
            onChange={(event) => onDraftChange({ extraHosts: event.target.value })}
            placeholder={CODE_COPY.extraHostsPlaceholder}
            maxLength={CODE_LIMITS.extraHosts}
          />
          <span className={styles['formHelp']} id={extraHostsHelpId}>
            {CODE_COPY.extraHostsHelp}
          </span>
        </div>
      )}

      <div className={styles['formField']}>
        <label className={styles['formLabel']} htmlFor={runtimeFieldId}>
          {CODE_COPY.environmentImageHeading}
        </label>
        <select
          id={runtimeFieldId}
          aria-describedby={runtimeHelpId}
          className={styles['select']}
          value={draft.runtimeId}
          onChange={(event) => onDraftChange({ runtimeId: event.target.value, harnessModelId: '' })}
          disabled={runtimes.length === 0}
        >
          <option value={DEFAULT_RUNTIME_ID}>{CODE_COPY.defaultRuntimeOption}</option>
          {harnesses.length > 0 && (
            <optgroup label={CODE_COPY.harnessGroup}>
              {harnesses.map((runtime) => (
                <option key={runtime.id} value={runtime.id}>
                  {describeCloudCodeRuntime(runtime)}
                </option>
              ))}
            </optgroup>
          )}
          {images.length > 0 && (
            <optgroup label={CODE_COPY.imageGroup}>
              {images.map((runtime) => (
                <option key={runtime.id} value={runtime.id}>
                  {describeCloudCodeRuntime(runtime)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <span className={styles['formHelp']} id={runtimeHelpId}>
          {runtimeHelpText(runtimes.length, selectedRuntime)}
        </span>
      </div>
      {harnessModels.length > 0 ? (
        <div className={styles['formField']}>
          <label className={styles['formLabel']} htmlFor={harnessModelFieldId}>
            {CODE_COPY.harnessModelLabel}
          </label>
          <select
            id={harnessModelFieldId}
            className={styles['select']}
            value={draft.harnessModelId}
            onChange={(event) => onDraftChange({ harnessModelId: event.target.value })}
          >
            <option value="">{CODE_COPY.harnessModelDefault}</option>
            {harnessModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {selectedRuntime?.needsUserCredential ? (
        <div className={styles['formField']}>
          <label className={styles['formLabel']} htmlFor={credentialFieldId}>
            {CODE_COPY.harnessCredentialLabel}
          </label>
          <input
            id={credentialFieldId}
            type="password"
            autoComplete="off"
            spellCheck={false}
            required
            aria-describedby={credentialHelpId}
            className={styles['textInput']}
            value={draft.harnessCredential}
            onChange={(event) => onDraftChange({ harnessCredential: event.target.value })}
            maxLength={CODE_LIMITS.harnessCredential}
          />
          <span className={styles['formHelp']} id={credentialHelpId}>
            {CODE_COPY.harnessCredentialHelp}
          </span>
        </div>
      ) : null}

      {onOpenEmpty && (
        <div className={styles['popoverActions']}>
          <button
            type="button"
            className={styles['secondaryButton']}
            disabled={disabled || (draft.networkAccess === 'full' && !draft.fullNetworkAccepted)}
            onClick={onOpenEmpty}
          >
            {CODE_COPY.openEmptyEnvironment}
          </button>
        </div>
      )}
    </div>
  );
}

function localFolderMenu(
  local: CodeLocalState,
  onDraftChange: (patch: Partial<CodeDraft>) => void,
): Omit<LocalFolderItemsProps, 'selectedRootId' | 'onCloseMenu'> {
  return {
    folders: local.folders,
    adding: local.adding,
    onChoose: (rootId) => onDraftChange({ environment: 'local', localRootId: rootId }),
    onAddFolder: local.onAddFolder,
    onAddRepository: local.onAddRepository,
  };
}

function EnvironmentChip({
  draft,
  runtimes,
  harnessModels,
  local,
  disabled,
  onDraftChange,
  onOpenEmpty,
}: {
  draft: CodeDraft;
  runtimes: CloudCodeRuntime[];
  harnessModels: readonly HarnessModelChoice[];
  local: CodeLocalState;
  disabled: boolean;
  onDraftChange: (patch: Partial<CodeDraft>) => void;
  onOpenEmpty: () => void;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isLocal = draft.environment === 'local';
  const folder = isLocal
    ? (local.folders.find((choice) => choice.rootId === draft.localRootId) ?? null)
    : null;

  return (
    <>
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <CodePlaceItem
            icon={isLocal ? (folder ? Folder : Monitor) : Cloud}
            word={folder?.name ?? environmentChipLabel(draft.environment, draft.networkAccess)}
            {...(folder ? { 'aria-label': `${CODE_COPY.environmentLocal}: ${folder.name}` } : {})}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-72">
          <DropdownMenuLabel>{CODE_COPY.environmentLocal}</DropdownMenuLabel>
          {local.supported ? (
            <LocalFolderItems
              {...localFolderMenu(local, onDraftChange)}
              selectedRootId={isLocal ? draft.localRootId : null}
              onCloseMenu={() => setMenuOpen(false)}
            />
          ) : (
            <DropdownMenuItem asChild>
              <Link href={CODE_ROUTES.desktop}>
                <Monitor size={CHIP_GLYPH_SIZE} aria-hidden="true" />
                <span className={styles['menuRowLabel']}>
                  <span className={styles['optionLabel']}>
                    {CODE_COPY.environmentLocalDownload}
                  </span>
                  <span className={styles['optionCopy']}>
                    {CODE_COPY.environmentLocalDesktopOnly}
                  </span>
                </span>
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />

          <DropdownMenuLabel>{CODE_COPY.environmentCloud}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={isLocal ? '' : draft.networkAccess}
            onValueChange={(value) =>
              onDraftChange({
                environment: 'cloud',
                networkAccess: value as CloudCodeNetworkAccess,
                ...(value === 'full' ? {} : { fullNetworkAccepted: false }),
              })
            }
          >
            {CODE_NETWORK_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.id} value={option.id}>
                <span className={styles['menuRowLabel']}>
                  <span className={styles['optionLabel']}>{option.label}</span>
                  <span className={styles['optionCopy']}>{option.description}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>

          <DropdownMenuSeparator />
          {/* Radix restores focus as the menu closes, which cancels a dialog
              opened in the same tick, so the select is prevented and the menu is
              dismissed here instead of by Radix. */}
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              setMenuOpen(false);
              setSettingsOpen(true);
            }}
          >
            <span className={styles['menuRowLabel']}>{CODE_COPY.editEnvironment}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md p-0">
          <DialogHeader className="px-4 pt-4">
            <DialogTitle>{CODE_COPY.editEnvironment}</DialogTitle>
          </DialogHeader>
          <EnvironmentSettings
            draft={draft}
            runtimes={runtimes}
            harnessModels={harnessModels}
            disabled={disabled}
            onDraftChange={onDraftChange}
            onOpenEmpty={() => {
              setSettingsOpen(false);
              onOpenEmpty();
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function RepositoryFirstRun() {
  const steps = [
    { id: 'connect', title: CODE_COPY.firstRunConnectTitle, copy: CODE_COPY.firstRunConnectCopy },
    { id: 'install', title: CODE_COPY.firstRunInstallTitle, copy: CODE_COPY.firstRunInstallCopy },
  ];

  return (
    <div className={styles['checklist']}>
      <span className={styles['popoverHeading']}>{CODE_COPY.firstRunRepositoryHeading}</span>
      <ol className={styles['checklistRows']}>
        {steps.map((step) => (
          <li key={step.id} className={styles['checklistRow']}>
            <span className={styles['checklistGlyph']}>
              <CircleDot size={CHIP_GLYPH_SIZE} aria-hidden="true" />
            </span>
            <span>
              <span className={styles['optionLabel']}>{step.title}</span>
              <span className={styles['optionCopy']}>{step.copy}</span>
            </span>
          </li>
        ))}
      </ol>
      <CodeGitHubAuthorizationLink
        className={styles['primaryButton']}
        label={CODE_COPY.firstRunAction}
      />
    </div>
  );
}

function RepositoryResults({
  state,
  search,
  onSearchChange,
  onChoose,
}: {
  state: CodeRepositoryState;
  search: string;
  onSearchChange: (value: string) => void;
  onChoose: (repository: CloudCodeRepository) => void;
}) {
  const searchFieldId = useId();

  return (
    <>
      <div className={styles['repositoryList']} aria-label={CODE_COPY.repositoryChip}>
        {(state.status === 'loading' || state.status === 'idle') && (
          <div className={styles['repositoryEmpty']}>
            <Spinner size="sm" aria-label={CODE_COPY.repositoryLoading} />
          </div>
        )}

        {state.status === 'ready' && state.repositories.length === 0 && (
          <div className={styles['repositoryEmpty']}>
            <span>
              {search.trim() ? CODE_COPY.repositoryNoMatches : CODE_COPY.repositoryNoneReachable}
            </span>
          </div>
        )}

        {state.status === 'ready' &&
          state.repositories.map((repository) => (
            <button
              key={`${repository.installationId}:${repository.fullName}`}
              type="button"
              className={styles['repositoryRow']}
              onClick={() => onChoose(repository)}
            >
              <Code2 size={CHIP_GLYPH_SIZE} aria-hidden="true" />
              <span className={styles['repositoryName']}>{repository.fullName}</span>
              {repository.isPrivate && (
                <Lock
                  size={CHIP_GLYPH_SIZE}
                  className={styles['repositoryPrivate']}
                  aria-label={CODE_COPY.repositoryPrivate}
                />
              )}
            </button>
          ))}
      </div>

      {state.status === 'ready' && state.truncated && (
        <span className={styles['formHelp']}>{CODE_COPY.repositoryTruncated}</span>
      )}

      {state.status === 'ready' && state.unreachable.length > 0 && (
        <span className={styles['formHelp']}>
          {`${CODE_COPY.repositoryUnreachablePrefix} ${state.unreachable.join(', ')}`}
        </span>
      )}

      <div className={styles['repositorySearch']}>
        <Search size={CHIP_GLYPH_SIZE} aria-hidden="true" />
        <input
          id={searchFieldId}
          className={styles['repositorySearchInput']}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={CODE_COPY.repositorySearchPlaceholder}
          aria-label={CODE_COPY.repositorySearchLabel}
        />
      </div>
    </>
  );
}

function RepositoryConnection({ state }: { state: CodeRepositoryState }) {
  if (state.status === 'unconfigured') {
    return (
      <div className={styles['checklist']}>
        <span className={styles['popoverHeading']}>{CODE_COPY.githubUnconfiguredTitle}</span>
        <span className={styles['optionCopy']}>{CODE_COPY.githubUnconfiguredCopy}</span>
      </div>
    );
  }
  if (state.status === 'linking-unavailable') {
    return (
      <div className={styles['checklist']}>
        <span className={styles['popoverHeading']}>{CODE_COPY.githubLinkingUnavailableTitle}</span>
        <span className={styles['optionCopy']}>{CODE_COPY.githubLinkingUnavailableCopy}</span>
      </div>
    );
  }
  if (state.status === 'authorization-pending') {
    return (
      <div className={styles['checklist']}>
        <span className={styles['popoverHeading']}>
          {CODE_COPY.githubAuthorizationPendingTitle}
        </span>
        <span className={styles['optionCopy']}>{CODE_COPY.githubAuthorizationPendingCopy}</span>
        <CodeGitHubAuthorizationLink
          className={styles['primaryButton']}
          label={CODE_COPY.githubAuthorizationPendingAction}
        />
      </div>
    );
  }
  if (state.status === 'reauthorization-required') {
    return (
      <div className={styles['checklist']}>
        <span className={styles['popoverHeading']}>{CODE_COPY.githubReauthorizeTitle}</span>
        <span className={styles['optionCopy']}>{CODE_COPY.githubReauthorizeCopy}</span>
        <CodeGitHubAuthorizationLink
          className={styles['primaryButton']}
          label={CODE_COPY.githubReauthorizeAction}
        />
      </div>
    );
  }
  return null;
}

function RepositoryPicker({
  draft,
  onDraftChange,
  onEntryChange,
  open,
  onOpenChange,
  trigger,
  api,
}: {
  draft: CodeDraft;
  onDraftChange: (patch: Partial<CodeDraft>) => void;
  onEntryChange: (entry: CodeRepositoryEntry) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: React.ReactNode;
  api: CloudCodeApi;
}) {
  const [url, setUrl] = useState(draft.repositoryUrl);
  const [branch, setBranch] = useState(draft.repositoryBranch);
  const [search, setSearch] = useState('');
  const [urlMode, setUrlMode] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const urlFieldId = useId();
  const branchFieldId = useId();
  const selected = draftHasRepository(draft);
  const { state, reload } = useCodeRepositories(open, search, api);
  const promoting = draft.networkAccess === 'none';
  const urlOnly =
    state.status === 'error' ||
    state.status === 'unconfigured' ||
    state.status === 'linking-unavailable';
  const showUrlFields = urlMode || urlOnly;
  const showResults =
    !urlMode && (state.status === 'idle' || state.status === 'loading' || state.status === 'ready');

  const remember = (nextUrl: string, nextBranch: string) => {
    onEntryChange({ url: nextUrl, branch: nextBranch });
  };

  const promote = () =>
    draft.networkAccess === 'none' ? { networkAccess: REPOSITORY_MINIMUM_NETWORK_ACCESS } : {};

  const apply = () => {
    const nextUrl = url.trim();
    const parsedUrl = nextUrl ? canonicalGitHubRepositoryUrl(nextUrl) : null;
    if (parsedUrl && !parsedUrl.ok) {
      setEntryError(CODE_COPY.repositoryUrlInvalid);
      return;
    }
    const parsedBranch = canonicalGitHubRepositoryBranch(branch);
    if (!parsedBranch.ok) {
      setEntryError(CODE_COPY.repositoryBranchInvalid);
      return;
    }
    setEntryError(null);
    const canonical = parsedUrl?.ok ? parsedUrl.url : '';
    remember(canonical, parsedBranch.branch ?? '');
    onDraftChange({
      repository: null,
      repositoryUrl: canonical,
      repositoryBranch: parsedBranch.branch ?? '',
      ...(canonical ? promote() : {}),
    });
    onOpenChange(false);
  };

  const choose = (repository: CloudCodeRepository) => {
    setUrl('');
    setBranch(repository.defaultBranch ?? '');
    setEntryError(null);
    remember('', repository.defaultBranch ?? '');
    onDraftChange({
      repository: { installationId: repository.installationId, fullName: repository.fullName },
      repositoryUrl: '',
      repositoryBranch: repository.defaultBranch ?? '',
      ...promote(),
    });
    onOpenChange(false);
  };

  const clear = () => {
    setUrl('');
    setBranch('');
    setEntryError(null);
    remember('', '');
    onDraftChange({ repository: null, repositoryUrl: '', repositoryBranch: '' });
    onOpenChange(false);
  };

  const close = () => {
    setUrl(draft.repositoryUrl);
    setBranch(draft.repositoryBranch);
    setEntryError(null);
    remember(draft.repositoryUrl, draft.repositoryBranch);
    onOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={POPOVER_OFFSET}
        style={{ width: POPOVER_WIDTH }}
        className="p-0"
        aria-label={CODE_COPY.repositoryChip}
      >
        <div className={styles['popover']}>
          <button
            type="button"
            className={styles['repositoryRow']}
            aria-current={!selected ? 'true' : undefined}
            onClick={clear}
          >
            <span className={styles['repositoryName']}>{CODE_COPY.repositoryClear}</span>
          </button>
          {state.status === 'no-installation' && <RepositoryFirstRun />}
          <RepositoryConnection state={state} />

          {state.status === 'error' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className={`${styles['repositoryEmpty']} min-w-0 flex-1`} role="status">
                {CODE_COPY.repositoryLoadFailed}
              </div>
              <button type="button" className={styles['secondaryButton']} onClick={reload}>
                {CODE_COPY.repositoryTryAgain}
              </button>
            </div>
          )}

          {showResults && (
            <RepositoryResults
              state={state}
              search={search}
              onSearchChange={setSearch}
              onChoose={choose}
            />
          )}

          {showUrlFields && (
            <>
              <div className={styles['formField']}>
                <label className={styles['formLabel']} htmlFor={urlFieldId}>
                  {CODE_COPY.repositoryUrlLabel}
                </label>
                <input
                  id={urlFieldId}
                  className={styles['textInput']}
                  value={url}
                  onChange={(event) => {
                    const next = event.target.value;
                    setUrl(next);
                    setEntryError(null);
                    remember(next, branch);
                  }}
                  placeholder={CODE_COPY.repositoryUrlPlaceholder}
                  maxLength={CODE_LIMITS.repositoryUrl}
                />
              </div>
              <div className={styles['formField']}>
                <label className={styles['formLabel']} htmlFor={branchFieldId}>
                  {CODE_COPY.repositoryBranchLabel}
                </label>
                <input
                  id={branchFieldId}
                  className={styles['textInput']}
                  value={branch}
                  onChange={(event) => {
                    const next = event.target.value;
                    setBranch(next);
                    setEntryError(null);
                    remember(url, next);
                  }}
                  placeholder={CODE_COPY.repositoryBranchPlaceholder}
                  maxLength={CODE_LIMITS.repositoryBranch}
                />
              </div>
              {entryError && (
                <span className={styles['formHelp']} role="alert">
                  {entryError}
                </span>
              )}
              <div className={styles['popoverActions']}>
                <button
                  type="button"
                  className={styles['primaryButton']}
                  disabled={url.trim().length === 0}
                  onClick={apply}
                >
                  {CODE_COPY.repositoryApply}
                </button>
              </div>
            </>
          )}

          {promoting && (state.status === 'ready' || showUrlFields) && (
            <span className={styles['formHelp']}>{CODE_COPY.environmentPromotedToTrusted}</span>
          )}

          {!urlOnly && (
            <button
              type="button"
              className={styles['popoverToggle']}
              onClick={() => setUrlMode((current) => !current)}
            >
              {urlMode ? CODE_COPY.repositoryUrlHide : CODE_COPY.repositoryUrlToggle}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {state.status === 'error' ? null : (
              <button
                type="button"
                className={styles['secondaryButton']}
                aria-disabled={state.status === 'loading' || undefined}
                onClick={state.status === 'loading' ? undefined : reload}
              >
                {CODE_COPY.repositoryRefresh}
              </button>
            )}
            {state.status === 'ready' && (
              <a
                className={styles['popoverToggle']}
                href={CODE_ROUTES.githubManageInstallations}
                target="_blank"
                rel="noopener noreferrer"
              >
                {CODE_COPY.repositoryManageAccess}
              </a>
            )}
            <button type="button" className={styles['popoverToggle']} onClick={close}>
              {CODE_COPY.repositoryClose}
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export interface RepositoryAccessIssue {
  message: string;
  reason: string;
}

function BranchChip({
  draft,
  onDraftChange,
  api,
  onAccessIssue,
}: {
  draft: CodeDraft;
  onDraftChange: (patch: Partial<CodeDraft>) => void;
  api: CloudCodeApi;
  onAccessIssue?: ((issue: RepositoryAccessIssue | null) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [branch, setBranch] = useState(draft.repositoryBranch);
  const [search, setSearch] = useState('');
  const fieldId = useId();
  const searchFieldId = useId();
  const listed = draft.repository !== null;
  // Read as soon as a repository is chosen, not when the list is opened, so a
  // repository GitHub will not let AGI read is said before anything is sent.
  const { state, reload } = useCodeBranches(draft.repository, listed, api);
  const accessIssue =
    state.status === 'access' ? { message: state.message, reason: state.reason } : null;
  const issueMessage = accessIssue?.message ?? null;
  const issueReason = accessIssue?.reason ?? null;
  const reportAccessIssue = useRef(onAccessIssue);
  reportAccessIssue.current = onAccessIssue;
  useEffect(() => {
    reportAccessIssue.current?.(
      issueMessage !== null && issueReason !== null
        ? { message: issueMessage, reason: issueReason }
        : null,
    );
  }, [issueMessage, issueReason]);

  useEffect(() => setBranch(draft.repositoryBranch), [draft.repositoryBranch]);

  const choose = (name: string) => {
    onDraftChange({ repositoryBranch: name });
    setSearch('');
    setOpen(false);
  };

  const apply = () => {
    const next = branch.trim();
    if (!next) return;
    choose(next);
  };

  const needle = search.trim();
  const matches =
    state.status === 'ready'
      ? state.branches.filter((candidate) =>
          candidate.name.toLowerCase().includes(needle.toLowerCase()),
        )
      : [];
  const typedIsListed = matches.some((candidate) => candidate.name === needle);
  const accessAction = state.status === 'access' ? githubAccessAction(state.reason) : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <CodePlaceItem
          icon={GitBranch}
          word={draft.repositoryBranch}
          aria-label={`${CODE_COPY.branchEdit}: ${draft.repositoryBranch}`}
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={POPOVER_OFFSET}
        style={{ width: POPOVER_WIDTH }}
        className="p-0"
        aria-label={CODE_COPY.branchEdit}
      >
        <div className={styles['popover']}>
          {listed ? (
            <>
              <div className={styles['repositoryList']} aria-label={CODE_COPY.branchListLabel}>
                {(state.status === 'loading' || state.status === 'idle') && (
                  <div className={styles['repositoryEmpty']}>
                    <Spinner size="sm" aria-label={CODE_COPY.branchLoading} />
                  </div>
                )}

                {state.status === 'error' && (
                  <div className={styles['repositoryEmpty']}>
                    <span>{CODE_COPY.branchLoadFailed}</span>
                    <button type="button" className={styles['secondaryButton']} onClick={reload}>
                      {CODE_COPY.retry}
                    </button>
                  </div>
                )}

                {state.status === 'access' && (
                  <div className={styles['repositoryEmpty']} role="alert">
                    <span>{state.message}</span>
                    {accessAction && (
                      <a
                        className={styles['primaryButton']}
                        href={accessAction.href}
                        {...(accessAction.newTab
                          ? { target: '_blank', rel: 'noopener noreferrer' }
                          : {})}
                      >
                        {accessAction.label}
                      </a>
                    )}
                    <button type="button" className={styles['secondaryButton']} onClick={reload}>
                      {CODE_COPY.retry}
                    </button>
                  </div>
                )}

                {state.status === 'ready' && matches.length === 0 && !needle && (
                  <div className={styles['repositoryEmpty']}>
                    <span>{CODE_COPY.branchNoMatches}</span>
                  </div>
                )}

                {matches.map((candidate) => (
                  <button
                    key={candidate.name}
                    type="button"
                    className={styles['repositoryRow']}
                    aria-current={candidate.name === draft.repositoryBranch ? 'true' : undefined}
                    onClick={() => choose(candidate.name)}
                  >
                    <GitBranch size={CHIP_GLYPH_SIZE} aria-hidden="true" />
                    <span className={styles['repositoryName']}>{candidate.name}</span>
                    {candidate.isProtected && (
                      <Lock
                        size={CHIP_GLYPH_SIZE}
                        className={styles['repositoryPrivate']}
                        aria-label={CODE_COPY.branchProtected}
                      />
                    )}
                  </button>
                ))}

                {needle && !typedIsListed && state.status !== 'loading' && (
                  <button
                    type="button"
                    className={styles['repositoryRow']}
                    onClick={() => choose(needle)}
                  >
                    <Plus size={CHIP_GLYPH_SIZE} aria-hidden="true" />
                    <span className={styles['repositoryName']}>
                      {`${CODE_COPY.branchUseTyped} ${needle}`}
                    </span>
                  </button>
                )}
              </div>

              {state.status === 'ready' && state.truncated && (
                <span className={styles['formHelp']}>{CODE_COPY.branchTruncated}</span>
              )}

              <div className={styles['repositorySearch']}>
                <Search size={CHIP_GLYPH_SIZE} aria-hidden="true" />
                <input
                  id={searchFieldId}
                  className={styles['repositorySearchInput']}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (isImeComposingKey(event.nativeEvent)) return;
                    if (event.key !== ENTER_KEY || !needle) return;
                    event.preventDefault();
                    choose(needle);
                  }}
                  placeholder={CODE_COPY.branchSearchPlaceholder}
                  aria-label={CODE_COPY.branchSearchLabel}
                  maxLength={CODE_LIMITS.repositoryBranch}
                />
              </div>
            </>
          ) : (
            <>
              <div className={styles['formField']}>
                <label className={styles['formLabel']} htmlFor={fieldId}>
                  {CODE_COPY.repositoryBranchLabel}
                </label>
                <input
                  id={fieldId}
                  className={styles['textInput']}
                  value={branch}
                  onChange={(event) => setBranch(event.target.value)}
                  onKeyDown={(event) => {
                    if (isImeComposingKey(event.nativeEvent)) return;
                    if (event.key !== ENTER_KEY) return;
                    event.preventDefault();
                    apply();
                  }}
                  maxLength={CODE_LIMITS.repositoryBranch}
                />
              </div>
              <div className={styles['popoverActions']}>
                <button
                  type="button"
                  className={styles['primaryButton']}
                  disabled={branch.trim().length === 0}
                  onClick={apply}
                >
                  {CODE_COPY.branchApply}
                </button>
              </div>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function LocalBranchChip({
  rootId,
  branch,
  disabled,
  onSwitched,
}: {
  rootId: string;
  branch: string;
  disabled: boolean;
  onSwitched: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [branches, setBranches] = useState<string[] | null>(null);
  const [search, setSearch] = useState('');
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchFieldId = useId();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBranches(null);
    setError(null);
    listLocalBranches(rootId)
      .then((listed) => {
        if (!cancelled) setBranches(listed?.branches ?? []);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(toUserMessage(cause, CODE_COPY.branchLoadFailed));
      });
    return () => {
      cancelled = true;
    };
  }, [open, rootId]);

  const choose = async (next: string) => {
    if (next === branch) {
      setOpen(false);
      return;
    }
    setSwitching(true);
    setError(null);
    try {
      await switchLocalBranch(rootId, next);
      onSwitched();
      setOpen(false);
    } catch (cause: unknown) {
      setError(toUserMessage(cause, CODE_COPY.branchSwitchFailed));
    } finally {
      setSwitching(false);
    }
  };

  const needle = search.trim().toLowerCase();
  const matches = (branches ?? []).filter((name) => name.toLowerCase().includes(needle));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <CodePlaceItem
          icon={GitBranch}
          word={branch}
          aria-label={`${CODE_COPY.branchEdit}: ${branch}`}
          disabled={disabled}
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={POPOVER_OFFSET}
        style={{ width: POPOVER_WIDTH }}
        className="p-0"
        aria-label={CODE_COPY.branchEdit}
      >
        <div className={styles['popover']}>
          {error !== null && (
            <span className={styles['formHelp']} role="alert">
              {error}
            </span>
          )}
          <div className={styles['repositoryList']} aria-label={CODE_COPY.branchListLabel}>
            {branches === null && error === null && (
              <div className={styles['repositoryEmpty']}>
                <Spinner size="sm" aria-label={CODE_COPY.branchLoading} />
              </div>
            )}
            {matches.map((name) => (
              <button
                key={name}
                type="button"
                className={styles['repositoryRow']}
                aria-current={name === branch ? 'true' : undefined}
                disabled={switching}
                onClick={() => void choose(name)}
              >
                <GitBranch size={CHIP_GLYPH_SIZE} aria-hidden="true" />
                <span className={styles['repositoryName']}>{name}</span>
              </button>
            ))}
          </div>
          <span className={styles['formHelp']}>{CODE_COPY.branchSwitchHelp}</span>
          <div className={styles['repositorySearch']}>
            <Search size={CHIP_GLYPH_SIZE} aria-hidden="true" />
            <input
              id={searchFieldId}
              className={styles['repositorySearchInput']}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={CODE_COPY.branchSearchLabel}
              aria-label={CODE_COPY.branchSearchLabel}
            />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RepositoryChips({
  draft,
  onDraftChange,
  onEntryChange,
  pendingUrl,
  api,
  onAccessIssue,
}: {
  draft: CodeDraft;
  onDraftChange: (patch: Partial<CodeDraft>) => void;
  onEntryChange: (entry: CodeRepositoryEntry) => void;
  pendingUrl: string;
  api: CloudCodeApi;
  onAccessIssue?: ((issue: RepositoryAccessIssue | null) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const selected = draftHasRepository(draft);

  if (!selected) {
    const pendingInvalid = pendingUrl.length > 0 && !canonicalGitHubRepositoryUrl(pendingUrl).ok;
    return (
      <RepositoryPicker
        draft={draft}
        onDraftChange={onDraftChange}
        onEntryChange={onEntryChange}
        open={open}
        onOpenChange={setOpen}
        api={api}
        trigger={
          <CodePlaceItem
            icon={Folder}
            word={pendingUrl ? cloudCodeRepositoryLabel(pendingUrl) : CODE_COPY.repositoryChip}
            {...(pendingInvalid ? { title: CODE_COPY.repositoryUrlInvalid } : {})}
          />
        }
      />
    );
  }

  return (
    <>
      <RepositoryPicker
        draft={draft}
        onDraftChange={onDraftChange}
        onEntryChange={onEntryChange}
        open={open}
        onOpenChange={setOpen}
        api={api}
        trigger={
          <CodePlaceItem
            icon={Folder}
            word={draftRepositoryLabel(draft)}
            aria-label={`${CODE_COPY.repositoryChange}: ${draftRepositoryLabel(draft)}`}
          />
        }
      />
      {draft.repositoryBranch && (
        <BranchChip
          draft={draft}
          onDraftChange={onDraftChange}
          api={api}
          onAccessIssue={onAccessIssue}
        />
      )}
    </>
  );
}

const DEVELOPER_SETTINGS_SECTION = 'local-mcp';

function AttachMenu({
  onAddImages,
  imagesDisabled,
}: {
  onAddImages?: () => void;
  imagesDisabled?: boolean;
}) {
  const localMcp = useDeveloperCapabilities().has('mcp_servers');
  const { openSettings } = useSettingsModal();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={MESSAGE_BOX_BUTTON_CLASS}
          aria-label={CODE_COPY.attachMenu}
          title={CODE_COPY.attachMenu}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        {onAddImages && (
          <DropdownMenuItem disabled={imagesDisabled} onSelect={onAddImages}>
            <ImagePlus size={CHIP_GLYPH_SIZE} aria-hidden="true" />
            <span className={styles['menuRowLabel']}>{LOCAL_CODE_COPY.addImages}</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={CODE_ROUTES.connectors}>
            <Plug size={CHIP_GLYPH_SIZE} aria-hidden="true" />
            <span className={styles['menuRowLabel']}>{CODE_COPY.addConnectors}</span>
          </Link>
        </DropdownMenuItem>
        {localMcp && (
          <DropdownMenuItem onSelect={() => openSettings(DEVELOPER_SETTINGS_SECTION)}>
            <Terminal size={CHIP_GLYPH_SIZE} aria-hidden="true" />
            <span className={styles['menuRowLabel']}>{CODE_COPY.mcpServers}</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface CodeComposerProps {
  dictationDestination: string | null;
  dictationModel: string | null;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string, repository: CodeRepositoryEntry | null, pictures?: File[]) => void;
  onSubmitInBackground?: (
    text: string,
    repository: CodeRepositoryEntry | null,
    pictures: File[],
  ) => Promise<boolean>;
  startBlockedBy?: string | undefined;
  /** The repository the draft chose is one GitHub will not let AGI read, or null once it is. */
  onRepositoryAccessIssue?: ((issue: RepositoryAccessIssue | null) => void) | undefined;
  disabled: boolean;
  busy: boolean;
  showChips: boolean;
  draft: CodeDraft;
  onDraftChange: (patch: Partial<CodeDraft>) => void;
  onOpenEmptyEnvironment: () => void;
  runtimes: CloudCodeRuntime[];
  harnessModels?: readonly HarnessModelChoice[];
  local: CodeLocalState;
  api: CloudCodeApi;
  turnRunning: boolean;
  stopping: boolean;
  onStop: () => void;
  /** The chat the box belongs to, once it has started. */
  session?: CloudCodeSession | null;
  /** The permission the agent waits on, which takes the place of the box. */
  question?: ReactNode;
  /** The person asked for the box back, so the question stands above it. */
  questionAside?: boolean;
  turnControls: boolean;
  turnMode: CloudCodeTurnMode;
  onTurnModeChange: (mode: CloudCodeTurnMode) => void;
  /** A next step to offer once a turn ends; Tab in an empty field takes it. */
  suggestion?: string | null;
}

export function CodeComposer({
  dictationDestination,
  dictationModel,
  value,
  onChange,
  onSubmit,
  onSubmitInBackground,
  startBlockedBy,
  onRepositoryAccessIssue,
  disabled,
  busy,
  showChips,
  draft,
  onDraftChange,
  onOpenEmptyEnvironment,
  runtimes,
  harnessModels,
  local,
  api,
  turnRunning,
  stopping,
  onStop,
  session = null,
  question = null,
  questionAside = false,
  turnControls,
  turnMode,
  onTurnModeChange,
  suggestion = null,
}: CodeComposerProps) {
  const capabilities = useDeveloperCapabilities(local.modelId);
  const [focused, setFocused] = useState(false);
  const [sendWaits, setSendWaits] = useState(false);
  useEffect(() => {
    if (!busy) setSendWaits(false);
  }, [busy]);
  const folder = local.folders.find((choice) => choice.rootId === draft.localRootId) ?? null;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const focusComposerAfterSend = useRef(false);
  const imagePicker = useRef<HTMLInputElement>(null);
  const repositoryEntry = useRef<CodeRepositoryEntry>({ url: '', branch: '' });
  const [pendingRepositoryUrl, setPendingRepositoryUrl] = useState('');
  const localDraft = showChips && draft.environment === 'local';
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const images = useCodeImages(
    busy
      ? LOCAL_CODE_COPY.imagesWhileStarting
      : folder === null
        ? LOCAL_CODE_COPY.imagesRequireFolder
        : null,
    setImageNotice,
  );
  const imageScope = localDraft
    ? JSON.stringify([draft.localRootId, local.modelId, local.placement])
    : null;
  const previousImageScope = useRef(imageScope);
  const { clearAll, preparing, attachments } = images;
  useLayoutEffect(() => {
    if (previousImageScope.current === imageScope) return;
    previousImageScope.current = imageScope;
    clearAll();
    setImageNotice(
      attachments.length > 0 || preparing ? LOCAL_CODE_COPY.imagesDestinationChanged : null,
    );
  }, [imageScope, clearAll, attachments.length, preparing]);
  const hasDraft = value.trim().length > 0 || (localDraft && images.attachments.length > 0);
  const maySubmit = !disabled && !startBlockedBy && !busy && !images.preparing;
  const sendable = hasDraft && maySubmit;
  const enteredRepository = () => {
    const url = repositoryEntry.current.url.trim();
    return url ? { url, branch: repositoryEntry.current.branch } : null;
  };
  const submitTask = (text: string) => {
    if (!maySubmit) return;
    const repository = enteredRepository();
    if (localDraft && images.attachments.length > 0) {
      onSubmit(text, repository, images.attachments);
    } else {
      onSubmit(text, repository);
    }
  };
  const submitInBackground = async () => {
    if (!sendable || !onSubmitInBackground) return;
    if (await onSubmitInBackground(value.trim(), enteredRepository(), images.attachments)) {
      clearAll();
    }
  };
  const cloudTurn = !showChips || draft.environment === 'cloud';
  const hasModelControl = !localDraft || local.models.length > 0 || local.setups.length > 0;
  const dictationDestinationReady = Boolean(
    cloudTurn &&
    dictationDestination &&
    dictationModel &&
    getProviderModeForModel(dictationModel) === 'ManagedGateway',
  );
  const dictationEnabled = useSettingsStore((state) => state.dictationEnabled);
  const dictationSwitchedOff = useBillingStore((state) =>
    dictationSwitchedOffReason(state.disabledFeatures),
  );
  const dictationUnavailableReason =
    dictationSwitchedOff ??
    (!dictationEnabled ? DICTATION_DISABLED_IN_SETTINGS : undefined) ??
    (!dictationDestinationReady ? CODE_COPY.dictationRequiresCloud : undefined);
  const dictationUnavailableReasonId = useId();
  const dictation = useDictation({
    scope: JSON.stringify([
      dictationDestination,
      dictationModel,
      draft.environment,
      draft.localRootId,
      draft.localModelId,
      draft.runtimeId,
      draft.harnessModelId,
    ]),
    isAvailable: () => dictationDestinationReady && !disabled && !busy,
    onInsert: (text) => onChange(value ? `${value} ${text}` : text),
    onSend: (text) => {
      const next = value ? `${value} ${text}` : text;
      onChange(next);
      if (next.trim()) submitTask(next.trim());
    },
  });
  const startDictation = dictation.start;
  const router = useGuardedRouter();
  const requestUpgrade = () => openUpgrade((href) => router.push(href));
  const [commandIndex, setCommandIndex] = useState(0);
  const [dismissedCommandQuery, setDismissedCommandQuery] = useState<string | null>(null);
  const commandQuery = cloudTurn && COMMAND_QUERY.test(value) ? value.toLowerCase() : null;
  const commandSuggestions: CommandSuggestion[] =
    commandQuery === null || commandQuery === dismissedCommandQuery
      ? []
      : CLOUD_CODE_GOAL_COMMANDS.filter((command) => command.startsWith(commandQuery)).map(
          (command) => ({
            id: command,
            command,
            description: CODE_GOAL_COMMAND_DESCRIPTIONS[command],
          }),
        );
  const commandsOpen = focused && commandSuggestions.length > 0;
  const composerShortcuts = onSubmitInBackground
    ? `${ENTER_KEY} ${SEND_AND_STAY_SHORTCUTS}`
    : ENTER_KEY;

  useEffect(() => setCommandIndex(0), [commandQuery]);

  const chooseCommand = (suggestion: CommandSuggestion) => {
    onChange(`${suggestion.command} `);
    setDismissedCommandQuery(null);
  };

  const handleCommandKey = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!commandsOpen) return false;
    const count = commandSuggestions.length;
    if (event.key === 'ArrowDown') setCommandIndex((index) => (index + 1) % count);
    else if (event.key === 'ArrowUp') setCommandIndex((index) => (index - 1 + count) % count);
    else if (event.key === ENTER_KEY || event.key === 'Tab') {
      const suggestion = commandSuggestions[commandIndex];
      if (suggestion) chooseCommand(suggestion);
    } else if (event.key === 'Escape') setDismissedCommandQuery(commandQuery);
    else return false;
    event.preventDefault();
    return true;
  };

  const effortLadder = developerEffortLadder(capabilities.has('reasoning_effort_ladder'));
  const draftReasoning = capabilities.has('reasoning_effort')
    ? {
        levels: developerEffortLevels(local.modelId, effortLadder) ?? effortLadder,
        value: local.reasoningEffort ?? local.defaultReasoningEffort ?? undefined,
        defaultLevel: local.defaultReasoningEffort,
        onChange: local.onReasoningEffortChange,
      }
    : null;

  const offeredSuggestion =
    !busy && !disabled && value.length === 0 ? suggestion?.trim() || null : null;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isImeComposingKey(event.nativeEvent)) return;
    if (handleCommandKey(event)) return;
    if (offeredSuggestion && event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      onChange(offeredSuggestion);
      return;
    }
    if (event.key === ESCAPE_KEY && turnRunning && !stopping && question === null) {
      event.preventDefault();
      onStop();
      return;
    }
    if (event.key !== ENTER_KEY || event.shiftKey) return;
    event.preventDefault();
    if (hasDraft && busy) setSendWaits(true);
    if (!sendable) return;
    if (onSubmitInBackground && (event.metaKey || event.ctrlKey)) void submitInBackground();
    else submitTask(value.trim());
  };

  const boxHidden = question !== null && !questionAside && !hasDraft;
  const boxNote = imageNotice ?? (sendWaits && busy ? CODE_COPY.runningPlaceholder : null);

  return (
    <CodeMessageBox
      testId="code-composer-area"
      start={showChips}
      stacked={value.length > 0 || images.previews.length > 0}
      question={question}
      boxHidden={boxHidden}
      boxProps={{ ...composerFocusEvents, ...(localDraft ? images.dropTarget : {}) }}
      attachments={
        <>
          {boxNote && (
            <p className="px-2 pb-2 text-[13px] leading-5 text-muted-foreground" role="status">
              {boxNote}
            </p>
          )}
          {localDraft && images.previews.length > 0 && (
            <AttachmentPreview
              previews={images.previews}
              onRemove={images.removeFile}
              onLastRemovedByKey={() => inputRef.current?.focus()}
              disableRemove={busy}
              className="px-1 pb-2 pt-0.5"
            />
          )}
        </>
      }
      dictation={
        dictation.isActive ? (
          <DictationStrip
            status={dictation.status}
            bars={dictation.bars}
            error={dictation.error}
            reducedMotion={dictation.reducedMotion}
            usageLimited={dictation.usageLimited}
            onCancel={dictation.cancel}
            onStop={dictation.stop}
            onSend={dictation.send}
            onRetry={dictation.retry}
            onUpgrade={requestUpgrade}
          />
        ) : null
      }
      field={
        <textarea
          ref={inputRef}
          className={CODE_FIELD_CLASS}
          dir="auto"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={handleKeyDown}
          onPaste={localDraft ? images.onPaste : undefined}
          placeholder={
            busy
              ? CODE_COPY.runningPlaceholder
              : (offeredSuggestion ?? CODE_COPY.composerPlaceholder)
          }
          maxLength={CODE_LIMITS.task}
          disabled={disabled}
          rows={1}
          aria-label={messageInputLabel()}
          aria-keyshortcuts={sendable && !commandsOpen ? composerShortcuts : undefined}
          data-composer-textarea
          aria-describedby={startBlockedBy}
        />
      }
      attach={
        <AttachMenu
          {...(localDraft
            ? {
                onAddImages: () => imagePicker.current?.click(),
                imagesDisabled: disabled || busy || folder === null || !images.canAddMore,
              }
            : {})}
        />
      }
      microphone={
        <>
          <button
            type="button"
            className={MESSAGE_BOX_BUTTON_CLASS}
            aria-label={CODE_COPY.startDictation}
            aria-describedby={dictationUnavailableReason ? dictationUnavailableReasonId : undefined}
            title={dictationUnavailableReason ?? CODE_COPY.startDictation}
            disabled={disabled || busy || dictationUnavailableReason !== undefined}
            onClick={startDictation}
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
          </button>
          {dictationUnavailableReason && (
            <span id={dictationUnavailableReasonId} hidden>
              {dictationUnavailableReason}
            </span>
          )}
        </>
      }
      options={
        !turnRunning &&
        hasDraft &&
        onSubmitInBackground && (
          <CodeSendMenu
            label={CODE_COPY.sendOptions}
            disabled={!sendable}
            onCloseAutoFocus={(event) => {
              if (!focusComposerAfterSend.current) return;
              focusComposerAfterSend.current = false;
              event.preventDefault();
              inputRef.current?.focus();
            }}
            choices={[
              {
                id: 'start',
                label: CODE_COPY.send,
                hint: CODE_COPY.sendHint,
                icon: ArrowUp,
                keys: keyCaps({ key: ENTER_KEY }, safePlatform.isMac()),
                onSelect: () => submitTask(value.trim()),
              },
              {
                id: 'stay',
                label: CODE_COPY.sendAndStay,
                hint: CODE_COPY.sendAndStayHint,
                icon: Clock,
                keys: keyCaps({ key: ENTER_KEY, ctrl: true, meta: true }, safePlatform.isMac()),
                keyShortcuts: SEND_AND_STAY_SHORTCUTS,
                onSelect: () => {
                  focusComposerAfterSend.current = true;
                  void submitInBackground();
                },
              },
            ]}
          />
        )
      }
      send={
        turnRunning ? (
          <SendButton
            mode="stop"
            label={stopping ? CODE_COPY.stoppingTurn : CODE_COPY.stopTurn}
            keyShortcuts={ESCAPE_KEY}
            isSending={stopping}
            disabled={stopping}
            onClick={onStop}
          />
        ) : (
          <SendButton
            mode="send"
            label={CODE_COPY.send}
            keyShortcuts={ENTER_KEY}
            hasContent={hasDraft}
            isSending={busy}
            disabled={!maySubmit}
            onClick={() => submitTask(value.trim())}
          />
        )
      }
      place={
        session ? (
          <CodeSessionPlace session={session} />
        ) : !showChips ? null : (
          <>
            {!localDraft && (
              <RepositoryChips
                draft={draft}
                onDraftChange={onDraftChange}
                onEntryChange={(entry) => {
                  repositoryEntry.current = entry;
                  setPendingRepositoryUrl(entry.url.trim());
                }}
                pendingUrl={pendingRepositoryUrl}
                api={api}
                onAccessIssue={onRepositoryAccessIssue}
              />
            )}
            <EnvironmentChip
              draft={draft}
              runtimes={runtimes}
              harnessModels={harnessModels ?? []}
              local={local}
              disabled={disabled || busy}
              onDraftChange={onDraftChange}
              onOpenEmpty={onOpenEmptyEnvironment}
            />
            {localDraft && folder && local.worktrees && (
              <PlacementChoice
                placement={local.placement}
                disabled={disabled || busy}
                onChange={local.onPlacementChange}
              />
            )}
            {localDraft && folder?.branch && (
              <LocalBranchChip
                rootId={folder.rootId}
                branch={folder.branch}
                disabled={disabled || busy}
                onSwitched={local.onBranchSwitched}
              />
            )}
            {localDraft && local.modelTrustMode !== null && (
              <RouteFact route={local.modelTrustMode} />
            )}
          </>
        )
      }
      choices={
        <>
          {hasModelControl &&
            (localDraft ? (
              <LocalModelChip
                choices={local.models}
                setups={local.setups}
                selected={local.modelId}
                unreachable={local.modelUnreachable}
                routeOf={local.routeOf}
                reasoning={draftReasoning}
                modelLocked={busy}
                onSelect={local.onModelChange}
              />
            ) : (
              <CloudModelChip />
            ))}
          {localDraft ? (
            capabilities.has('agent_mode') ? (
              <LocalTurnControls
                agentMode={local.agentMode}
                modes={DRAFT_AGENT_MODES}
                shortcut={false}
                disabled={busy}
                onModeChange={local.onAgentModeChange}
              />
            ) : (
              <span
                className="px-[var(--chat-composer-control-pad-x)] text-[13px] leading-5 text-muted-foreground"
                title={LOCAL_AGENT_MODE_HINTS[local.agentMode]}
              >
                {LOCAL_CODE_COPY.agentModeNow(DEVELOPER_AGENT_MODE_LABELS[local.agentMode])}
              </span>
            )
          ) : (
            turnControls && (
              <ComposerApprovalModeControl
                plan={{
                  on: turnMode === PLAN_TURN_MODE,
                  label: CODE_COPY.planMode,
                  hint: CODE_COPY.planModeHint,
                  onChange: (on) =>
                    onTurnModeChange(on ? PLAN_TURN_MODE : CLOUD_CODE_DEFAULT_TURN_MODE),
                }}
              />
            )
          )}
        </>
      }
    >
      <SlashCommandMenu
        show={commandsOpen}
        suggestions={commandSuggestions}
        selectedIndex={commandIndex}
        onSelect={chooseCommand}
        onHover={setCommandIndex}
      />
      {localDraft && folder !== null && (
        <input
          ref={imagePicker}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            if (files.length > 0) images.addImages(files);
          }}
        />
      )}
    </CodeMessageBox>
  );
}

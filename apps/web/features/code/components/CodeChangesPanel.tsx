'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Minimize2,
  MoreHorizontal,
  RefreshCw,
  Undo2,
  X,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Spinner,
  useConfirmAction,
} from '@agiworkforce/ui';
import {
  cloudCodePullRequestLabel,
  cloudCodeRepositoryLabel,
  type CloudCodeRuntime,
  type CloudCodeSession,
  type CloudCodeTerminalEntry,
} from '@agiworkforce/types';
import {
  CloudCodeApiError,
  type CloudCodeChanges,
  type CloudCodePullRequestStatus,
} from '@agiworkforce/cloud-contracts';
import type { CodeTurnRecord } from '@agiworkforce/cloud-contracts';
import { toUserMessage } from '@/lib/user-error-message';
import {
  CODE_COPY,
  CODE_LIMITS,
  changeStateLabel,
  continueInVsCodeHref,
  githubAccessAction,
  type GitHubAccessAction,
} from '../code-surface';
import { agentCommands, contextReading } from '../code-panel';
import { diffByPath } from '../code-diff';
import { DiffBody } from './CodeDiffFile';
import {
  AgentCommandBlock,
  ContextSection,
  EnvironmentSection,
  OutputsSection,
} from './CodeSessionSections';
import panelStyles from './CodeSessionPanel.module.css';
import { useShowTerminal } from '../use-show-terminal';
import styles from '../CloudCodePage.module.css';

const GLYPH_SIZE = 15;
const EXIT_CODE_OK = 0;

function ChangedFile({
  path,
  state,
  body,
  included,
  busy,
  onIncludedChange,
  onDiscard,
}: {
  path: string;
  state: string;
  body?: string;
  included: boolean;
  busy: boolean;
  onIncludedChange: (included: boolean) => void;
  onDiscard: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const regionId = useId();

  const label = (
    <>
      <span className={styles['fileStatus']}>{state}</span>{' '}
      <span className={styles['fileName']}>{path}</span>
    </>
  );

  return (
    <div className={styles['fileBlock']}>
      <div className={styles['fileSelectRow']}>
        <input
          type="checkbox"
          className={styles['fileCheckbox']}
          checked={included}
          disabled={busy}
          onChange={(event) => onIncludedChange(event.target.checked)}
          aria-label={`${CODE_COPY.changesIncludeFile} ${path}`}
        />
        {body ? (
          <button
            type="button"
            className={styles['fileRow']}
            aria-expanded={expanded}
            aria-controls={regionId}
            onClick={() => setExpanded((open) => !open)}
          >
            <span className={styles['activityChevron']}>
              {expanded ? (
                <ChevronDown size={GLYPH_SIZE} aria-hidden="true" />
              ) : (
                <ChevronRight size={GLYPH_SIZE} aria-hidden="true" />
              )}
            </span>
            {label}
          </button>
        ) : (
          <div className={styles['fileRow']}>{label}</div>
        )}
        <button
          type="button"
          className={styles['headerButton']}
          aria-label={`${CODE_COPY.changesDiscardFile} ${path}`}
          disabled={busy}
          onClick={onDiscard}
        >
          <Undo2 size={GLYPH_SIZE} aria-hidden="true" />
        </button>
      </div>
      {body && expanded && (
        <div id={regionId}>
          <DiffBody body={body} />
        </div>
      )}
    </div>
  );
}

export interface CodeChangesPanelProps {
  session: CloudCodeSession;
  entries: CloudCodeTerminalEntry[];
  turns: readonly CodeTurnRecord[];
  runtimes: readonly CloudCodeRuntime[];
  contextWindow: number | null;
  outputPaths: readonly string[];
  onOpenFile: (path: string) => void;
  onAddRepository?: (() => void) | undefined;
  compact?: boolean;
  canRun: boolean;
  committing: boolean;
  commitNotice: string | null;
  running: boolean;
  wide: boolean;
  changes: CloudCodeChanges | null;
  changesLoading: boolean;
  pullRequestBusy: boolean;
  onToggleWide: () => void;
  onCommit: (message: string, files: string[] | null) => void;
  onDiscard: (files: string[]) => void;
  onRunCommand: (command: string) => void;
  onRefreshChanges: () => void;
  onCreatePullRequest: () => void;
  onLoadPullRequestStatus: (sessionId: string) => Promise<CloudCodePullRequestStatus>;
  onClose: () => void;
}

const CHECKS_POLL_MS = 30_000;

const CHECKS_LABEL: Record<CloudCodePullRequestStatus['checksState'], string> = {
  passing: CODE_COPY.checksPassing,
  failing: CODE_COPY.checksFailing,
  pending: CODE_COPY.checksPending,
  none: CODE_COPY.checksNone,
};

function pullRequestOutcome(status: CloudCodePullRequestStatus): string | null {
  if (status.merged) return CODE_COPY.pullRequestMerged;
  if (status.state === 'closed') return CODE_COPY.pullRequestClosed;
  if (status.reviewState === 'approved') return CODE_COPY.reviewApproved;
  if (status.reviewState === 'changes_requested') return CODE_COPY.reviewChangesRequested;
  return null;
}

interface ChecksFailure {
  message: string;
  action: GitHubAccessAction | null;
}

/**
 * The server's own sentence for a refusal or an outage, with the GitHub access
 * fix when it names one. A rate limit or a server error has no sentence for
 * the reader, so it keeps the fixed line.
 */
function checksFailure(error: unknown): ChecksFailure {
  if (!(error instanceof CloudCodeApiError) || !checksFailureIsWritten(error.status)) {
    return { message: CODE_COPY.checksUnavailable, action: null };
  }
  return {
    message: toUserMessage(error, CODE_COPY.checksUnavailable),
    action: githubAccessAction(error.code),
  };
}

function checksFailureIsWritten(status: number): boolean {
  return status >= 400 && status !== 429 && (status < 500 || status === 503);
}

function PullRequestChecks({
  sessionId,
  load,
}: {
  sessionId: string;
  load: (sessionId: string) => Promise<CloudCodePullRequestStatus>;
}) {
  const [status, setStatus] = useState<CloudCodePullRequestStatus | null>(null);
  const [failure, setFailure] = useState<ChecksFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load(sessionId)
      .then((next) => {
        if (cancelled) return;
        setStatus(next);
        setFailure(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(checksFailure(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, load, sessionId]);

  useEffect(() => {
    if (status?.checksState !== 'pending' || status.merged || status.state === 'closed') return;
    const timer = window.setTimeout(() => setAttempt((value) => value + 1), CHECKS_POLL_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  const outcome = status ? pullRequestOutcome(status) : null;
  return (
    <div className={styles['chipRow']} aria-live="polite">
      {loading && !status ? (
        <span className={styles['formHelp']}>
          <Spinner size="sm" aria-label={CODE_COPY.checksLoading} />
        </span>
      ) : failure && !status ? (
        <>
          <span className={styles['formHelp']}>{failure.message}</span>
          {failure.action && (
            <a
              className={styles['secondaryButton']}
              href={failure.action.href}
              {...(failure.action.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              {failure.action.label}
            </a>
          )}
        </>
      ) : status ? (
        <>
          <span
            className={`${styles['chip']} ${styles['chipStatic']} ${
              status.checksState === 'failing' ? styles['chipWarning'] : ''
            }`}
          >
            {CHECKS_LABEL[status.checksState]}
          </span>
          {outcome && (
            <span className={`${styles['chip']} ${styles['chipStatic']}`}>{outcome}</span>
          )}
          {status.failedChecks.length > 0 && (
            <span className={styles['formHelp']}>{status.failedChecks.join(', ')}</span>
          )}
        </>
      ) : null}
      <button
        type="button"
        className={`${styles['chip']} ${styles['chipCompact']}`}
        onClick={() => setAttempt((value) => value + 1)}
        disabled={loading}
        aria-label={CODE_COPY.checksRefresh}
        title={CODE_COPY.checksRefresh}
      >
        <RefreshCw size={GLYPH_SIZE} aria-hidden="true" />
      </button>
    </div>
  );
}

export function CodeChangesPanel({
  session,
  entries,
  turns,
  runtimes,
  contextWindow,
  outputPaths,
  onOpenFile,
  onAddRepository,
  compact = false,
  canRun,
  committing,
  commitNotice,
  running,
  wide,
  changes,
  changesLoading,
  pullRequestBusy,
  onToggleWide,
  onCommit,
  onDiscard,
  onRunCommand,
  onRefreshChanges,
  onCreatePullRequest,
  onLoadPullRequestStatus,
  onClose,
}: CodeChangesPanelProps) {
  const [commitMessage, setCommitMessage] = useState('');
  const [command, setCommand] = useState('');
  const [terminalOpen, setTerminalOpen] = useState(false);
  useShowTerminal(true, terminalOpen, () => setTerminalOpen((current) => !current));
  const [showExitCodes, setShowExitCodes] = useState(true);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const terminalRegionId = useId();
  const commandFieldId = useId();
  const endRef = useRef<HTMLDivElement>(null);

  const terminalItems = useMemo(() => {
    const items = [
      ...entries.map((entry) => ({ kind: 'user' as const, at: entry.startedAt, entry })),
      ...agentCommands(turns).map((command) => ({
        kind: 'agent' as const,
        at: command.at,
        command,
      })),
    ];
    return items.sort((a, b) => a.at.localeCompare(b.at));
  }, [entries, turns]);
  const context = contextReading(session, contextWindow);

  const ready = session.state === 'ready';
  const hasRepository = Boolean(session.repositoryUrl);
  const vsCodeHref = hasRepository ? continueInVsCodeHref(session) : null;
  const workingBranch = changes?.workingBranch ?? session.workingBranch;
  const base = session.baseBranch ?? changes?.base ?? session.repositoryBranch;
  const closedOrArchived = session.state === 'closed' || session.archivedAt !== null;
  const committable = hasRepository && !closedOrArchived && session.state !== 'provisioning';
  const diffs = diffByPath(changes?.diff ?? '');
  const changedPaths = changes?.files.map((file) => file.path) ?? [];
  const includedPaths = changedPaths.filter((path) => !excluded.has(path));
  const choosingFiles = includedPaths.length < changedPaths.length;
  const nothingChosen = changedPaths.length > 0 && includedPaths.length === 0;

  const pullRequestBlocked = closedOrArchived
    ? CODE_COPY.pullRequestNeedsOpenSession
    : !hasRepository || !workingBranch
      ? CODE_COPY.pullRequestNeedsBranch
      : null;

  useEffect(() => {
    if (!terminalOpen) return;
    const end = endRef.current;
    if (typeof end?.scrollIntoView === 'function') end.scrollIntoView({ block: 'nearest' });
  }, [terminalItems, terminalOpen, running]);

  useEffect(() => {
    if (commitNotice) setCommitMessage('');
  }, [commitNotice]);

  useEffect(() => {
    setExcluded(new Set());
  }, [session.id]);

  const submitCommit = (event: FormEvent) => {
    event.preventDefault();
    if (!commitMessage.trim() || committing || nothingChosen) return;
    onCommit(commitMessage.trim(), choosingFiles ? includedPaths : null);
  };

  const setIncluded = (path: string, included: boolean) => {
    setExcluded((current) => {
      const next = new Set(current);
      if (included) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const requestDiscard = (path: string) => {
    confirm({
      title: CODE_COPY.changesDiscardTitle,
      description: `${CODE_COPY.changesDiscardDescription} ${path}`,
      confirmLabel: CODE_COPY.changesDiscardConfirm,
      onConfirm: () => onDiscard([path]),
    });
  };

  const submitCommand = (event: FormEvent) => {
    event.preventDefault();
    if (!command.trim() || running || !ready || !canRun) return;
    onRunCommand(command.trim());
    setCommand('');
  };

  return (
    <aside
      className={`${styles['changes']} ${wide ? styles['changesWide'] : ''} ${
        compact && !wide ? panelStyles['panelCompact'] : ''
      }`}
      aria-label={CODE_COPY.changesHeading}
    >
      <div className={styles['changesHeader']}>
        <span className={styles['changesBranch']}>
          <GitBranch size={GLYPH_SIZE} aria-hidden="true" />
          {hasRepository && workingBranch ? (
            <>
              <span>{base ?? cloudCodeRepositoryLabel(session.repositoryUrl ?? '')}</span>
              <ArrowRight size={GLYPH_SIZE} aria-hidden="true" />
              <span className={styles['changesBranchName']}>{workingBranch}</span>
            </>
          ) : (
            <span>{CODE_COPY.changesHeading}</span>
          )}
        </span>

        <div className={styles['changesActions']}>
          <button
            type="button"
            className={styles['headerButton']}
            aria-label={CODE_COPY.changesRefresh}
            disabled={changesLoading || !hasRepository}
            onClick={onRefreshChanges}
          >
            <RefreshCw size={GLYPH_SIZE} aria-hidden="true" />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={styles['headerButton']}
                aria-label={CODE_COPY.changesSettings}
              >
                <MoreHorizontal size={GLYPH_SIZE} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{CODE_COPY.changesSettings}</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                checked={terminalOpen}
                onCheckedChange={(checked) => setTerminalOpen(checked === true)}
              >
                {CODE_COPY.terminal}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={showExitCodes}
                onCheckedChange={(checked) => setShowExitCodes(checked === true)}
              >
                {CODE_COPY.showExitCodes}
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            className={styles['headerButton']}
            aria-label={wide ? CODE_COPY.changesCollapse : CODE_COPY.changesExpand}
            aria-pressed={wide}
            onClick={onToggleWide}
          >
            <Minimize2 size={GLYPH_SIZE} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles['headerButton']}
            aria-label={CODE_COPY.closeChanges}
            onClick={onClose}
          >
            <X size={GLYPH_SIZE} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles['changesBody']}>
        <div className={panelStyles['sections']}>
          <EnvironmentSection
            session={session}
            runtimes={runtimes}
            onAddRepository={onAddRepository}
          />
          <ContextSection reading={context} />
          <OutputsSection
            sessionId={session.id}
            paths={outputPaths}
            hasRepository={hasRepository}
            downloadable={session.state !== 'closed'}
            onOpenFile={onOpenFile}
          />
        </div>

        {!hasRepository && outputPaths.length === 0 && (
          <p className={styles['changesEmpty']}>{CODE_COPY.changesNoRepository}</p>
        )}

        {hasRepository && changesLoading && !changes && (
          <div className={styles['changesEmpty']}>
            <Spinner size="sm" aria-label={CODE_COPY.changesLoading} />
          </div>
        )}

        {hasRepository && changes && changes.files.length === 0 && (
          <p className={styles['changesEmpty']}>{CODE_COPY.changesNone}</p>
        )}

        {hasRepository && changes && changes.files.length > 0 && (
          <div className={styles['fileList']}>
            {changes.files.map((file) => (
              <ChangedFile
                key={file.path}
                path={file.path}
                state={changeStateLabel(file.state)}
                body={diffs.get(file.path)}
                included={!excluded.has(file.path)}
                busy={committing || !committable}
                onIncludedChange={(included) => setIncluded(file.path, included)}
                onDiscard={() => requestDiscard(file.path)}
              />
            ))}
          </div>
        )}

        {hasRepository && changes?.diffTruncated && (
          <p className={styles['formHelp']}>{CODE_COPY.changesDiffTruncated}</p>
        )}

        {committable && (
          <form className={styles['formField']} onSubmit={submitCommit}>
            <span className={styles['formLabel']}>{CODE_COPY.commitLabel}</span>
            <div className={styles['commitRow']}>
              <input
                className={styles['textInput']}
                value={commitMessage}
                onChange={(event) => setCommitMessage(event.target.value)}
                maxLength={CODE_LIMITS.commitMessage}
                disabled={committing}
                aria-label={CODE_COPY.commitLabel}
              />
              <button
                type="submit"
                className={styles['secondaryButton']}
                disabled={committing || !commitMessage.trim() || nothingChosen}
              >
                {committing && <Spinner size="sm" aria-hidden="true" />}
                {CODE_COPY.commitAction}
              </button>
            </div>
            {choosingFiles && (
              <span className={styles['formHelp']}>
                {includedPaths.length === 0
                  ? CODE_COPY.commitNoFilesChosen
                  : `${CODE_COPY.commitChosenPrefix} ${includedPaths.length} ${CODE_COPY.commitChosenOf} ${changedPaths.length} ${CODE_COPY.commitChosenSuffix}`}
              </span>
            )}
            {commitNotice && <span className={styles['formHelp']}>{commitNotice}</span>}
          </form>
        )}

        {!closedOrArchived && (
          <p className={styles['formHelp']}>
            {hasRepository ? CODE_COPY.keepByPushing : CODE_COPY.keepByDownloading}
          </p>
        )}

        {hasRepository && (
          <div className={styles['pullRequestBlock']}>
            {session.pullRequestUrl ? (
              <a
                className={`${styles['chip']} ${styles['chipSet']}`}
                href={session.pullRequestUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={GLYPH_SIZE} aria-hidden="true" />
                <span>{cloudCodePullRequestLabel(session)}</span>
              </a>
            ) : null}
            {session.pullRequestUrl ? (
              <PullRequestChecks sessionId={session.id} load={onLoadPullRequestStatus} />
            ) : (
              <>
                <button
                  type="button"
                  className={styles['secondaryButton']}
                  disabled={pullRequestBlocked !== null || pullRequestBusy}
                  onClick={onCreatePullRequest}
                >
                  {pullRequestBusy && <Spinner size="sm" aria-hidden="true" />}
                  {pullRequestBusy ? CODE_COPY.creatingPullRequest : CODE_COPY.createPullRequest}
                </button>
                {pullRequestBlocked && (
                  <span className={styles['formHelp']}>{pullRequestBlocked}</span>
                )}
              </>
            )}
          </div>
        )}

        {vsCodeHref && (
          <div className={styles['pullRequestBlock']}>
            <a className={styles['secondaryButton']} href={vsCodeHref}>
              <ArrowRight size={GLYPH_SIZE} aria-hidden="true" />
              <span>{CODE_COPY.continueInVsCode}</span>
            </a>
            <span className={styles['formHelp']}>{CODE_COPY.continueInVsCodeHelp}</span>
          </div>
        )}

        <div className={styles['terminalBlock']}>
          <button
            type="button"
            className={styles['activityRow']}
            aria-expanded={terminalOpen}
            aria-controls={terminalRegionId}
            onClick={() => setTerminalOpen((open) => !open)}
          >
            <span className={styles['activityChevron']}>
              {terminalOpen ? (
                <ChevronDown size={GLYPH_SIZE} aria-hidden="true" />
              ) : (
                <ChevronRight size={GLYPH_SIZE} aria-hidden="true" />
              )}
            </span>
            <span>{CODE_COPY.terminal}</span>
            {terminalItems.length > 0 && (
              <span className={panelStyles['contextHint']}>{terminalItems.length}</span>
            )}
          </button>

          {terminalOpen && (
            <div id={terminalRegionId} className={styles['terminalBlock']}>
              <div className={styles['terminal']} aria-live="polite">
                {terminalItems.length === 0 && (
                  <p className={styles['terminalEmpty']}>{CODE_COPY.terminalEmpty}</p>
                )}
                {terminalItems.map((item) =>
                  item.kind === 'agent' ? (
                    <div key={item.command.id} className={styles['terminalEntry']}>
                      <AgentCommandBlock command={item.command} />
                    </div>
                  ) : (
                    <div key={item.entry.id} className={styles['terminalEntry']}>
                      <div className={styles['terminalCommand']}>
                        <span className={styles['terminalPrompt']}>$ </span>
                        {item.entry.command}
                      </div>
                      {item.entry.stdout && (
                        <pre className={styles['terminalOutput']}>{item.entry.stdout}</pre>
                      )}
                      {item.entry.stderr && (
                        <pre className={`${styles['terminalOutput']} ${styles['terminalError']}`}>
                          {item.entry.stderr}
                        </pre>
                      )}
                      {showExitCodes && (
                        <div
                          className={`${styles['terminalExit']} ${
                            item.entry.exitCode === EXIT_CODE_OK ? '' : styles['terminalError']
                          }`}
                        >
                          {`exit ${item.entry.exitCode}`}
                        </div>
                      )}
                    </div>
                  ),
                )}
                <div ref={endRef} />
              </div>

              <form className={styles['formField']} onSubmit={submitCommand}>
                <label className={styles['formLabel']} htmlFor={commandFieldId}>
                  {CODE_COPY.commandLabel}
                </label>
                <div className={styles['commitRow']}>
                  <input
                    id={commandFieldId}
                    className={styles['textInput']}
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    placeholder={CODE_COPY.commandPlaceholder}
                    maxLength={CODE_LIMITS.command}
                    disabled={!canRun || running || !ready}
                  />
                  <button
                    type="submit"
                    className={styles['secondaryButton']}
                    disabled={!canRun || running || !ready || !command.trim()}
                  >
                    {running ? <Spinner size="sm" aria-hidden="true" /> : CODE_COPY.commandRun}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
      {confirmDialog}
    </aside>
  );
}

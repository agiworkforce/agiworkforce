'use client';

import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Folder,
  GitBranch,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  SlidersHorizontal,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
  useConfirmAction,
} from '@agiworkforce/ui';
import type {
  DeveloperMcpServerAwaitingApproval,
  LocalDeveloperSession,
  DeveloperSessionGroup,
} from '@agiworkforce/local-runtime-contract';
import { modelMaker } from '../code-models';
import {
  compactAge,
  localRail,
  railStateWaits,
  railTone,
  type LocalRailRow,
  type RailTone,
} from '../code-rail-model';
import {
  LOCAL_CODE_COPY,
  localArchiveSessionConsequence,
  localMcpServerKey,
  localModelLabel,
  localSessionIsArchived,
  localSessionOriginLabel,
  newSessionLabel,
  type LocalSessionMarker,
} from '../local-code';
import { MakerMark } from './CodeModelPanel';
import { NeedsYouRows } from './CodeRailNeedsYou';
import { CodeRailRow } from './CodeRailRow';
import frame from '../CloudCodePage.module.css';
import styles from './CodeRail.module.css';
import { LocalSessionTitleInput } from './LocalSessionTitleInput';

const ACTION_GLYPH_SIZE = 16;
const GROUP_GLYPH_SIZE = 14;
const MODEL_MARK_SIZE = 13;

export interface LocalSessionsSectionProps {
  groups: DeveloperSessionGroup[];
  loading: boolean;
  adding: boolean;
  error: string | null;
  unavailable: string | null;
  selectedId: string | null;
  activity: Record<string, LocalSessionMarker | null>;
  onSelect: (session: LocalDeveloperSession) => void;
  onNewSession: (rootId: string) => void;
  onAddFolder: () => void;
  onAddRepository: () => void;
  /** The folder whose permission prompt is up, by root id. */
  allowing: string | null;
  /** Why a folder still lists no sessions after the user was asked, by root id. */
  allowRefusals: Record<string, string>;
  onAllowSessions: (rootId: string) => void;
  onReviewCommandAccess: () => void;
  /** The server whose review dialog is up, by `localMcpServerKey`. */
  reviewingMcp: string | null;
  /** Why a server is still waiting after a review, by `localMcpServerKey`. */
  mcpRefusals: Record<string, string>;
  onReviewMcpServer: (rootId: string, server: DeveloperMcpServerAwaitingApproval) => void;
  showArchived?: boolean;
  onToggleArchived?: () => void;
  sessionActions?: { rename: boolean; unarchive: boolean; pin: boolean };
  actionError?: string | null;
  selectedHasUnsavedEdits?: boolean;
  onRename?: (session: LocalDeveloperSession, title: string) => Promise<string | null>;
  onSetArchived?: (session: LocalDeveloperSession, archived: boolean) => Promise<boolean>;
  onSetPinned?: (session: LocalDeveloperSession, pinned: boolean) => void;
}

const MENU_GLYPH_SIZE = 14;
const NO_ACTIONS = { rename: false, unarchive: false, pin: false };

function SessionMenu({
  session,
  actions,
  triggerRef,
  archiveBlocked,
  onRename,
  onSetArchived,
  onSetPinned,
}: {
  session: LocalDeveloperSession;
  actions: { rename: boolean; unarchive: boolean; pin: boolean };
  triggerRef: (sessionId: string, button: HTMLButtonElement | null) => void;
  archiveBlocked: boolean;
  onRename?: ((session: LocalDeveloperSession) => void) | undefined;
  onSetArchived?: ((session: LocalDeveloperSession, archived: boolean) => void) | undefined;
  onSetPinned?: ((session: LocalDeveloperSession, pinned: boolean) => void) | undefined;
}) {
  const archived = localSessionIsArchived(session);
  const canArchive = onSetArchived !== undefined && (!archived || actions.unarchive);
  const canPin = onSetPinned !== undefined && actions.pin && !archived;
  const canRename = onRename !== undefined && actions.rename;
  if (!canArchive && !canPin && !canRename) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          ref={(button) => triggerRef(session.id, button)}
          type="button"
          className={`${styles['iconButton']} ${styles['menuButton']}`}
          aria-label={LOCAL_CODE_COPY.sessionActions(session.title)}
        >
          <MoreHorizontal size={MENU_GLYPH_SIZE} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {canPin && (
          <DropdownMenuItem onSelect={() => onSetPinned?.(session, session.pinned !== true)}>
            {session.pinned ? (
              <PinOff size={MENU_GLYPH_SIZE} aria-hidden="true" />
            ) : (
              <Pin size={MENU_GLYPH_SIZE} aria-hidden="true" />
            )}
            {session.pinned ? LOCAL_CODE_COPY.unpinSession : LOCAL_CODE_COPY.pinSession}
          </DropdownMenuItem>
        )}
        {canRename && (
          <DropdownMenuItem onSelect={() => onRename?.(session)}>
            <Pencil size={MENU_GLYPH_SIZE} aria-hidden="true" />
            {LOCAL_CODE_COPY.renameSession}
          </DropdownMenuItem>
        )}
        {canArchive && (
          <DropdownMenuItem
            disabled={!archived && archiveBlocked}
            aria-description={
              !archived && archiveBlocked ? LOCAL_CODE_COPY.archiveSessionWhileRunning : undefined
            }
            onSelect={() => onSetArchived?.(session, !archived)}
          >
            {archived ? (
              <ArchiveRestore size={MENU_GLYPH_SIZE} aria-hidden="true" />
            ) : (
              <Archive size={MENU_GLYPH_SIZE} aria-hidden="true" />
            )}
            {archived ? LOCAL_CODE_COPY.restoreSession : LOCAL_CODE_COPY.archiveSession}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What one folder or worktree has to say before its sessions: git, access and servers that wait. */
function FolderNotices({
  group,
  allowing,
  allowRefusal,
  onAllowSessions,
  onReviewCommandAccess,
  reviewingMcp,
  mcpRefusals,
  onReviewMcpServer,
}: Pick<
  LocalSessionsSectionProps,
  | 'allowing'
  | 'onAllowSessions'
  | 'onReviewCommandAccess'
  | 'reviewingMcp'
  | 'mcpRefusals'
  | 'onReviewMcpServer'
> & { group: DeveloperSessionGroup; allowRefusal: string | undefined }) {
  const refused = group.commandAccessRefused || allowRefusal === LOCAL_CODE_COPY.sessionsRefused;
  return (
    <>
      {group.gitUnavailableReason && (
        <p className={styles['note']}>{LOCAL_CODE_COPY.gitOff(group.gitUnavailableReason)}</p>
      )}
      {group.worktreesUnavailable && (
        <p className={styles['note']} role="alert">
          {group.worktreesUnavailable}
        </p>
      )}
      {group.unavailable && <p className={styles['note']}>{group.unavailable.message}</p>}

      {group.sessionsWithheld && (
        <>
          {allowRefusal !== undefined && (
            <p className={styles['note']} role="alert">
              {allowRefusal}
            </p>
          )}
          <button
            type="button"
            className={styles['action']}
            disabled={!refused && allowing !== null}
            onClick={() => (refused ? onReviewCommandAccess() : onAllowSessions(group.rootId))}
          >
            <span className={styles['actionLabel']}>
              {refused
                ? LOCAL_CODE_COPY.reviewCommandAccess
                : allowing === group.rootId
                  ? LOCAL_CODE_COPY.allowingSessions
                  : LOCAL_CODE_COPY.allowSessions}
            </span>
          </button>
        </>
      )}

      {group.mcpAwaitingApproval?.map((server) => {
        const key = localMcpServerKey(group.rootId, server);
        return (
          <div key={key}>
            <p className={styles['note']}>{LOCAL_CODE_COPY.mcpAwaitingApproval(server.name)}</p>
            {mcpRefusals[key] !== undefined && (
              <p className={styles['note']} role="alert">
                {mcpRefusals[key]}
              </p>
            )}
            <button
              type="button"
              className={styles['action']}
              disabled={reviewingMcp !== null}
              onClick={() => onReviewMcpServer(group.rootId, server)}
            >
              <span className={styles['actionLabel']}>
                {reviewingMcp === key
                  ? LOCAL_CODE_COPY.reviewingMcpServer
                  : LOCAL_CODE_COPY.reviewMcpServer(server.name)}
              </span>
            </button>
          </div>
        );
      })}
    </>
  );
}

interface LocalRowProps {
  row: LocalRailRow;
  selected: boolean;
  age: string;
  tone: RailTone;
  canRename: boolean;
  canUnarchive: boolean;
  canPin: boolean;
  onSelect: (session: LocalDeveloperSession) => void;
  triggerRef: (sessionId: string, button: HTMLButtonElement | null) => void;
  onRename?: ((session: LocalDeveloperSession) => void) | undefined;
  onSetArchived?: ((session: LocalDeveloperSession, archived: boolean) => void) | undefined;
  onSetPinned?: ((session: LocalDeveloperSession, pinned: boolean) => void) | undefined;
}

const LocalRow = memo(function LocalRow({
  row: { session, state, folder, branch },
  selected,
  age,
  tone,
  canRename,
  canUnarchive,
  canPin,
  onSelect,
  triggerRef,
  onRename,
  onSetArchived,
  onSetPinned,
}: LocalRowProps) {
  const waits = railStateWaits(state);
  const model = localModelLabel(session.model);
  const archived = localSessionIsArchived(session);
  return (
    <CodeRailRow
      title={session.title}
      hint={[localSessionOriginLabel(session), folder, branch].filter(Boolean).join(' · ')}
      state={state}
      updatedAt={session.updatedAt}
      age={age}
      tone={tone}
      selected={selected}
      pinned={session.pinned === true && !archived}
      archived={archived}
      place={waits ? folder : branch}
      placeIsCode={!waits}
      model={
        model === null || session.model === null
          ? null
          : {
              label: model,
              mark: <MakerMark maker={modelMaker(session.model).maker} size={MODEL_MARK_SIZE} />,
            }
      }
      onSelect={() => onSelect(session)}
      menu={
        <SessionMenu
          session={session}
          actions={{ rename: canRename, unarchive: canUnarchive, pin: canPin }}
          archiveBlocked={state === 'running' || waits}
          triggerRef={triggerRef}
          onRename={onRename}
          onSetArchived={onSetArchived}
          onSetPinned={onSetPinned}
        />
      }
    />
  );
});

export function LocalSessionsSection({
  groups,
  loading,
  adding,
  error,
  unavailable,
  selectedId,
  activity,
  onSelect,
  onNewSession,
  onAddFolder,
  onAddRepository,
  allowing,
  allowRefusals,
  onAllowSessions,
  onReviewCommandAccess,
  reviewingMcp,
  mcpRefusals,
  onReviewMcpServer,
  showArchived = false,
  onToggleArchived,
  sessionActions = NO_ACTIONS,
  actionError = null,
  selectedHasUnsavedEdits = false,
  onRename,
  onSetArchived,
  onSetPinned,
}: LocalSessionsSectionProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const actionButtons = useRef(new Map<string, HTMLButtonElement>());
  const restoreActionFocus = useRef<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const listOptions = useRef<HTMLButtonElement>(null);
  const { confirm, dialog } = useConfirmAction();
  useLayoutEffect(() => {
    if (renaming === null && restoreActionFocus.current !== null) {
      actionButtons.current.get(restoreActionFocus.current)?.focus();
      restoreActionFocus.current = null;
    }
  }, [renaming]);
  const noFolders = !loading && unavailable === null && groups.length === 0;
  const { waiting, folders } = useMemo(() => localRail(groups, activity), [groups, activity]);

  const changeArchive = (session: LocalDeveloperSession, archived: boolean) => {
    if (!onSetArchived) return;
    if (!archived) {
      void onSetArchived(session, false);
      return;
    }
    let archivedSuccessfully = false;
    const description = localArchiveSessionConsequence(
      session.title,
      session.id,
      sessionActions.unarchive,
    );
    confirm({
      title: LOCAL_CODE_COPY.archiveSessionTitle,
      description:
        session.id === selectedId && selectedHasUnsavedEdits
          ? `${description} ${LOCAL_CODE_COPY.discardLocalEditsDescription}`
          : description,
      confirmLabel: LOCAL_CODE_COPY.archiveSessionConfirm,
      destructive: false,
      onConfirm: async () => {
        archivedSuccessfully = await onSetArchived(session, true);
      },
      getRestoreTarget: () => {
        if (archivedSuccessfully && !showArchived) return listOptions.current ?? section.current;
        return actionButtons.current.get(session.id) ?? listOptions.current ?? section.current;
      },
    });
  };

  const latest = useRef({ onSelect, onSetPinned, changeArchive });
  latest.current = { onSelect, onSetPinned, changeArchive };
  const select = useCallback(
    (session: LocalDeveloperSession) => latest.current.onSelect(session),
    [],
  );
  const setPinned = useCallback(
    (session: LocalDeveloperSession, pinned: boolean) =>
      latest.current.onSetPinned?.(session, pinned),
    [],
  );
  const setArchived = useCallback(
    (session: LocalDeveloperSession, archived: boolean) =>
      latest.current.changeArchive(session, archived),
    [],
  );
  const startRenaming = useCallback(
    (session: LocalDeveloperSession) => setRenaming(session.id),
    [],
  );
  const keepTrigger = useCallback((sessionId: string, button: HTMLButtonElement | null) => {
    if (button) actionButtons.current.set(sessionId, button);
    else actionButtons.current.delete(sessionId);
  }, []);

  const now = Date.now();
  const sessionRow = (row: LocalRailRow) => {
    const { session } = row;
    if (renaming === session.id && onRename) {
      return (
        <LocalSessionTitleInput
          key={session.id}
          title={session.title}
          formClassName={styles['note']}
          inputClassName={frame['textInput']}
          onFinish={(restoreFocus) => {
            restoreActionFocus.current = restoreFocus ? session.id : null;
            setRenaming(null);
          }}
          onSave={(title) => onRename(session, title)}
        />
      );
    }
    return (
      <LocalRow
        key={session.id}
        row={row}
        selected={selectedId === session.id}
        age={compactAge(session.updatedAt, now)}
        tone={railTone(row.state, session.updatedAt, now)}
        canRename={sessionActions.rename}
        canUnarchive={sessionActions.unarchive}
        canPin={sessionActions.pin}
        onSelect={select}
        triggerRef={keepTrigger}
        onRename={onRename ? startRenaming : undefined}
        onSetArchived={onSetArchived ? setArchived : undefined}
        onSetPinned={onSetPinned ? setPinned : undefined}
      />
    );
  };

  const addActions = [
    { label: LOCAL_CODE_COPY.addFolder, glyph: Folder, onChoose: onAddFolder },
    { label: LOCAL_CODE_COPY.addRepository, glyph: GitBranch, onChoose: onAddRepository },
  ];
  const shownWaiting = unavailable === null ? waiting : [];

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label={LOCAL_CODE_COPY.heading}
      data-testid="local-code-section"
      className={styles['section']}
    >
      <NeedsYouRows count={shownWaiting.length}>{shownWaiting.map(sessionRow)}</NeedsYouRows>

      <div className={styles['heading']}>
        <h3 className="contents">
          <span className={styles['headingText']}>{LOCAL_CODE_COPY.heading}</span>
        </h3>
        <span className={styles['tools']}>
          {onToggleArchived && sessionActions.unarchive && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  ref={listOptions}
                  type="button"
                  className={`${styles['iconButton']} ${showArchived ? styles['iconButtonSet'] : ''}`}
                  aria-label={LOCAL_CODE_COPY.sessionListOptions}
                  title={LOCAL_CODE_COPY.sessionListOptions}
                >
                  <SlidersHorizontal size={GROUP_GLYPH_SIZE} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuCheckboxItem
                  checked={showArchived}
                  onCheckedChange={() => onToggleArchived()}
                >
                  {LOCAL_CODE_COPY.showArchived}
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={styles['iconButton']}
                disabled={adding}
                aria-label={LOCAL_CODE_COPY.addSource}
                title={LOCAL_CODE_COPY.addSource}
              >
                <Plus size={GROUP_GLYPH_SIZE} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {addActions.map(({ label, glyph: Glyph, onChoose }) => (
                <DropdownMenuItem key={label} onSelect={onChoose}>
                  <Glyph size={MENU_GLYPH_SIZE} aria-hidden="true" />
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </div>

      {actionError !== null && (
        <p className={styles['note']} role="alert">
          {actionError}
        </p>
      )}

      {loading && (
        <div className={styles['note']}>
          <Spinner size="sm" aria-label={LOCAL_CODE_COPY.loading} />
        </div>
      )}

      {adding && (
        <p className={styles['note']} role="status">
          {LOCAL_CODE_COPY.addingFolder}
        </p>
      )}

      {error !== null && (
        <p className={styles['note']} role="alert">
          {error}
        </p>
      )}

      {unavailable !== null && <p className={styles['note']}>{unavailable}</p>}

      {unavailable === null && groups.some((group) => group.sessionsWithheld) && (
        <p className={styles['note']}>{LOCAL_CODE_COPY.sessionsWithheld}</p>
      )}

      {unavailable === null &&
        folders.map((folder) => (
          <div key={folder.rootId} role="group" aria-label={folder.name}>
            <div className={styles['folder']}>
              <Folder size={GROUP_GLYPH_SIZE} aria-hidden="true" />
              <span className={styles['headingText']}>{folder.name}</span>
              {folder.startsSessions && (
                <span className={styles['tools']}>
                  <button
                    type="button"
                    className={styles['iconButton']}
                    aria-label={newSessionLabel(folder.name)}
                    title={newSessionLabel(folder.name)}
                    onClick={() => onNewSession(folder.rootId)}
                  >
                    <Plus size={GROUP_GLYPH_SIZE} aria-hidden="true" />
                  </button>
                </span>
              )}
            </div>

            {folder.groups.map((group) => (
              <FolderNotices
                key={group.rootId}
                group={group}
                allowing={allowing}
                allowRefusal={allowRefusals[group.rootId]}
                onAllowSessions={onAllowSessions}
                onReviewCommandAccess={onReviewCommandAccess}
                reviewingMcp={reviewingMcp}
                mcpRefusals={mcpRefusals}
                onReviewMcpServer={onReviewMcpServer}
              />
            ))}

            {folder.rows.map(sessionRow)}
          </div>
        ))}

      {noFolders && (
        <>
          <p className={styles['note']}>{LOCAL_CODE_COPY.emptyNoFolders}</p>
          {addActions.map(({ label, glyph: Glyph, onChoose }) => (
            <button
              key={label}
              type="button"
              className={styles['action']}
              disabled={adding}
              onClick={onChoose}
            >
              <Glyph size={ACTION_GLYPH_SIZE} aria-hidden="true" />
              <span className={styles['actionLabel']}>{label}</span>
            </button>
          ))}
        </>
      )}
      {dialog}
    </section>
  );
}

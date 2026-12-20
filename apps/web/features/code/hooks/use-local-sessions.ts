'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DesktopRuntimeError,
  approvedRootId,
  type DeveloperMcpServerAwaitingApproval,
  type DeveloperRuntimeModels,
  type LocalDeveloperSession,
  type DeveloperSessionGroup,
  type WorkspaceRoot,
  type WorkspaceRootKind,
} from '@agiworkforce/local-runtime-contract';
import type { WorktreeCleanupFailure } from '@agiworkforce/types/protocol';
import {
  allowDeveloperSessions,
  archiveDeveloperThread,
  isDesktopHost,
  listDeveloperModels,
  listDeveloperSessions,
  onDeveloperSessionEvent,
  onWorkspaceChanged,
  pinDeveloperThread,
  pickWorkspaceRoot,
  readDeveloperRuntimeStatus,
  renameDeveloperThread,
  reviewDeveloperMcpServer,
  startDeveloperSession,
  unarchiveDeveloperThread,
  useDesktopHost,
  useDeveloperCapabilities,
} from '@/features/desktop-host';
import { toUserMessage } from '@/lib/user-error-message';
import {
  LOCAL_CLI_PROGRAM,
  LOCAL_CODE_COPY,
  localCliProgram,
  localCloudModelsPlanLine,
  localFolderGroups,
  localMcpServerKey,
  localPlacementRequest,
  localRuntimeFailureMessage,
  nextSessionMarker,
  planStartingModelId,
  sharedUnavailableLine,
  withPlanModelVerdicts,
  type LocalPlacement,
  type LocalSessionMarker,
} from '../local-code';

export interface LocalSessionsState {
  supported: boolean;
  /** The shell can start a session in a new worktree; an older one only in the folder. */
  worktrees: boolean;
  terminalPty: boolean;
  groups: DeveloperSessionGroup[];
  loading: boolean;
  /**
   * The first complete answer is in: the list was read (or failed) from the
   * shell, or there is no shell. Until then an empty `groups` means "not read
   * yet", not "no such session"; on a cold load the first render is the
   * server's, with no host and `loading` already false.
   */
  settled: boolean;
  adding: boolean;
  error: string | null;
  unavailable: string | null;
  refresh: () => void;
  addFolder: (kind?: WorkspaceRootKind) => Promise<WorkspaceRoot | null>;
  /** The folder whose permission prompt is up, by root id. */
  allowing: string | null;
  /** Why a folder still lists no sessions after the user was asked, by root id. */
  allowRefusals: Record<string, string>;
  /** Ask to let the agent run in a folder whose sessions were withheld, then reload. */
  allowSessions: (rootId: string) => Promise<void>;
  /** The server whose review dialog is up, by `localMcpServerKey`. */
  reviewingMcp: string | null;
  /** Why a server is still waiting after a review, by `localMcpServerKey`. */
  mcpRefusals: Record<string, string>;
  /** Open the shell's dialog for a project MCP server that waits for approval, then reload. */
  reviewMcpServer: (rootId: string, server: DeveloperMcpServerAwaitingApproval) => Promise<void>;
  startSession: (
    rootId: string,
    model?: string,
    placement?: LocalPlacement,
    onFailure?: (message: string) => void,
  ) => Promise<LocalDeveloperSession | null>;
  /** The folder's models with the account's plan applied. */
  modelsFor: (rootId: string) => DeveloperRuntimeModels | null;
  /** The folder's models are the last ones read: the latest read of them failed. */
  modelsStale: (rootId: string) => boolean;
  /** The CLI as a terminal on this computer names it, for a command the page offers to copy. */
  cliProgram: string;
  /** What each session's turn is doing now, by thread id, as the runtime reported it. */
  activity: Record<string, LocalSessionMarker | null>;
  /** Older worktrees the CLI could not archive when it made a session's, by thread id. */
  cleanupFailures: Record<string, WorktreeCleanupFailure[]>;
  dismissCleanupFailures: (threadId: string) => void;
  /** Archived sessions are listed beside the others. */
  showArchived: boolean;
  setShowArchived: (show: boolean) => void;
  /** What the CLI here can do to a listed session. */
  sessionActions: { rename: boolean; unarchive: boolean; pin: boolean };
  /** Why the last pin, archive or restore failed. */
  actionError: string | null;
  renameSession: (
    session: LocalDeveloperSession,
    title: string,
  ) => Promise<{ renamed: LocalDeveloperSession } | { error: string }>;
  setSessionArchived: (session: LocalDeveloperSession, archived: boolean) => Promise<boolean>;
  setSessionPinned: (session: LocalDeveloperSession, pinned: boolean) => Promise<void>;
}

/**
 * The coding sessions the CLI has recorded for every folder this Mac has
 * opened to AGI. Absent in a browser, where there is no host to ask. The
 * account's plan, once known, decides which of the account's models a folder
 * offers, so every caller reads the same verdicts.
 */
export function useLocalSessions(planTier: string | null = null): LocalSessionsState {
  const host = useDesktopHost();
  const supported = host !== null;
  const [models, setModels] = useState<Record<string, DeveloperRuntimeModels>>({});
  const [staleModelRoots, setStaleModelRoots] = useState<ReadonlySet<string>>(new Set());
  const capabilities = useDeveloperCapabilities(models);
  const worktrees = capabilities.has('worktrees');
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [groups, setGroups] = useState<DeveloperSessionGroup[]>([]);
  const [loading, setLoading] = useState(supported);
  const [settled, setSettled] = useState(false);
  const [adding, setAdding] = useState(false);
  const [allowing, setAllowing] = useState<string | null>(null);
  const allowRequest = useRef(false);
  const [allowRefusals, setAllowRefusals] = useState<Record<string, string>>({});
  const [reviewingMcp, setReviewingMcp] = useState<string | null>(null);
  const [mcpRefusals, setMcpRefusals] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [modelsReadKey, setModelsReadKey] = useState(0);
  const [activity, setActivity] = useState<Record<string, LocalSessionMarker | null>>({});
  const [cleanupFailures, setCleanupFailures] = useState<Record<string, WorktreeCleanupFailure[]>>(
    {},
  );
  const [cliProgram, setCliProgram] = useState(LOCAL_CLI_PROGRAM);
  const groupsRef = useRef<DeveloperSessionGroup[]>([]);

  groupsRef.current = groups;

  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    if (!supported) {
      setLoading(false);
      if (!isDesktopHost()) setSettled(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    listDeveloperSessions(showArchived ? { includeArchived: true } : {})
      .then((list) => {
        if (cancelled) return;
        setGroups(list.groups);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(toUserMessage(cause, LOCAL_CODE_COPY.readFailed));
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [supported, reloadKey, showArchived]);

  useEffect(() => {
    if (!supported) return;
    return onWorkspaceChanged(refresh);
  }, [supported, refresh]);

  useEffect(
    () =>
      host?.onRuntimeEvent?.((event) => {
        if (event.kind !== 'permission-changed' || event.capability !== 'shell.execute') return;
        const group = groupsRef.current.find((entry) => entry.path === event.scope.target);
        if (group) setAllowRefusals(({ [group.rootId]: _cleared, ...rest }) => rest);
        refresh();
      }),
    [host, refresh],
  );

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    readDeveloperRuntimeStatus()
      .then((status) => {
        if (!cancelled) setCliProgram(localCliProgram(status));
      })
      .catch(() => {
        if (!cancelled) setCliProgram(LOCAL_CLI_PROGRAM);
      });
    return () => {
      cancelled = true;
    };
  }, [supported, reloadKey]);

  useEffect(() => {
    if (!supported) return;
    return onDeveloperSessionEvent((rootId, event) => {
      if (event.type === 'runtime-stopped') {
        setActivity((current) => {
          const next = { ...current };
          for (const group of groupsRef.current) {
            if (group.rootId !== rootId) continue;
            for (const session of group.sessions) {
              const marker = current[session.id];
              if (marker === 'running' || marker === 'needs-approval' || marker === 'needs-input') {
                next[session.id] = 'failed';
              }
            }
          }
          return next;
        });
        return;
      }
      setActivity((current) => {
        const marker = nextSessionMarker(current[event.threadId] ?? null, event);
        return marker === undefined ? current : { ...current, [event.threadId]: marker };
      });
      if (event.type === 'turn-finished') refresh();
    });
  }, [supported, refresh]);

  useEffect(() => {
    const pending = localFolderGroups(groups).filter(
      (group) => group.unavailable === undefined && group.sessionsWithheld !== true,
    );
    if (pending.length === 0) return;
    let cancelled = false;

    const read = (refresh: boolean) => {
      void Promise.all(
        pending.map(async (group) => {
          try {
            return {
              rootId: group.rootId,
              read: await listDeveloperModels(group.rootId, refresh ? { refresh: true } : {}),
            };
          } catch {
            return { rootId: group.rootId, read: null };
          }
        }),
      ).then((entries) => {
        if (cancelled) return;
        // A folder whose read failed keeps the models last read for it, marked
        // stale, rather than losing its chooser to one failed refresh.
        const listed = new Set(groups.map((group) => group.rootId));
        setModels((current) => {
          const next: Record<string, DeveloperRuntimeModels> = {};
          for (const [rootId, known] of Object.entries(current)) {
            if (listed.has(rootId)) next[rootId] = known;
          }
          for (const entry of entries) {
            if (entry.read !== null) next[entry.rootId] = entry.read;
          }
          return next;
        });
        setStaleModelRoots(
          new Set(entries.filter((entry) => entry.read === null).map((entry) => entry.rootId)),
        );
      });
    };

    read(false);
    const onFocus = () => read(true);
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
    };
  }, [groups, modelsReadKey]);

  const addFolder = useCallback(
    async (kind: WorkspaceRootKind = 'folder') => {
      setAdding(true);
      setError(null);
      try {
        const root = await pickWorkspaceRoot(kind);
        refresh();
        return root;
      } catch (cause: unknown) {
        if (!(cause instanceof DesktopRuntimeError && cause.code === 'cancelled')) {
          setError(toUserMessage(cause, LOCAL_CODE_COPY.startFailed));
        }
        return null;
      } finally {
        setAdding(false);
      }
    },
    [refresh],
  );

  const allowSessions = useCallback(
    async (rootId: string) => {
      if (allowRequest.current) return;
      allowRequest.current = true;
      setAllowing(rootId);
      try {
        await allowDeveloperSessions(rootId);
        setAllowRefusals(({ [rootId]: _granted, ...rest }) => rest);
        refresh();
      } catch (cause: unknown) {
        if (cause instanceof DesktopRuntimeError && cause.code === 'cancelled') return;
        const refused = cause instanceof DesktopRuntimeError && cause.code === 'permission-denied';
        setAllowRefusals((current) => ({
          ...current,
          [rootId]: refused
            ? LOCAL_CODE_COPY.sessionsRefused
            : toUserMessage(cause, LOCAL_CODE_COPY.allowSessionsFailed),
        }));
        if (refused) refresh();
      } finally {
        allowRequest.current = false;
        setAllowing(null);
      }
    },
    [refresh],
  );

  const reviewMcpServer = useCallback(
    async (rootId: string, server: DeveloperMcpServerAwaitingApproval) => {
      const key = localMcpServerKey(rootId, server);
      setReviewingMcp(key);
      try {
        const review = await reviewDeveloperMcpServer(rootId, server);
        setMcpRefusals(({ [key]: _reviewed, ...rest }) =>
          review.outcome === 'refused'
            ? { ...rest, [key]: review.message ?? LOCAL_CODE_COPY.mcpReviewFailed }
            : rest,
        );
        if (review.outcome !== 'declined') refresh();
      } catch (cause: unknown) {
        setMcpRefusals((current) => ({
          ...current,
          [key]: toUserMessage(cause, LOCAL_CODE_COPY.mcpReviewFailed),
        }));
      } finally {
        setReviewingMcp(null);
      }
    },
    [refresh],
  );

  const planModels = useMemo(() => {
    const applied: Record<string, DeveloperRuntimeModels | null> = {};
    for (const [rootId, read] of Object.entries(models)) {
      applied[rootId] = withPlanModelVerdicts(read, planTier);
    }
    return applied;
  }, [models, planTier]);

  const modelsFor = useCallback(
    (rootId: string) => planModels[approvedRootId(rootId)] ?? null,
    [planModels],
  );

  const startSession = useCallback(
    async (
      rootId: string,
      model?: string,
      placement: LocalPlacement = 'local',
      onFailure: (message: string) => void = setError,
    ) => {
      setError(null);
      const group = groups.find((candidate) => candidate.rootId === rootId);
      const runtime = modelsFor(rootId);
      const chosen = model ?? planStartingModelId(runtime, group?.sessions ?? [], planTier);
      if (chosen === null) {
        if (runtime === null) {
          onFailure(LOCAL_CODE_COPY.modelsUnread);
          setModelsReadKey((key) => key + 1);
        } else {
          onFailure(localCloudModelsPlanLine());
        }
        return null;
      }
      try {
        const session =
          placement === 'local' || !worktrees
            ? await startDeveloperSession(rootId, chosen)
            : await startDeveloperSession(rootId, chosen, localPlacementRequest(placement));
        const failures = session.cleanupFailures ?? [];
        if (failures.length > 0) {
          setCleanupFailures((current) => ({ ...current, [session.id]: failures }));
        }
        refresh();
        return session;
      } catch (cause: unknown) {
        onFailure(
          cause instanceof DesktopRuntimeError && cause.code === 'permission-denied'
            ? LOCAL_CODE_COPY.startCommandAccessDenied
            : localRuntimeFailureMessage(cause, LOCAL_CODE_COPY.startFailed, cliProgram),
        );
        return null;
      }
    },
    [refresh, groups, modelsFor, planTier, worktrees, cliProgram],
  );

  const act = useCallback(
    async <T>(work: () => Promise<T>, failure: string): Promise<T | null> => {
      setActionError(null);
      try {
        const result = await work();
        refresh();
        return result;
      } catch (cause: unknown) {
        setActionError(toUserMessage(cause, failure));
        return null;
      }
    },
    [refresh],
  );

  const renameSession = useCallback(
    async (session: LocalDeveloperSession, title: string) => {
      setActionError(null);
      try {
        const renamed = await renameDeveloperThread(session.rootId, session.id, title);
        setGroups((current) =>
          current.map((group) =>
            group.rootId === renamed.rootId
              ? {
                  ...group,
                  sessions: group.sessions.map((row) => (row.id === renamed.id ? renamed : row)),
                }
              : group,
          ),
        );
        refresh();
        return { renamed };
      } catch (cause: unknown) {
        return { error: toUserMessage(cause, LOCAL_CODE_COPY.renameFailed) };
      }
    },
    [refresh],
  );

  const setSessionArchived = useCallback(
    async (session: LocalDeveloperSession, archived: boolean) =>
      (await act(
        () =>
          archived
            ? archiveDeveloperThread(session.rootId, session.id)
            : unarchiveDeveloperThread(session.rootId, session.id),
        archived ? LOCAL_CODE_COPY.archiveFailed : LOCAL_CODE_COPY.restoreFailed,
      )) === true,
    [act],
  );

  const setSessionPinned = useCallback(
    async (session: LocalDeveloperSession, pinned: boolean) => {
      await act(
        () => pinDeveloperThread(session.rootId, session.id, pinned),
        LOCAL_CODE_COPY.pinFailed,
      );
    },
    [act],
  );

  const dismissCleanupFailures = useCallback((threadId: string) => {
    setCleanupFailures((current) => {
      if (!(threadId in current)) return current;
      const { [threadId]: _dismissed, ...rest } = current;
      return rest;
    });
  }, []);

  const modelsStale = useCallback(
    (rootId: string) => {
      const approved = approvedRootId(rootId);
      return staleModelRoots.has(approved) && models[approved] !== undefined;
    },
    [models, staleModelRoots],
  );

  return {
    supported,
    worktrees,
    terminalPty: capabilities.has('terminals'),
    groups,
    modelsFor,
    modelsStale,
    cliProgram,
    loading,
    settled,
    adding,
    error,
    unavailable: sharedUnavailableLine(groups),
    activity,
    cleanupFailures,
    dismissCleanupFailures,
    refresh,
    addFolder,
    allowing,
    allowRefusals,
    allowSessions,
    reviewingMcp,
    mcpRefusals,
    reviewMcpServer,
    startSession,
    showArchived,
    setShowArchived,
    sessionActions: {
      rename: capabilities.has('thread_rename'),
      unarchive: capabilities.has('thread_unarchive'),
      pin: capabilities.has('thread_pin'),
    },
    actionError,
    renameSession,
    setSessionArchived,
    setSessionPinned,
  };
}

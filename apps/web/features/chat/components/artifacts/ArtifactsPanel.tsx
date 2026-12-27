'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Download, FilePlus2, PanelsTopLeft, ShieldCheck } from '@agiworkforce/icons';
import { EmptyState, useConfirmAction } from '@agiworkforce/ui';
import { useChatProjectStore } from '@agiworkforce/unified-chat';
import type { PrivacyMode, SharedArtifact } from '@agiworkforce/types';
import {
  publishArtifact as publishArtifactService,
  resolveOriginPrivacyMode,
  type PublishResult,
} from '@agiworkforce/artifacts';
import {
  generatedFileArtifactId,
  useArtifactsStore,
  type Artifact,
} from '../../stores/artifacts-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { hasPendingMessageApproval } from '../../lib/pending-approval';
import { getProviderModeForModel } from '../../lib/localByokHandoff';
import { useChatStore, type Conversation, type Message } from '@shared/stores/web-chat-store';
import {
  ArtifactPreview,
  type ArtifactAudienceControl,
  type ArtifactProjectLink,
  type ArtifactProjectSave,
  type ArtifactPublishSelection,
} from './ArtifactPreview';
import { uploadProjectKnowledgeFile } from '@features/projects/services/project-knowledge-upload';
import { StreamingArtifactView } from './StreamingArtifactView';
import { NEW_ARTIFACT_LABEL, NewArtifactMenu } from './templates/NewArtifactMenu';
import { downloadAllArtifacts } from '../../utils/downloadArtifacts';
import { groupGeneratedImageOutputs } from '../../utils/turn-artifacts';
import {
  createWebCloudPublisher,
  fetchArtifactPublication,
  setPublishedArtifactAudience,
  type PublishedArtifactAudience,
  type WebPublishDetails,
} from './publishArtifactClient';
import {
  isPublicationLeaseCurrent,
  usePublishedSitesStore,
} from '@features/sites/stores/published-sites-store';
import { toast } from 'sonner';
import { usePublicationView } from './usePublicationView';
import { toUserMessage } from '@/lib/user-error-message';
import { conversationHoldsLocalTurns } from '../../lib/local-origin';
import { isUnsavedArtifact } from '../../lib/unsaved-artifact-work';
import { ArtifactPrivacyNotice } from '@/features/onboarding/components/ArtifactPrivacyNotice';
import { useSidePanelCoversChat } from '../side-panel/side-panel-place';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { ARTIFACT_STORAGE_NOTICE_SETTINGS_LABEL } from '@/features/onboarding/lib/artifact-storage-notice-copy';
import type { ArtifactMenuItem } from './ArtifactMoreMenu';
import { takeArtifactOpener } from './artifact-panel-focus';

const PANEL_FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

const ARTIFACT_CONFLICT_NOTICE =
  'Someone else, or you on another device, changed this artifact first, so that version is shown. Your edit is kept one version back.';
const ARTIFACT_CONFLICT_KEEP_MINE = 'Keep my edit';
const ARTIFACT_CONFLICT_KEEP_THEIRS = 'Keep theirs';
const ARTIFACT_DELETED_NOTICE =
  'This artifact was deleted somewhere else while your edit was waiting. Your edit is shown here and nowhere else.';
const ARTIFACT_DELETED_KEEP = 'Keep as a new artifact';
const ARTIFACT_DELETED_LET_GO = 'Let it go';

export async function publishableArtifact(
  artifact: Artifact,
  content: string,
): Promise<{ id: string; title: string; content: string; type: string; language?: string }> {
  if (artifact.type === 'presentation') {
    const { buildDeckHtml } = await import('./presentation/deck-html');
    return {
      id: artifact.id,
      title: artifact.title,
      content: await buildDeckHtml(artifact.title || 'Presentation', content),
      type: 'html',
      language: 'html',
    };
  }
  return {
    id: artifact.id,
    title: artifact.title,
    content,
    type: artifact.type,
    ...(artifact.language ? { language: artifact.language } : {}),
  };
}

function generatedImageAliasArtifacts(
  artifacts: readonly Artifact[],
  messages: readonly Message[],
): ReadonlySet<string> {
  const sources = new Map(
    artifacts
      .filter((artifact) => artifact.type === 'image')
      .map((artifact) => [artifact.id, artifact.content]),
  );
  const aliases = new Set<string>();
  for (const message of messages) {
    const files =
      message.metadata?.generatedFiles?.filter(
        (file) =>
          file.kind === 'image' && sources.get(generatedFileArtifactId(file.id)) === file.uri,
      ) ?? [];
    for (const file of groupGeneratedImageOutputs(files).aliases)
      aliases.add(generatedFileArtifactId(file.id));
  }
  return aliases;
}

function ArtifactsEmptyState() {
  return (
    <EmptyState
      icon={PanelsTopLeft}
      title="No artifacts yet"
      description="Renderable code and generated files will appear here"
      className="flex-1"
    />
  );
}

function ArtifactViewer({
  artifact,
  versionHistory,
  publishArtifact,
  artifactAudience,
  publishedLink,
  publicationScope,
  projectLink,
  projectSave,
  onRequestEdits,
  liveRuntime,
  awaitingApproval,
  panelMenuItems,
  panelMenuAnchor,
}: {
  artifact: Artifact;
  versionHistory: SharedArtifact[];
  publishArtifact?: (selection: ArtifactPublishSelection) => Promise<PublishResult>;
  artifactAudience?: ArtifactAudienceControl;
  publishedLink?: string;
  publicationScope: object;
  projectLink?: ArtifactProjectLink;
  projectSave?: ArtifactProjectSave;
  onRequestEdits?: (prompt: string) => boolean;
  liveRuntime: boolean;
  awaitingApproval: boolean;
  panelMenuItems: readonly ArtifactMenuItem[];
  panelMenuAnchor: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <ArtifactPreview
        artifact={artifact}
        versionHistory={versionHistory}
        className="mt-0 rounded-none border-0"
        variant="panel"
        publicationScope={publicationScope}
        {...(publishArtifact ? { publishArtifact } : {})}
        {...(artifactAudience ? { artifactAudience } : {})}
        {...(publishedLink ? { publishedLink } : {})}
        {...(projectLink ? { projectLink } : {})}
        {...(projectSave ? { projectSave } : {})}
        {...(onRequestEdits ? { onRequestEdits } : {})}
        liveRuntime={liveRuntime}
        awaitingApproval={awaitingApproval}
        panelMenuItems={panelMenuItems}
        panelMenuAnchor={panelMenuAnchor}
      />
    </div>
  );
}

const PANEL_MENU_GROUP = 'All artifacts';

type ArtifactOriginSource = Pick<
  Artifact,
  'messageId' | 'computeSession' | 'generatedFile' | 'artifactManifest'
>;

export type ArtifactOriginMessage = Pick<Message, 'id' | 'model' | 'metadata'>;

/**
 * The boundary is derived from every signal the conversation actually carries,
 * reduced most-restrictive-first, and is `undefined` when the conversation
 * carries none, which `publishArtifact` refuses rather than guessing at. Only
 * the Local→BYOK handoff writes `metadata.privacyMode`, so an ordinary Local
 * (Ollama/LM Studio) conversation is unlabeled and must be classified from the
 * model that served it, the same model-derived boundary the regenerate guards
 * use, plus any `providerMode` a turn declares.
 *
 * A `managed` label on the artifact's own descriptors is deliberately NOT
 * evidence: those descriptors are synthesised client-side from this very turn,
 * so `managed` there is a display default rather than an observation. Their
 * non-managed labels still count, because those only ever narrow the boundary.
 */
export function resolveArtifactOriginPrivacyMode(
  artifact: ArtifactOriginSource,
  messages: readonly ArtifactOriginMessage[],
  conversation?: Pick<Conversation, 'model'> | null,
): PrivacyMode | undefined {
  const restrictiveArtifactLabels = [
    artifact.generatedFile?.privacyMode,
    artifact.artifactManifest?.privacyMode,
    artifact.computeSession?.privacyMode,
  ].filter((mode) => mode !== undefined && mode !== 'managed');

  const transcriptSignals = messages.flatMap((message) => [
    message.metadata?.privacyMode,
    message.metadata?.providerMode,
    getProviderModeForModel(message.model ?? message.metadata?.model),
  ]);

  return resolveOriginPrivacyMode([
    ...restrictiveArtifactLabels,
    ...transcriptSignals,
    getProviderModeForModel(conversation?.model),
  ]);
}

function readArtifactDeepLink(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get('artifact');
  } catch {
    return null;
  }
}

export function ArtifactsPanel({
  onRequestEdits,
}: {
  onRequestEdits?: (prompt: string) => boolean;
} = {}) {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [newFromTemplateOpen, setNewFromTemplateOpen] = useState(false);
  const menuReturnFocusRef = useRef<HTMLElement | null>(null);
  const {
    getConversationArtifacts,
    getArtifactVersions,
    selectedArtifactId,
    panelOpen,
    cloudSyncStatus,
    artifactConflicts,
    resolveArtifactConflict,
    cloudSyncError,
    persistenceDegraded,
    selectArtifact,
    setPanelOpen,
    keepOpenedCode,
  } = useArtifactsStore();
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const streaming = useStreamingArtifactStore((s) => s.streaming);
  const coversChat = useSidePanelCoversChat();
  const panelRef = useRef<HTMLDivElement>(null);

  const conversationMessages = useChatStore((s) =>
    activeConversationId
      ? (s.messagesByConversation[activeConversationId] ?? s.messages)
      : s.messages,
  );
  // `messages` is the store's active-path mirror; `messagesByConversation` holds
  // every branch, so the two together say which rows the reader can currently see.
  const visibleThread = useChatStore((s) => s.messages);
  const activeConversation = useChatStore(
    (s) =>
      s.conversations.find((conversation) => conversation.id === s.activeConversationId) ?? null,
  );
  const projects = useChatProjectStore((s) => s.projects);
  const [publication, setPublication] = useState<{
    view: object;
    details: WebPublishDetails;
  } | null>(null);
  const publicationRef = useRef(publication);
  useLayoutEffect(() => {
    publicationRef.current = publication;
  }, [publication]);
  const panelLifetime = usePublicationView(null);
  const [settledPublication, setSettledPublication] = useState(0);
  const publicationLease = usePublishedSitesStore((state) => state.lease);
  const publicationOperations = useMemo(
    () =>
      Object.assign(new Map<string, { revision: number; pending: boolean }>(), {
        binding: { publicationLease },
      }),
    [publicationLease],
  );
  const recordPublishedSite = usePublishedSitesStore((s) => s.record);
  const projectLink = useMemo(() => {
    const projectId = activeConversation?.projectId;
    if (!projectId) return undefined;
    const project = projects.find((candidate) => candidate.id === projectId);
    return project ? { id: project.id, name: project.name } : undefined;
  }, [activeConversation, projects]);
  const projectSave = useMemo<ArtifactProjectSave>(
    () => ({
      projects: projects.map((project) => ({ id: project.id, name: project.name })),
      onSave: async (projectId, file) => {
        await uploadProjectKnowledgeFile({
          projectId,
          file,
          onNotice: (notice) => toast.info(notice),
        });
      },
    }),
    [projects],
  );
  const [deepLinkId, setDeepLinkId] = useState<string | null>(() => readArtifactDeepLink());
  const conversationArtifacts = activeConversationId
    ? getConversationArtifacts(activeConversationId)
    : [];
  const imageAliases = generatedImageAliasArtifacts(conversationArtifacts, conversationMessages);
  const loadedMessageIds = useMemo(
    () => new Set(conversationMessages.map((message) => message.id)),
    [conversationMessages],
  );
  const visibleMessageIds = useMemo(
    () => new Set(visibleThread.map((message) => message.id)),
    [visibleThread],
  );
  // An artifact written by an abandoned variant is not part of the answer on
  // screen. A row the transcript has not loaded yet is not evidence either way,
  // and a deep link names the one artifact the reader asked for by id.
  const artifacts = conversationArtifacts
    .filter((artifact) => artifact.id === deepLinkId || !imageAliases.has(artifact.id))
    .filter(
      (artifact) =>
        !artifact.messageId ||
        artifact.id === deepLinkId ||
        !loadedMessageIds.has(artifact.messageId) ||
        visibleMessageIds.has(artifact.messageId),
    );

  const selectedArtifact = artifacts.find((a) => a.id === selectedArtifactId) ?? artifacts[0];

  const shownArtifactId = selectedArtifact?.id;
  useEffect(() => {
    if (
      shownArtifactId &&
      selectedArtifactId &&
      !streaming &&
      shownArtifactId !== selectedArtifactId
    ) {
      selectArtifact(shownArtifactId);
    }
  }, [selectArtifact, selectedArtifactId, shownArtifactId, streaming]);

  const selectedMessage = selectedArtifact?.messageId
    ? conversationMessages.find((message) => message.id === selectedArtifact.messageId)
    : undefined;
  const awaitingApproval = selectedMessage ? hasPendingMessageApproval(selectedMessage) : false;

  const selectedConflict = selectedArtifact ? artifactConflicts[selectedArtifact.id] : undefined;
  const selectedArtifactKey =
    selectedArtifact &&
    resolveArtifactOriginPrivacyMode(selectedArtifact, conversationMessages, activeConversation) ===
      'managed'
      ? selectedArtifact.id
      : null;
  const streamingArtifact =
    streaming &&
    streaming.conversationId === activeConversationId &&
    !artifacts.some((a) => a.id === streaming.artifactId)
      ? streaming
      : null;
  const showStreamingView = Boolean(
    streamingArtifact && (selectedArtifactId === streamingArtifact.artifactId || !selectedArtifact),
  );

  const publicationScope = useMemo(
    () =>
      Object.assign(
        {},
        {
          binding: {
            activeConversationId,
            panelOpen,
            publicationLease,
            selectedArtifactId: selectedArtifact?.id,
            selectedArtifactKey,
            showStreamingView,
          },
        },
      ),
    [
      activeConversationId,
      selectedArtifact?.id,
      selectedArtifactKey,
      panelOpen,
      showStreamingView,
      publicationLease,
    ],
  );
  const publicationView = usePublicationView(selectedArtifact?.id ?? null, publicationScope);
  const publishDetails = publication?.view === publicationView ? publication.details : null;
  const operationFor = useCallback(
    (id: string) => {
      let operation = publicationOperations.get(id);
      if (!operation) {
        operation = { revision: 0, pending: false };
        publicationOperations.set(id, operation);
      }
      return operation;
    },
    [publicationOperations],
  );
  useLayoutEffect(() => {
    const artifactId = selectedArtifact?.id;
    return () => {
      if (artifactId && !publicationOperations.get(artifactId)?.pending) {
        publicationOperations.delete(artifactId);
      }
    };
  }, [publicationView, selectedArtifact?.id, publicationOperations]);
  const makePublishHandler =
    (artifact: Artifact) => async (selection: ArtifactPublishSelection) => {
      if (
        !isPublicationLeaseCurrent(publicationLease) ||
        !panelOpen ||
        showStreamingView ||
        !publicationView.active
      ) {
        throw new Error('This publication action is no longer available.');
      }
      const operation = operationFor(artifact.id);
      if (operation.pending) throw new Error('A publication change is already in progress.');
      operation.pending = true;
      operation.revision += 1;
      keepOpenedCode(artifact.id);
      try {
        const publishable = await publishableArtifact(artifact, selection.content);
        if (!isPublicationLeaseCurrent(publicationLease) || !publicationView.active) {
          throw new Error('This publication view has closed.');
        }
        const result = await publishArtifactService({
          artifact: publishable,
          privacyMode: 'managed',
          originPrivacyMode: resolveArtifactOriginPrivacyMode(
            artifact,
            conversationMessages,
            activeConversation,
          ),
          surface: 'web',
          cloudPublisher: createWebCloudPublisher({
            conversationId: activeConversationId ?? null,
            onPublished: (details) => {
              if (!recordPublishedSite(artifact.id, details, publicationLease)) return;
              if (publicationView.active) setPublication({ view: publicationView, details });
            },
          }),
        });
        if (!isPublicationLeaseCurrent(publicationLease)) {
          throw new Error('This publication action is no longer available.');
        }
        return result;
      } finally {
        operation.pending = false;
        if (!publicationView.active && publicationOperations.get(artifact.id) === operation) {
          publicationOperations.delete(artifact.id);
        }
        if (isPublicationLeaseCurrent(publicationLease) && panelLifetime.active) {
          setSettledPublication((value) => value + 1);
        }
      }
    };
  useEffect(() => {
    if (
      !isPublicationLeaseCurrent(publicationLease) ||
      !panelOpen ||
      showStreamingView ||
      !selectedArtifactKey ||
      publication?.view === publicationView
    )
      return;
    const operation = operationFor(selectedArtifactKey);
    if (operation.pending) return;
    const revision = operation.revision;
    let cancelled = false;
    void fetchArtifactPublication(selectedArtifactKey)
      .then((details) => {
        if (
          !isPublicationLeaseCurrent(publicationLease) ||
          cancelled ||
          !publicationView.active ||
          operation.revision !== revision ||
          !details
        )
          return;
        if (!recordPublishedSite(selectedArtifactKey, details, publicationLease)) return;
        if (cancelled || !publicationView.active || operation.revision !== revision) return;
        setPublication({ view: publicationView, details });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    selectedArtifactKey,
    panelOpen,
    showStreamingView,
    publicationView,
    publication,
    settledPublication,
    operationFor,
    recordPublishedSite,
    publicationLease,
  ]);
  const publicationRevision = selectedArtifactKey
    ? (publicationOperations.get(selectedArtifactKey)?.revision ?? 0)
    : 0;
  const changeAudience = useCallback(
    async (next: PublishedArtifactAudience) => {
      if (
        !isPublicationLeaseCurrent(publicationLease) ||
        !panelOpen ||
        showStreamingView ||
        !publicationView.active ||
        !publishDetails ||
        !selectedArtifactKey
      ) {
        throw new Error('This publication action is no longer available.');
      }
      const operation = operationFor(selectedArtifactKey);
      if (
        publicationRef.current !== publication ||
        operation.pending ||
        operation.revision !== publicationRevision
      ) {
        throw new Error('This publication action is no longer available.');
      }
      operation.pending = true;
      operation.revision += 1;
      try {
        const changed = await setPublishedArtifactAudience(publishDetails.shareUrl, next);
        if (!recordPublishedSite(selectedArtifactKey, changed, publicationLease)) {
          throw new Error('This publication action is no longer available.');
        }
        if (publicationView.active) {
          setPublication({ view: publicationView, details: { ...publishDetails, ...changed } });
        }
      } finally {
        operation.pending = false;
        if (
          !publicationView.active &&
          publicationOperations.get(selectedArtifactKey) === operation
        ) {
          publicationOperations.delete(selectedArtifactKey);
        }
        if (isPublicationLeaseCurrent(publicationLease) && panelLifetime.active) {
          setSettledPublication((value) => value + 1);
        }
      }
    },
    [
      panelOpen,
      showStreamingView,
      publicationView,
      publicationRevision,
      publication,
      publishDetails,
      selectedArtifactKey,
      operationFor,
      recordPublishedSite,
      panelLifetime,
      publicationLease,
      publicationOperations,
    ],
  );
  const artifactAudience = useMemo(
    () =>
      publishDetails
        ? {
            current: publishDetails.visibility,
            memberCount: publishDetails.workspace?.memberCount ?? null,
            onChange: changeAudience,
          }
        : undefined,
    [publishDetails, changeAudience],
  );

  const previousConversationRef = useRef<string | null>(activeConversationId);
  useEffect(() => {
    const previous = previousConversationRef.current;
    previousConversationRef.current = activeConversationId;
    if (!previous || !activeConversationId || previous === activeConversationId) return;

    const store = useArtifactsStore.getState();
    const conversationArtifacts = store.getConversationArtifacts(activeConversationId);
    const selected = store.selectedArtifactId;
    if (selected && conversationArtifacts.some((artifact) => artifact.id === selected)) return;
    store.selectArtifact(conversationArtifacts[0]?.id ?? null);
  }, [activeConversationId]);

  const appliedDeepLinkRef = useRef<string | null>(null);
  useEffect(() => {
    const onPopState = () => setDeepLinkId(readArtifactDeepLink());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const artifactCount = artifacts.length;
  useEffect(() => {
    if (!deepLinkId || appliedDeepLinkRef.current === deepLinkId) return;
    void artifactCount;
    const store = useArtifactsStore.getState();
    if (!store.artifacts.some((artifact) => artifact.id === deepLinkId)) return;
    appliedDeepLinkRef.current = deepLinkId;
    store.selectArtifact(deepLinkId);
    store.setPanelOpen(true);
  }, [deepLinkId, artifactCount]);

  const requestEdits = useCallback(
    (prompt: string) => {
      const sent = onRequestEdits?.(prompt) ?? false;
      if (sent && coversChat) setPanelOpen(false);
      return sent;
    },
    [onRequestEdits, coversChat, setPanelOpen],
  );

  const { openSettings } = useSettingsModal();
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (panelOpen) {
      const opener = takeArtifactOpener();
      if (!opener) return;
      openerRef.current = opener;
      const frame = requestAnimationFrame(() => {
        panelRef.current?.querySelector<HTMLElement>(PANEL_FOCUSABLE)?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener?.isConnected) opener.focus();
    return undefined;
  }, [panelOpen]);

  const downloadAll = useCallback(() => {
    toast.promise(downloadAllArtifacts(artifacts), {
      loading: 'Preparing artifact download…',
      success: 'Artifact download ready',
      error: (error) => toUserMessage(error, 'Could not download artifacts'),
    });
  }, [artifacts]);

  const panelMenuItems: ArtifactMenuItem[] = [
    ...(activeConversationId
      ? [
          {
            id: 'new-from-template',
            label: NEW_ARTIFACT_LABEL,
            group: PANEL_MENU_GROUP,
            icon: FilePlus2,
            testId: 'artifact-new-from-template',
            onSelect: () => {
              const opener = document.activeElement;
              menuReturnFocusRef.current = opener instanceof HTMLElement ? opener : null;
              setNewFromTemplateOpen(true);
            },
          },
        ]
      : []),
    ...(artifacts.length > 1
      ? [
          {
            id: 'download-all',
            label: 'Download all',
            group: PANEL_MENU_GROUP,
            ariaLabel: 'Download all artifacts as zip',
            icon: Download,
            onSelect: downloadAll,
          },
        ]
      : []),
    {
      id: 'privacy-settings',
      label: ARTIFACT_STORAGE_NOTICE_SETTINGS_LABEL,
      group: PANEL_MENU_GROUP,
      icon: ShieldCheck,
      testId: 'artifact-privacy-settings',
      onSelect: () => openSettings('privacy'),
    },
  ];

  if (!panelOpen) return null;

  const viewingArtifact = Boolean(selectedArtifact) && !showStreamingView;
  const saveProblem = persistenceDegraded || cloudSyncStatus === 'error';
  const savedToAccount =
    activeConversation !== null &&
    !activeConversation.isTemporary &&
    !conversationHoldsLocalTurns(conversationMessages) &&
    !saveProblem &&
    !(selectedArtifact && isUnsavedArtifact(selectedArtifact.id));

  return (
    <>
      {confirmDialog}
      <div
        ref={panelRef}
        data-testid="artifacts-panel"
        className="flex min-h-0 flex-1 flex-col bg-background"
      >
        {viewingArtifact && saveProblem && (
          <p
            role="status"
            className="shrink-0 border-b border-border px-4 py-1.5 text-caption text-danger"
            title={
              persistenceDegraded
                ? 'Browser storage is full, so artifacts are not being saved. They will disappear when this tab is closed.'
                : (cloudSyncError ?? undefined)
            }
            data-testid="artifact-save-problem"
          >
            {persistenceDegraded ? 'Not saved' : 'Couldn’t save, retrying'}
          </p>
        )}
        {selectedConflict && (
          <div
            className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2"
            style={{
              borderColor: 'var(--chat-warning-border)',
              background: 'var(--chat-warning-bg)',
              color: 'var(--chat-warning-fg)',
            }}
            data-testid="artifact-conflict-notice"
          >
            <span className="min-w-0 text-xs">
              {selectedConflict.deleted ? ARTIFACT_DELETED_NOTICE : ARTIFACT_CONFLICT_NOTICE}
            </span>
            <div className="ms-auto flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => resolveArtifactConflict(selectedConflict.id, 'mine')}
                className="inline-flex min-h-6 items-center px-1 text-xs font-semibold underline underline-offset-2"
              >
                {selectedConflict.deleted ? ARTIFACT_DELETED_KEEP : ARTIFACT_CONFLICT_KEEP_MINE}
              </button>
              <button
                type="button"
                onClick={() =>
                  selectedConflict.deleted
                    ? confirm({
                        title: 'Let this edit go?',
                        description:
                          'The artifact is already deleted, and this erases your edit of it too. It cannot be brought back.',
                        confirmLabel: 'Erase my edit',
                        onConfirm: () => resolveArtifactConflict(selectedConflict.id, 'theirs'),
                      })
                    : resolveArtifactConflict(selectedConflict.id, 'theirs')
                }
                className="inline-flex min-h-6 items-center px-1 text-xs underline underline-offset-2"
              >
                {selectedConflict.deleted ? ARTIFACT_DELETED_LET_GO : ARTIFACT_CONFLICT_KEEP_THEIRS}
              </button>
            </div>
          </div>
        )}

        <div className="relative flex flex-1 flex-col overflow-hidden bg-background">
          {showStreamingView && streamingArtifact ? (
            <StreamingArtifactView artifact={streamingArtifact} />
          ) : selectedArtifact ? (
            <ArtifactViewer
              artifact={selectedArtifact}
              publicationScope={publicationScope}
              awaitingApproval={awaitingApproval}
              versionHistory={getArtifactVersions(selectedArtifact.id)}
              publishArtifact={makePublishHandler(selectedArtifact)}
              {...(artifactAudience ? { artifactAudience } : {})}
              {...(publishDetails ? { publishedLink: publishDetails.shareUrl } : {})}
              {...(projectLink ? { projectLink } : {})}
              projectSave={projectSave}
              {...(onRequestEdits ? { onRequestEdits: requestEdits } : {})}
              liveRuntime={selectedArtifactKey === selectedArtifact.id}
              panelMenuItems={panelMenuItems}
              panelMenuAnchor={
                <NewArtifactMenu
                  conversationId={activeConversationId ?? null}
                  {...(onRequestEdits ? { onRequestEdits: requestEdits } : {})}
                  open={newFromTemplateOpen}
                  onOpenChange={setNewFromTemplateOpen}
                  hideTrigger
                  returnFocusRef={menuReturnFocusRef}
                />
              }
            />
          ) : (
            <ArtifactsEmptyState />
          )}
        </div>
        {savedToAccount && !selectedArtifact?.onlyOpened && (
          <ArtifactPrivacyNotice className="m-3 shrink-0" />
        )}
      </div>
    </>
  );
}

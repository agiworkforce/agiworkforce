'use client';

import { useDefaultRoutingProfile } from '@features/chat/hooks/use-new-chat-default-model';
import {
  useMenuKeyboard,
  confirmNavigation,
  PROJECT_ICON_REGISTRY,
  PROJECT_ACCENT_REGISTRY,
  resolveProjectIcon,
  resolveProjectAccentHex,
  hasKnownProjectIcon,
  nearestProjectAccentId,
} from '@agiworkforce/ui';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { MoreHorizontal, Settings2, Share2, Pin, PinOff, X } from 'lucide-react';
import { toast } from 'sonner';
import { ProjectHeader, useChatProjectStore as useProjectStore } from '@agiworkforce/unified-chat';
import {
  CLOUD_WORK_MODE_AUTO,
  SYNCED_APP_SURFACES,
  summarizeProjectHeader,
  type ProjectRecord,
  type ProjectAccentColor,
} from '@agiworkforce/types';
import {
  ChatComposerNew,
  type ComposerSendMeta,
} from '@/features/chat/components/Composer/ChatComposerNew';
import { useProjectConversations } from '@/lib/hooks/useConversations';
import { SourcesPanel } from '@/features/projects/components/SourcesPanel';
import { ProjectArtifactsPanel } from '@/features/projects/components/ProjectArtifactsPanel';
import { ProjectWorkPanel } from '@/features/projects/components/ProjectWorkPanel';
import { ProjectSettingsDialog } from '@/features/projects/components/ProjectSettingsDialog';
import { ProjectShareDialog } from '@/features/projects/components/ProjectShareDialog';
import { ProjectStudio } from '@/features/projects/components/ProjectStudio';
import { ProjectNotes } from '@/features/projects/components/ProjectNotes';
import { useManagedCloudProjects } from '@/features/projects';
import { webManagedCloudProjects } from '@/features/projects/services/managed-cloud-projects';
import {
  projectChatHandoffHref,
  saveProjectChatHandoff,
} from '@/features/projects/lib/project-chat-handoff';
import { projectSourceAccess } from '@/features/projects/lib/project-source-access';
import { SchedulesEntitlementLoading, SchedulesPage } from '@/features/schedules';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import {
  PROJECT_SHARE_QUERY_PARAM,
  projectHref,
} from '@shared/components/layout/sidebar-project-actions';
import { openUpgrade } from '@shared/lib/app-commands';
import type {
  UpgradeContext,
  UpgradeTarget,
} from '@/features/chat/components/dialogs/UpgradePlanDialog';
import { toUserMessage } from '@/lib/user-error-message';
import { useBillingStore } from '@/shared/stores/web-auth-store';
import {
  handOverComposerScope,
  restoreUnsentComposerHandover,
} from '@/features/chat/components/Composer/composer-scope-handover';
import { useProjectChatDefaults } from '@/features/projects/hooks/use-project-chat-defaults';

type Tab = 'chats' | 'artifacts' | 'work' | 'sources' | 'scheduled';

/** The project page composer keeps its own mode and tools, apart from the home composer's. */
const projectComposerScope = (projectId: string): string => `project-new-chat:${projectId}`;

const TAB_ORDER: readonly Tab[] = ['chats', 'artifacts', 'work', 'sources', 'scheduled'];

const TAB_LABEL: Record<Tab, string> = {
  chats: 'Chats',
  artifacts: 'Artifacts',
  work: 'Work',
  sources: 'Sources',
  scheduled: 'Scheduled',
};

const VALID_ACCENT_COLORS: ReadonlySet<string> = new Set(
  PROJECT_ACCENT_REGISTRY.map((accent) => accent.id),
);

const ACCENT_HEX_STOPS = PROJECT_ACCENT_REGISTRY.map((accent) => accent.hex);
const CUSTOM_SWATCH_GRADIENT = `conic-gradient(from 0deg, ${[
  ...ACCENT_HEX_STOPS,
  ...ACCENT_HEX_STOPS.slice(0, 1),
].join(', ')})`;

function normalizeAccent(value: string | undefined): ProjectAccentColor | null {
  if (!value) return null;
  return VALID_ACCENT_COLORS.has(value) ? (value as ProjectAccentColor) : null;
}

function formatChatDate(dateStr: string | undefined | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays === 0) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

const MAX_CONVERSATIONS_WARN = 80;
const HEALTH_RECORDS_HREF = '/settings/connections';

export default function ProjectDetailPage() {
  useDefaultRoutingProfile();
  const router = useRouter();
  const upgradeRouter = useGuardedRouter();
  const params = useParams<{ id: string }>();
  const projectId = params?.id;
  const {
    accountId,
    projects,
    status: projectStatus,
    error: projectError,
    retry: retryProjects,
  } = useManagedCloudProjects();
  const project = projects.find((candidate) => candidate.id === projectId);
  // Back from a project chat that never started: the home composer gets its
  // own choices back instead of keeping the ones handed over from here.
  useEffect(() => {
    restoreUnsentComposerHandover();
  }, []);
  useProjectChatDefaults({
    projectId: project?.id ?? null,
    chatDefaults: project?.chatDefaults,
    conversationId: null,
    scope: project ? projectComposerScope(project.id) : null,
  });
  const [projectResolution, setProjectResolution] = useState<{
    key: string;
    status: 'loading' | 'not-found' | 'error';
    error?: string;
  } | null>(null);
  const [projectResolutionAttempt, setProjectResolutionAttempt] = useState(0);
  const subscriptionTier = useBillingStore((state) => state.subscription?.tier ?? 'free');
  const billingIsLoading = useBillingStore((state) => state.isLoading);
  const billingInitialized = useBillingStore((state) => state.initialized);
  const {
    conversations: projectConversations,
    isLoading: projectChatsLoading,
    error: projectChatsError,
    hasMore: hasMoreProjectChats,
    isLoadingMore: isLoadingMoreProjectChats,
    retry: retryProjectChats,
    loadMore: loadMoreProjectChats,
  } = useProjectConversations(projectId);
  const updateProject = useProjectStore((s) => s.updateProject);
  const addProject = useProjectStore((s) => s.addProject);
  const removeProject = useProjectStore((s) => s.removeProject);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);
  const toggleStar = useProjectStore((s) => s.toggleStar);

  const [sourcesRevision, setSourcesRevision] = useState(0);
  // A citation chip in a chat deep-links to the file it cited, which lives on
  // the sources tab; landing on chats would hide the thing the link promised.
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('knowledgeFile')
      ? 'sources'
      : 'chats',
  );

  /**
   * Reached through an organisation share rather than owned. Every project
   * write route enforces ownership and answers 404, so the controls that drive
   * them are not rendered rather than left to fail.
   */
  const isSharedProject = Boolean(project?.isOrgShared);
  const isHealthSpace = project?.space === 'health';

  /**
   * An editor grant (§20) reopens the content controls on a shared project: its
   * name, instructions, appearance and sources. Archiving, pinning and deleting
   * stay with the owner, and the update route enforces the same split.
   */
  const canEditProject = !isSharedProject || project?.sharedAccess === 'write';

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useMenuKeyboard({
    open: menuOpen,
    onClose: closeMenu,
    panelRef: menuPanelRef,
    triggerRef: menuTriggerRef,
  });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const searchParams = useSearchParams();
  const shareRequested = searchParams?.get(PROJECT_SHARE_QUERY_PARAM) === '1';
  // Share from a sidebar row lands here with ?share=1: open the same dialog the
  // header menu opens, then drop the flag so a reload does not reopen it.
  useEffect(() => {
    if (!shareRequested || !project || isHealthSpace) return;
    setShareOpen(true);
    router.replace(projectHref(project.id));
  }, [shareRequested, project, isHealthSpace, router]);

  const [appearancePickerOpen, setAppearancePickerOpen] = useState(false);
  const appearanceRef = useRef<HTMLDivElement>(null);
  const appearanceTriggerRef = useRef<HTMLButtonElement>(null);

  const handleUpdateAppearance = useCallback(
    async (patch: { iconEmoji?: string; accentColor?: ProjectAccentColor }) => {
      if (!project) return;
      updateProject(project.id, patch);
      try {
        await webManagedCloudProjects.updateProject(project.id, patch);
      } catch (error) {
        updateProject(project.id, {
          iconEmoji: project.iconEmoji ?? undefined,
          accentColor: project.accentColor ?? undefined,
        });
        toast.error(toUserMessage(error, 'Could not update the project appearance'));
      }
    },
    [project, updateProject],
  );

  useEffect(() => {
    if (!appearancePickerOpen) return;
    function handleClick(e: MouseEvent) {
      if (appearanceRef.current && !appearanceRef.current.contains(e.target as Node)) {
        setAppearancePickerOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAppearancePickerOpen(false);
        appearanceTriggerRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [appearancePickerOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  const handleProjectSend = useCallback(
    (
      content: string,
      attachments?: File[],
      skillId?: string,
      meta?: ComposerSendMeta,
    ): void | false => {
      if (!project) return false;
      let handoffId: string;
      try {
        handoffId = saveProjectChatHandoff(sessionStorage, {
          content,
          projectId: project.id,
          attachments,
          skillId,
          meta: {
            // The composer sends 'auto' unless the person asked for a task, so
            // the server decides; `projectId` is always this project.
            ...(meta ?? { workMode: CLOUD_WORK_MODE_AUTO, projectId: project.id }),
            projectId: project.id,
          },
        });
      } catch (error) {
        toast.error(
          toUserMessage(error, 'Could not open the project chat. Your draft is still here.'),
        );
        return false;
      }
      // The chat opens on the home composer's page, which starts from the
      // shared new-chat choices: hand it the choices made here instead. Work,
      // a skill and Deep Research belong to this one send, travel in the
      // handoff, and are cleared after it, as the composer clears its own.
      handOverComposerScope(projectComposerScope(project.id), {
        workMode: 'chat',
        selectedSkillName: null,
        researchEnabled: false,
      });
      setActiveProject(project.id);
      router.push(projectChatHandoffHref(project.id, handoffId));
    },
    [project, router, setActiveProject],
  );

  const handleUpgradeRequest = useCallback(
    (targetTier?: UpgradeTarget | null, context?: UpgradeContext) =>
      openUpgrade((href) => upgradeRouter.push(href), {
        ...(targetTier ? { targetTier } : {}),
        ...(context?.reason ? { reason: context.reason } : {}),
      }),
    [upgradeRouter],
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      removeProject(id);
      router.push('/chat/projects');
    },
    [removeProject, router],
  );

  const headerPresentation = useMemo(() => {
    if (!project) return null;
    const record: ProjectRecord = {
      id: project.id,
      ownerUserId: project.ownerUserId ?? accountId ?? '',
      organizationId: project.organizationId,
      name: project.name,
      description: project.description ?? null,
      defaultPrivacyMode: project.defaultPrivacyMode ?? 'managed',
      defaultProviderMode: project.defaultProviderMode ?? 'ManagedGateway',
      allowedSurfaces: project.allowedSurfaces ?? [...SYNCED_APP_SURFACES],
      instructions: project.instructions ?? null,
      defaultModelId: project.defaultModelId,
      iconEmoji: project.iconEmoji ?? null,
      accentColor: normalizeAccent(project.accentColor),
      knowledgeFileCount: project.knowledgeFileCount,
      memberCount: project.memberCount,
      lastUsedAt: project.lastUsedAt ?? project.updatedAt,
      importedFrom: project.importedFrom ?? 'manual',
      isArchived: project.isArchived,
      metadata: project.metadata,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    };
    return summarizeProjectHeader({ project: record });
  }, [accountId, project]);

  const projectResolutionKey = accountId && projectId ? `${accountId}:${projectId}` : null;

  useEffect(() => {
    if (projectStatus !== 'ready' || project || !projectId || !projectResolutionKey) {
      return;
    }

    let cancelled = false;
    setProjectResolution({ key: projectResolutionKey, status: 'loading' });
    void webManagedCloudProjects
      .getProject(projectId)
      .then((resolvedProject) => {
        if (cancelled) return;
        if (!useProjectStore.getState().projects.some((candidate) => candidate.id === projectId)) {
          addProject(resolvedProject);
        }
        setProjectResolution(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const status =
          error && typeof error === 'object' && typeof Reflect.get(error, 'status') === 'number'
            ? (Reflect.get(error, 'status') as number)
            : null;
        setProjectResolution({
          key: projectResolutionKey,
          status: status === 404 ? 'not-found' : 'error',
          error: status === 404 ? undefined : 'Project could not be loaded.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    addProject,
    project,
    projectId,
    projectResolutionAttempt,
    projectResolutionKey,
    projectStatus,
  ]);

  const currentProjectResolution =
    projectResolution?.key === projectResolutionKey ? projectResolution : null;

  if (
    projectStatus === 'loading' ||
    projectStatus === 'idle' ||
    (projectStatus === 'ready' &&
      !project &&
      (!currentProjectResolution || currentProjectResolution.status === 'loading'))
  ) {
    return (
      <WebAppShell>
        <section
          role="status"
          aria-label="Loading project"
          data-design="agi"
          style={{
            minHeight: '100%',
            background: 'hsl(var(--background))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--agi-ink-2)',
            fontSize: 14,
          }}
        >
          Loading project...
        </section>
      </WebAppShell>
    );
  }

  if (projectStatus === 'error') {
    return (
      <WebAppShell>
        <section
          data-design="agi"
          style={{
            minHeight: '100%',
            background: 'hsl(var(--background))',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--space-3)',
            color: 'var(--agi-ink-2)',
            fontSize: 14,
          }}
        >
          <p role="alert">{projectError ?? 'Projects could not be loaded.'}</p>
          <button
            type="button"
            onClick={retryProjects}
            style={{
              border: '1px solid var(--agi-rule-strong)',
              background: 'transparent',
              color: 'var(--agi-ink-2)',
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--corner-field)',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </section>
      </WebAppShell>
    );
  }

  if (!project && currentProjectResolution?.status === 'error') {
    return (
      <WebAppShell>
        <section
          data-design="agi"
          style={{
            minHeight: '100%',
            background: 'hsl(var(--background))',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--space-3)',
            color: 'var(--agi-ink-2)',
            fontSize: 14,
          }}
        >
          <p role="alert">{currentProjectResolution.error}</p>
          <button
            type="button"
            onClick={() => {
              setProjectResolution(null);
              setProjectResolutionAttempt((attempt) => attempt + 1);
            }}
            style={{
              border: '1px solid var(--agi-rule-strong)',
              background: 'transparent',
              color: 'var(--agi-ink-2)',
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--corner-field)',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </section>
      </WebAppShell>
    );
  }

  if (!project || !headerPresentation) {
    return (
      <WebAppShell>
        <section
          data-design="agi"
          className="px-8 py-12 max-md:px-4 max-md:pt-6"
          style={{
            minHeight: '100%',
            background: 'hsl(var(--background))',
            color: 'hsl(var(--foreground))',
          }}
        >
          <div style={{ maxWidth: 680, margin: '0 auto' }}>
            <button
              type="button"
              onClick={() => router.push('/chat/projects')}
              style={{
                border: '1px solid var(--agi-rule-strong)',
                background: 'transparent',
                color: 'var(--agi-ink-2)',
                padding: 'var(--space-2) var(--space-3)',
                borderRadius: 'var(--corner-field)',
                fontSize: 14,
                cursor: 'pointer',
              }}
              data-testid="project-detail-back"
            >
              Back to projects
            </button>
            <h1
              style={{
                fontFamily: 'var(--sans)',
                fontSize: 22,
                color: 'hsl(var(--foreground))',
                margin: 'var(--space-5) 0 var(--space-2)',
              }}
            >
              Project not found
            </h1>
            <p style={{ fontSize: 14, color: 'var(--agi-ink-2)', margin: 0 }}>
              {projectStatus === 'signed-out'
                ? 'Sign in to view this cloud project.'
                : 'This cloud project does not exist, is unavailable to this account, or was deleted.'}
            </p>
          </div>
        </section>
      </WebAppShell>
    );
  }

  return (
    <WebAppShell>
      <section
        data-design="agi"
        style={{
          minHeight: '100%',
          background: 'hsl(var(--background))',
          color: 'hsl(var(--foreground))',
        }}
      >
        {/* Single centered column, ChatGPT-style */}
        <div
          className="px-6 max-md:px-4"
          style={{
            maxWidth: 720,
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '100%',
          }}
        >
          {/* ---------------------------------------------------------------- */}
          {/* Top bar: back + project actions                                  */}
          {/* ---------------------------------------------------------------- */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 'var(--space-4) 0 0',
              flexShrink: 0,
            }}
          >
            {/* Back button */}
            <button
              type="button"
              onClick={() => router.push('/chat/projects')}
              aria-label="Back to projects"
              data-testid="project-detail-back"
              title="Back to projects"
              className="h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 'var(--corner-field)',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                color: 'var(--agi-ink-2)',
                fontSize: 16,
              }}
            >
              &larr;
            </button>

            {/* Right side: project actions. Model choice belongs to the actual
                send-owning composer below, so this page never presents a
                second selector backed by a different store. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              {/* "..." overflow menu */}
              <div ref={menuRef} style={{ position: 'relative' }}>
                <button
                  ref={menuTriggerRef}
                  type="button"
                  aria-label="Project options"
                  data-testid="project-detail-menu-btn"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 'var(--corner-field)',
                    border: '1px solid var(--agi-rule)',
                    background: menuOpen ? 'var(--agi-bg-3)' : 'transparent',
                    cursor: 'pointer',
                    color: 'var(--agi-ink-2)',
                    transition: 'background 0.12s, color 0.12s',
                  }}
                  onMouseEnter={(e) => {
                    if (!menuOpen)
                      (e.currentTarget as HTMLButtonElement).style.background = 'var(--agi-bg-3)';
                  }}
                  onMouseLeave={(e) => {
                    if (!menuOpen)
                      (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                  }}
                >
                  <MoreHorizontal style={{ width: 18, height: 18 }} aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div
                    ref={menuPanelRef}
                    role="menu"
                    data-testid="project-detail-menu"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      right: 0,
                      minWidth: 180,
                      background: 'var(--agi-bg)',
                      border: '1px solid var(--agi-rule-strong)',
                      borderRadius: 'var(--corner-menu)',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.18)',
                      overflow: 'hidden',
                      zIndex: 'var(--z-popover)',
                    }}
                  >
                    {isHealthSpace ? null : (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="project-detail-menu-share"
                        onClick={() => {
                          setMenuOpen(false);
                          setShareOpen(true);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 'var(--space-3)',
                          width: '100%',
                          padding: 'var(--space-3) var(--space-4)',
                          background: 'transparent',
                          border: 0,
                          textAlign: 'start',
                          fontSize: 14,
                          color: 'hsl(var(--foreground))',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background =
                            'var(--agi-bg-3)';
                        }}
                        onMouseLeave={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                        }}
                      >
                        <Share2
                          style={{ width: 15, height: 15, color: 'var(--agi-ink-2)' }}
                          aria-hidden="true"
                        />
                        Share
                      </button>
                    )}

                    {canEditProject ? (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="project-detail-menu-settings"
                        onClick={() => {
                          setMenuOpen(false);
                          setSettingsOpen(true);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 'var(--space-3)',
                          width: '100%',
                          padding: 'var(--space-3) var(--space-4)',
                          background: 'transparent',
                          border: 0,
                          textAlign: 'start',
                          fontSize: 14,
                          color: 'hsl(var(--foreground))',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background =
                            'var(--agi-bg-3)';
                        }}
                        onMouseLeave={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                        }}
                      >
                        <Settings2
                          style={{ width: 15, height: 15, color: 'var(--agi-ink-2)' }}
                          aria-hidden="true"
                        />
                        Project settings
                      </button>
                    ) : null}

                    {isSharedProject ? null : (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="project-detail-menu-pin"
                        onClick={() => {
                          setMenuOpen(false);
                          if (projectId) toggleStar(projectId);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 'var(--space-3)',
                          width: '100%',
                          padding: 'var(--space-3) var(--space-4)',
                          background: 'transparent',
                          border: 0,
                          textAlign: 'start',
                          fontSize: 14,
                          color: 'hsl(var(--foreground))',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background =
                            'var(--agi-bg-3)';
                        }}
                        onMouseLeave={(e) => {
                          (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                        }}
                      >
                        {project.starred ? (
                          <PinOff
                            style={{ width: 15, height: 15, color: 'var(--agi-ink-2)' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <Pin
                            style={{ width: 15, height: 15, color: 'var(--agi-ink-2)' }}
                            aria-hidden="true"
                          />
                        )}
                        {project.starred ? 'Unpin project' : 'Pin project'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Hero: project icon + name                                        */}
          {/* ---------------------------------------------------------------- */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              padding: 'var(--space-7) 0 var(--space-6)',
              flexShrink: 0,
            }}
          >
            <div
              ref={appearanceRef}
              style={{ position: 'relative', marginBottom: 'var(--space-3)' }}
            >
              {(() => {
                const TriggerIcon = resolveProjectIcon(
                  hasKnownProjectIcon(project.iconEmoji) ? project.iconEmoji : null,
                );
                const badge = {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 56,
                  height: 56,
                  borderRadius: 'var(--corner-panel)',
                  border: 'none',
                  background: `${resolveProjectAccentHex(project.accentColor)}22`,
                } as const;
                const glyph = (
                  <span
                    style={{
                      display: 'flex',
                      width: 28,
                      height: 28,
                      color: resolveProjectAccentHex(project.accentColor),
                    }}
                  >
                    <TriggerIcon className="h-[28px] w-[28px]" aria-hidden="true" />
                  </span>
                );
                return !canEditProject ? (
                  <div data-testid="project-appearance-static" style={badge}>
                    {glyph}
                  </div>
                ) : (
                  <button
                    ref={appearanceTriggerRef}
                    type="button"
                    onClick={() => setAppearancePickerOpen((open) => !open)}
                    aria-label="Change project icon and colour"
                    aria-expanded={appearancePickerOpen}
                    aria-haspopup="true"
                    data-testid="project-appearance-trigger"
                    style={{ ...badge, cursor: 'pointer' }}
                  >
                    {glyph}
                  </button>
                );
              })()}

              {appearancePickerOpen && canEditProject && (
                <div
                  role="dialog"
                  aria-label="Project icon and colour"
                  data-testid="project-appearance-picker"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: 272,
                    padding: 'var(--space-3)',
                    borderRadius: 'var(--corner-surface)',
                    border: '1px solid var(--agi-rule-strong)',
                    background: 'var(--agi-bg)',
                    boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
                    zIndex: 'var(--z-popover)',
                    textAlign: 'start',
                  }}
                >
                  <p
                    style={{
                      margin: '0 0 var(--space-2)',
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--agi-ink-2)',
                    }}
                  >
                    Colour
                  </p>
                  <div
                    role="listbox"
                    aria-label="Project colour"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 'var(--space-2)',
                      marginBottom: 'var(--space-3)',
                    }}
                  >
                    {PROJECT_ACCENT_REGISTRY.map((accent) => (
                      <button
                        key={accent.id}
                        type="button"
                        role="option"
                        aria-selected={project.accentColor === accent.id}
                        aria-label={accent.label}
                        title={accent.label}
                        onClick={() =>
                          void handleUpdateAppearance({
                            accentColor: accent.id as ProjectAccentColor,
                          })
                        }
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: '50%',
                          cursor: 'pointer',
                          background: accent.hex,
                          border:
                            project.accentColor === accent.id
                              ? '2px solid var(--agi-ink)'
                              : '2px solid transparent',
                          padding: 0,
                        }}
                      />
                    ))}
                    <label
                      title="Custom colour"
                      style={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        cursor: 'pointer',
                        border: '2px dashed var(--agi-rule-strong)',
                        background: CUSTOM_SWATCH_GRADIENT,
                      }}
                    >
                      <input
                        type="color"
                        aria-label="Custom colour"
                        onChange={(e) =>
                          void handleUpdateAppearance({
                            accentColor: nearestProjectAccentId(
                              e.target.value,
                            ) as ProjectAccentColor,
                          })
                        }
                        style={{
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          opacity: 0,
                          cursor: 'pointer',
                        }}
                      />
                    </label>
                  </div>

                  <p
                    style={{
                      margin: '0 0 var(--space-2)',
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--agi-ink-2)',
                    }}
                  >
                    Icon
                  </p>
                  <div
                    role="listbox"
                    aria-label="Project icon"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(6, 1fr)',
                      gap: 'var(--space-1)',
                      marginBottom: 'var(--space-3)',
                    }}
                  >
                    {PROJECT_ICON_REGISTRY.map((entry) => {
                      const isSelected = (project.iconEmoji ?? 'folder') === entry.id;
                      const Icon = entry.Icon;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          aria-label={entry.label}
                          title={entry.label}
                          onClick={() => void handleUpdateAppearance({ iconEmoji: entry.id })}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 32,
                            height: 32,
                            border: 'none',
                            borderRadius: 'var(--corner-field)',
                            cursor: 'pointer',
                            background: isSelected ? 'var(--agi-bg-3)' : 'transparent',
                            color: isSelected
                              ? resolveProjectAccentHex(project.accentColor)
                              : 'var(--agi-ink-2)',
                          }}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      borderTop: '1px solid var(--agi-rule-strong)',
                      marginTop: 'var(--space-1)',
                      paddingTop: 'var(--space-2)',
                    }}
                  >
                    <button
                      type="button"
                      data-testid="project-appearance-close"
                      onClick={() => {
                        setAppearancePickerOpen(false);
                        appearanceTriggerRef.current?.focus();
                      }}
                      style={{
                        display: 'flex',
                        width: '100%',
                        alignItems: 'center',
                        gap: 'var(--space-2)',
                        padding: 'var(--space-2) var(--space-1)',
                        border: 'none',
                        borderRadius: 'var(--corner-field)',
                        background: 'transparent',
                        color: 'var(--agi-ink-2)',
                        fontSize: 14,
                        cursor: 'pointer',
                        textAlign: 'start',
                      }}
                    >
                      <X style={{ width: 14, height: 14 }} aria-hidden="true" />
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
            <h1
              style={{
                fontFamily: 'var(--sans)',
                fontSize: 26,
                fontWeight: 600,
                color: 'hsl(var(--foreground))',
                margin: 0,
              }}
            >
              {project.name}
            </h1>
            {isSharedProject ? (
              <span
                data-testid="project-shared-badge"
                style={{
                  alignSelf: 'flex-start',
                  marginTop: 'var(--space-2)',
                  fontSize: 14,
                  padding: 'var(--space-1) var(--space-2)',
                  borderRadius: 'var(--corner-pill)',
                  border: '1px solid var(--agi-rule)',
                  color: 'var(--agi-ink-2)',
                }}
              >
                {canEditProject ? 'Shared with you · you can edit' : 'Shared with you'}
              </span>
            ) : null}
            {isSharedProject ? (
              <p
                data-testid="project-shared-explanation"
                style={{
                  margin: 'var(--space-2) 0 0',
                  maxWidth: 540,
                  fontSize: 14,
                  lineHeight: 1.5,
                  color: 'var(--agi-ink-2)',
                }}
              >
                This project&rsquo;s instructions and files are shared with you. Your chats and
                memories here stay private to you.
              </p>
            ) : null}
            {isHealthSpace ? (
              <p
                data-testid="project-health-explanation"
                style={{
                  margin: 'var(--space-2) 0 0',
                  maxWidth: 540,
                  fontSize: 14,
                  lineHeight: 1.5,
                  color: 'var(--agi-ink-2)',
                }}
              >
                Health stays out of your other chats, and only uses models that keep chats out of
                training.{' '}
                <Link
                  href={HEALTH_RECORDS_HREF}
                  style={{
                    color: 'var(--agi-ink)',
                    textDecoration: 'underline',
                    textUnderlineOffset: 2,
                  }}
                >
                  Connect health records
                </Link>
              </p>
            ) : null}

            {/* Optional project description / instructions summary */}
            {headerPresentation && (
              <div style={{ marginTop: 'var(--space-2)', maxWidth: 540 }}>
                <ProjectHeader compact presentation={headerPresentation} />
              </div>
            )}
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Composer                                                         */}
          {/* ---------------------------------------------------------------- */}
          <div
            data-testid="project-detail-composer"
            style={{ flexShrink: 0, marginBottom: 'var(--space-6)' }}
          >
            <ChatComposerNew
              onSend={handleProjectSend}
              onUpgradeRequest={handleUpgradeRequest}
              projectId={project.id}
              toggleScope={projectComposerScope(project.id)}
              placeholder={`New chat in ${project.name}`}
            />
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Capacity banner                                                  */}
          {/* ---------------------------------------------------------------- */}
          {projectConversations.length >= MAX_CONVERSATIONS_WARN && (
            <div
              role="alert"
              className="rounded-lg border border-warning-fill/40 bg-warning-fill/10 text-warning-text"
              style={{
                marginBottom: 'var(--space-4)',
                padding: 'var(--space-2) var(--space-3)',
                fontSize: 14,
                lineHeight: 1.5,
                flexShrink: 0,
              }}
            >
              This project has {hasMoreProjectChats ? 'at least ' : ''}
              {projectConversations.length} conversations. Consider archiving older ones for
              performance.
            </div>
          )}

          {/* ---------------------------------------------------------------- */}
          {/* Chats / Sources tab bar                                          */}
          {/* ---------------------------------------------------------------- */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              borderBottom: '1px solid var(--agi-rule)',
              flexShrink: 0,
              marginBottom: 0,
              overflowX: 'auto',
            }}
            role="tablist"
            aria-label="Project tabs"
          >
            {TAB_ORDER.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`project-detail-tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`project-detail-panel-${t}`}
                onClick={() => (t === tab ? undefined : confirmNavigation(() => setTab(t)))}
                data-testid={`project-detail-tab-${t}`}
                style={{
                  padding: 'var(--space-3) clamp(var(--space-2), 2vw, var(--space-4))',
                  flexShrink: 0,
                  background: 'transparent',
                  border: 'none',
                  borderBottom:
                    tab === t ? '2px solid var(--color-primary)' : '2px solid transparent',
                  color: tab === t ? 'var(--agi-ink)' : 'var(--agi-ink-2)',
                  fontSize: 14,
                  fontWeight: tab === t ? 600 : 400,
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                  whiteSpace: 'nowrap',
                  marginBottom: 'calc(var(--stroke-hairline) * -1)',
                  transition: 'color 0.15s, border-color 0.15s',
                }}
              >
                {TAB_LABEL[t]}
              </button>
            ))}
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* Tab content                                                      */}
          {/* ---------------------------------------------------------------- */}
          <div
            style={{ flex: 1, paddingTop: 'var(--space-5)', paddingBottom: 'var(--space-7)' }}
            role="tabpanel"
            id={`project-detail-panel-${tab}`}
            aria-labelledby={`project-detail-tab-${tab}`}
            data-testid={`project-detail-panel-${tab}`}
          >
            {tab === 'chats' ? (
              projectChatsLoading ? (
                <p
                  role="status"
                  style={{ color: 'var(--agi-ink-2)', fontSize: 14, textAlign: 'center' }}
                >
                  Loading chats...
                </p>
              ) : projectChatsError ? (
                <div style={{ textAlign: 'center', padding: 'var(--space-6) var(--space-4)' }}>
                  <p role="alert" style={{ color: 'var(--agi-ink-2)', fontSize: 14 }}>
                    {projectChatsError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void retryProjectChats()}
                    style={{
                      border: '1px solid var(--agi-rule-strong)',
                      background: 'transparent',
                      color: 'var(--agi-ink-2)',
                      padding: 'var(--space-2) var(--space-3)',
                      borderRadius: 'var(--corner-field)',
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    Retry
                  </button>
                </div>
              ) : projectConversations.length === 0 ? (
                <EmptyChatsState projectName={project.name} />
              ) : (
                <>
                  <ul
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 'var(--space-2)',
                      padding: 0,
                      margin: 0,
                    }}
                  >
                    {projectConversations.map((conversation) => {
                      const title =
                        conversation.title && conversation.title !== 'New Chat'
                          ? conversation.title
                          : (conversation.title ?? 'Untitled chat');
                      const dateLabel = formatChatDate(conversation.updatedAt);
                      return (
                        <li
                          key={conversation.id}
                          style={{
                            listStyle: 'none',
                            border: '1px solid var(--agi-rule)',
                            borderRadius: 'var(--corner-menu)',
                            overflow: 'hidden',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveProject(project.id);
                              router.push(`/chat/${encodeURIComponent(conversation.id)}`);
                            }}
                            title={title}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 'var(--space-3)',
                              width: '100%',
                              background: 'transparent',
                              border: 0,
                              padding: 'var(--space-3) var(--space-4)',
                              textAlign: 'start',
                              cursor: 'pointer',
                            }}
                            onMouseEnter={(e) => {
                              (e.currentTarget as HTMLButtonElement).style.background =
                                'var(--agi-bg-3)';
                            }}
                            onMouseLeave={(e) => {
                              (e.currentTarget as HTMLButtonElement).style.background =
                                'transparent';
                            }}
                          >
                            <span
                              style={{
                                color: 'var(--color-foreground)',
                                fontSize: 14,
                                fontWeight: 500,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                minWidth: 0,
                                flex: 1,
                              }}
                            >
                              {title}
                            </span>
                            {dateLabel && (
                              <span
                                style={{
                                  color: 'var(--agi-ink-2)',
                                  fontSize: 14,
                                  flexShrink: 0,
                                }}
                              >
                                {dateLabel}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {hasMoreProjectChats && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'center',
                        marginTop: 'var(--space-4)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void loadMoreProjectChats()}
                        disabled={isLoadingMoreProjectChats}
                        style={{
                          border: '1px solid var(--agi-rule-strong)',
                          background: 'transparent',
                          color: 'var(--agi-ink-2)',
                          padding: 'var(--space-2) var(--space-3)',
                          borderRadius: 'var(--corner-field)',
                          fontSize: 14,
                          cursor: isLoadingMoreProjectChats ? 'default' : 'pointer',
                          opacity: isLoadingMoreProjectChats ? 0.6 : 1,
                        }}
                      >
                        {isLoadingMoreProjectChats ? 'Loading...' : 'Load more chats'}
                      </button>
                    </div>
                  )}
                </>
              )
            ) : tab === 'artifacts' ? (
              <ProjectArtifactsPanel projectId={project.id} projectName={project.name} />
            ) : tab === 'work' ? (
              <ProjectWorkPanel
                projectId={project.id}
                projectName={project.name}
                onUpgradeRequest={handleUpgradeRequest}
              />
            ) : tab === 'sources' ? (
              <>
                <ProjectStudio
                  onCreate={({ prompt, officeCreationEnabled }) =>
                    handleProjectSend(prompt, undefined, undefined, {
                      workMode: CLOUD_WORK_MODE_AUTO,
                      projectId: project.id,
                      ...(officeCreationEnabled ? { officeCreationEnabled: true } : {}),
                    })
                  }
                />
                <ProjectNotes
                  projectId={project.id}
                  readOnly={!canEditProject}
                  onSaved={() => setSourcesRevision((revision) => revision + 1)}
                />
                <SourcesPanel
                  key={sourcesRevision}
                  projectId={project.id}
                  access={projectSourceAccess(project)}
                />
              </>
            ) : billingIsLoading || !billingInitialized ? (
              <SchedulesEntitlementLoading />
            ) : (
              <SchedulesPage
                scope={{ projectId: project.id, projectName: project.name }}
                subscriptionTier={subscriptionTier}
                onOpenChat={(conversationId) => router.push(conversationHref(conversationId))}
              />
            )}
          </div>
        </div>

        {shareOpen && project ? (
          <ProjectShareDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            projectId={project.id}
            projectName={project.name}
            isOwner={!isSharedProject}
          />
        ) : null}

        {/* Project Settings Modal */}
        {settingsOpen && (
          <ProjectSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            project={project}
            onUpdate={updateProject}
            onDuplicated={retryProjects}
            onDelete={handleDeleteProject}
          />
        )}
      </section>
    </WebAppShell>
  );
}

interface EmptyChatsStateProps {
  projectName: string;
}

function EmptyChatsState({ projectName }: EmptyChatsStateProps) {
  return (
    <div style={{ textAlign: 'center', padding: 'var(--space-7) var(--space-4)' }}>
      <p
        style={{
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--agi-ink)',
          margin: '0 0 var(--space-2)',
        }}
      >
        No chats yet
      </p>
      <p
        style={{
          fontSize: 14,
          color: 'var(--agi-ink-2)',
          margin: '0 auto',
          maxWidth: 400,
          lineHeight: 1.55,
        }}
      >
        Chats in {projectName} will live here.
      </p>
    </div>
  );
}

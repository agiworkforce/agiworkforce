'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProjectGallery, ProjectCard, useProjectCardFocus } from '@agiworkforce/unified-chat';
import type { Project, ProjectGalleryCreateInput } from '@agiworkforce/unified-chat';
import { useRouter, useSearchParams } from 'next/navigation';
import { CreateProjectDialog } from '@features/chat/components/dialogs/CreateProjectDialog';
import { ProjectSettingsDialog } from '@features/projects/components/ProjectSettingsDialog';
import { ProjectShareDialog } from '@features/projects/components/ProjectShareDialog';
import { useManagedCloudProjects, useProjectStore } from '@features/projects';
import { webManagedCloudProjects } from '@/features/projects/services/managed-cloud-projects';
import { subscribeNewProject } from '@shared/lib/new-project-command';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { toast } from 'sonner';
import { toUserMessage } from '@/lib/user-error-message';
import { ChevronDown, Check } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
  Button,
  EmptyState,
  PageFrame,
  PageHeader,
} from '@agiworkforce/ui';

type SortMode = 'updated' | 'created' | 'name' | 'starred';

const SORT_LABELS: Record<SortMode, string> = {
  updated: 'Updated (newest)',
  created: 'Created (newest)',
  name: 'Name (A-Z)',
  starred: 'Starred first',
};

function projectPath(project: Pick<Project, 'id'>): string {
  return `/chat/projects/${encodeURIComponent(project.id)}`;
}

function sortProjects(projects: Project[], mode: SortMode): Project[] {
  const active = projects.filter((p) => !p.isArchived);
  return [...active].sort((a, b) => {
    switch (mode) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'created':
        return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
      case 'starred':
        if ((b.starred ?? false) !== (a.starred ?? false)) {
          return (b.starred ? 1 : 0) - (a.starred ? 1 : 0);
        }
        return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
      case 'updated':
      default:
        return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
    }
  });
}

export default function ProjectsPage() {
  const router = useRouter();
  const updateProject = useProjectStore((s) => s.updateProject);
  const revertProject = useProjectStore((s) => s.revertProject);
  const addProject = useProjectStore((s) => s.addProject);
  const removeProject = useProjectStore((s) => s.removeProject);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);
  const {
    projects,
    status: projectStatus,
    error: projectError,
    hasMore: hasMoreProjects,
    isLoadingMore: isLoadingMoreProjects,
    loadMore: loadMoreProjects,
    retry,
  } = useManagedCloudProjects();

  const [editProject, setEditProject] = useState<Project | null>(null);
  const searchParams = useSearchParams();
  const createAsked = searchParams.get('new') === '1';
  const [createOpen, setCreateOpen] = useState(createAsked);
  // "New project" in the sidebar asks through the address, also while this page is already open.
  // Taking the request out again lets the next one count, and a reload does not repeat it.
  useEffect(() => {
    if (!createAsked) return;
    setCreateOpen(true);
    router.replace('/chat/projects', { scroll: false });
  }, [createAsked, router]);
  useEffect(() => subscribeNewProject(() => setCreateOpen(true)), []);
  const [sortMode, setSortMode] = useState<SortMode>('updated');

  const sortedProjects = useMemo(() => sortProjects(projects, sortMode), [projects, sortMode]);
  const [showArchived, setShowArchived] = useState(false);
  const archivedProjects = useMemo(
    () =>
      projects
        .filter((p) => p.isArchived)
        .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [projects],
  );
  const displayProjects = showArchived ? archivedProjects : sortedProjects;
  const cardsRef = useRef<HTMLElement | null>(null);
  const archivedToggleRef = useRef<HTMLButtonElement | null>(null);
  const sortRef = useRef<HTMLButtonElement | null>(null);
  const cardLeaves = useProjectCardFocus(
    displayProjects,
    cardsRef,
    () => archivedToggleRef.current ?? sortRef.current,
  );

  const handleCreateProject = useCallback(
    async (input: ProjectGalleryCreateInput): Promise<Project> => {
      return webManagedCloudProjects.createProject(input);
    },
    [],
  );

  const handleArchiveProjectServer = useCallback(
    async (project: Project, alreadyRemovedFromView: boolean) => {
      if (!alreadyRemovedFromView) {
        updateProject(project.id, { isArchived: true });
      }
      try {
        await webManagedCloudProjects.updateProject(project.id, { isArchived: true });
        if (useProjectStore.getState().activeProjectId === project.id) setActiveProject(null);
      } catch (error) {
        revertProject(project.id, { isArchived: false, updatedAt: project.updatedAt });
        toast.error(toUserMessage(error, 'Failed to archive project'));
      }
    },
    [revertProject, setActiveProject, updateProject],
  );

  const handleUnarchiveProjectServer = useCallback(
    async (project: Project) => {
      updateProject(project.id, { isArchived: false });
      try {
        await webManagedCloudProjects.updateProject(project.id, { isArchived: false });
      } catch (error) {
        revertProject(project.id, { isArchived: true, updatedAt: project.updatedAt });
        toast.error(toUserMessage(error, 'Failed to restore project'));
      }
    },
    [revertProject, updateProject],
  );

  const persistStar = useCallback(
    async (projectId: string, starred: boolean) => {
      try {
        await webManagedCloudProjects.updateProject(projectId, { starred });
      } catch (error) {
        revertProject(projectId, { starred: !starred });
        toast.error(toUserMessage(error, 'Failed to update star'));
      }
    },
    [revertProject],
  );

  const [shareTarget, setShareTarget] = useState<Project | null>(null);
  const handleShareProject = useCallback((project: Project) => setShareTarget(project), []);

  const handleDeleteProjectServer = useCallback(
    async (project: Project, alreadyRemovedFromView: boolean) => {
      try {
        await webManagedCloudProjects.deleteProject(project.id);
        if (!alreadyRemovedFromView) removeProject(project.id);
      } catch (error) {
        if (
          alreadyRemovedFromView &&
          !useProjectStore.getState().projects.some((candidate) => candidate.id === project.id)
        ) {
          addProject(project);
        }
        toast.error(toUserMessage(error, 'Failed to delete project'));
      }
    },
    [addProject, removeProject],
  );

  const useGallery = sortMode === 'updated' && !showArchived;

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
        <PageFrame>
          <PageHeader
            title="Projects"
            description="Keep related chats, files and instructions together."
            actions={
              <>
                {(showArchived || archivedProjects.length > 0) && (
                  <Button
                    ref={archivedToggleRef}
                    variant="outline"
                    data-testid="projects-show-archived-btn"
                    className="pointer-coarse:min-h-11"
                    onClick={() => setShowArchived((v) => !v)}
                    aria-pressed={showArchived}
                  >
                    {showArchived ? 'Active projects' : `Archived (${archivedProjects.length})`}
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      ref={sortRef}
                      variant="outline"
                      data-testid="projects-sort-btn"
                      className="pointer-coarse:min-h-11"
                    >
                      <span>Sort: {SORT_LABELS[sortMode]}</span>
                      <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="min-w-[180px]"
                    aria-label="Sort projects by"
                  >
                    {(Object.entries(SORT_LABELS) as [SortMode, string][]).map(([mode, label]) => (
                      <DropdownMenuItem
                        key={mode}
                        data-testid={`projects-sort-${mode}`}
                        onSelect={() => setSortMode(mode)}
                        className="flex items-center justify-between gap-3 text-[13px]"
                      >
                        <span
                          className={
                            sortMode === mode ? 'font-semibold text-foreground' : undefined
                          }
                        >
                          {label}
                        </span>
                        {sortMode === mode && (
                          <Check
                            className="h-3.5 w-3.5 text-[var(--color-primary)]"
                            aria-hidden="true"
                          />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                {/* The gallery ships its own New button. */}
                {!useGallery && projectStatus === 'ready' && (
                  <Button
                    data-testid="projects-new-btn"
                    className="pointer-coarse:min-h-11"
                    onClick={() => setCreateOpen(true)}
                  >
                    New project
                  </Button>
                )}
              </>
            }
          />

          <section ref={cardsRef} style={{ minHeight: 320 }}>
            {projectStatus === 'loading' || projectStatus === 'idle' ? (
              <div
                role="status"
                style={{
                  padding: 'var(--space-7) var(--space-4)',
                  textAlign: 'center',
                  color: 'var(--agi-ink-2)',
                }}
              >
                Loading projects…
              </div>
            ) : projectStatus === 'error' ? (
              <div style={{ padding: 'var(--space-7) var(--space-4)', textAlign: 'center' }}>
                <p role="alert" style={{ color: 'var(--agi-ink-2)', margin: '0 0 var(--space-3)' }}>
                  {projectError ?? 'Projects could not be loaded.'}
                </p>
                <button
                  type="button"
                  onClick={retry}
                  style={{
                    padding: 'var(--space-2) var(--space-4)',
                    border: '1px solid var(--agi-rule-strong)',
                    borderRadius: 'var(--corner-field)',
                    background: 'transparent',
                    color: 'var(--agi-ink-2)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Retry
                </button>
              </div>
            ) : projectStatus === 'signed-out' ? (
              <div
                style={{
                  padding: 'var(--space-7) var(--space-4)',
                  textAlign: 'center',
                  color: 'var(--agi-ink-2)',
                }}
              >
                Sign in to view your cloud projects.
              </div>
            ) : useGallery ? (
              <ProjectGallery
                title={null}
                description=""
                layout="grid"
                moreAvailable={hasMoreProjects}
                onCreate={handleCreateProject}
                projectHref={projectPath}
                onSelect={(project) => {
                  router.push(projectPath(project));
                }}
                onShareProject={handleShareProject}
                onEditProject={(project) => setEditProject(project)}
                onArchiveProject={(project) => {
                  void handleArchiveProjectServer(project, true);
                }}
                onDeleteProject={(project) => {
                  void handleDeleteProjectServer(project, true);
                }}
                onStarProject={(id, starred) => void persistStar(id, starred)}
              />
            ) : (
              <div>
                {displayProjects.length === 0 ? (
                  <EmptyState
                    title={showArchived ? 'No archived projects' : 'No projects yet'}
                    description={
                      showArchived
                        ? 'Projects you archive show up here.'
                        : 'A project keeps related chats, files and instructions together.'
                    }
                    action={
                      showArchived ? null : (
                        <Button
                          data-testid="projects-empty-new-btn"
                          className="pointer-coarse:min-h-11"
                          onClick={() => setCreateOpen(true)}
                        >
                          New project
                        </Button>
                      )
                    }
                  />
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))',
                      gap: 'var(--space-3)',
                    }}
                  >
                    {displayProjects.map((project) => (
                      <ProjectCard
                        key={project.id}
                        project={project}
                        href={projectPath(project)}
                        onSelect={(p) => {
                          setActiveProject(p.id);
                          router.push(projectPath(p));
                        }}
                        onShare={project.space === 'health' ? undefined : handleShareProject}
                        onEdit={(p) => setEditProject(p)}
                        onArchive={(p) => {
                          cardLeaves(p.id);
                          void handleArchiveProjectServer(p, false);
                        }}
                        onUnarchive={(p) => {
                          cardLeaves(p.id);
                          void handleUnarchiveProjectServer(p);
                        }}
                        onDelete={(p) => {
                          cardLeaves(p.id);
                          void handleDeleteProjectServer(p, false);
                        }}
                        onStarChange={(id, starred) => void persistStar(id, starred)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {hasMoreProjects && projects.length > 0 && (
              <div
                style={{ display: 'flex', justifyContent: 'center', marginTop: 'var(--space-4)' }}
              >
                <button
                  type="button"
                  data-testid="projects-load-more"
                  onClick={loadMoreProjects}
                  disabled={isLoadingMoreProjects}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 'var(--space-2)',
                    minHeight: 24,
                    padding: '0 var(--space-1)',
                    border: 0,
                    background: 'transparent',
                    color: 'var(--color-primary)',
                    fontSize: 12,
                    cursor: isLoadingMoreProjects ? 'default' : 'pointer',
                    opacity: isLoadingMoreProjects ? 0.7 : 1,
                  }}
                >
                  {isLoadingMoreProjects ? <Spinner size="sm" /> : null}
                  {isLoadingMoreProjects ? 'Loading projects' : 'Show more'}
                </button>
              </div>
            )}
          </section>
        </PageFrame>

        <CreateProjectDialog open={createOpen} onOpenChange={setCreateOpen} />

        {editProject && (
          <ProjectSettingsDialog
            open={!!editProject}
            onOpenChange={(open) => {
              if (!open) setEditProject(null);
            }}
            project={editProject}
            onUpdate={(id, updates) => updateProject(id, updates)}
            onDuplicated={addProject}
            onDelete={(id) => {
              cardLeaves(id);
              removeProject(id);
              setEditProject(null);
            }}
          />
        )}
        {shareTarget && (
          <ProjectShareDialog
            open={!!shareTarget}
            onOpenChange={(open) => {
              if (!open) setShareTarget(null);
            }}
            projectId={shareTarget.id}
            projectName={shareTarget.name}
            isOwner={!shareTarget.isOrgShared}
          />
        )}
      </section>
    </WebAppShell>
  );
}

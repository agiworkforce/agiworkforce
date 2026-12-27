import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SearchInput, Button, EmptyState } from '@agiworkforce/ui';
import { cn } from '../lib/utils';
import { useProjectCardFocus } from '../hooks/useProjectCardFocus';
import { useProjectStore } from '../stores/projectStore';
import { ProjectCard } from './ProjectCard';
import type { Project } from '../lib/types';

export interface ProjectGalleryProps {
  /** The projects to show, in this order. */
  projects: Project[];
  /** Whether these are the archived ones, which are not added to from here. */
  archived?: boolean;
  onSelect?: (project: Project) => void;
  /** Where each row links to, so the card is an anchor and not only a button. */
  projectHref?: (project: Project) => string;
  onNewProject: () => void;
  onShareProject?: (project: Project) => void;
  onEditProject?: (project: Project) => void;
  onArchiveProject?: (project: Project) => void;
  onUnarchiveProject?: (project: Project) => void;
  onDeleteProject?: (project: Project) => void;
  onStarProject?: (projectId: string, starred: boolean) => void;
  moreAvailable?: boolean;
  autoFocusSearch?: boolean;
  className?: string;
}

export function ProjectGallery({
  projects,
  archived = false,
  onSelect,
  projectHref,
  onNewProject,
  onShareProject,
  onEditProject,
  onArchiveProject,
  onUnarchiveProject,
  onDeleteProject,
  onStarProject,
  moreAvailable = false,
  autoFocusSearch = true,
  className,
}: ProjectGalleryProps) {
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);

  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const visibleProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (project) =>
        project.name.toLowerCase().includes(q) ||
        (project.description ?? '').toLowerCase().includes(q),
    );
  }, [projects, query]);

  useEffect(() => {
    if (!autoFocusSearch) return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    searchInputRef.current?.focus();
  }, [autoFocusSearch]);

  const clearSearch = useCallback(() => {
    setQuery('');
    searchInputRef.current?.focus();
  }, []);

  const handleSelect = useCallback(
    (project: Project) => {
      setActiveProject(project.id);
      onSelect?.(project);
    },
    [setActiveProject, onSelect],
  );

  const listRef = useRef<HTMLDivElement | null>(null);
  const cardLeaves = useProjectCardFocus(visibleProjects, listRef, () => searchInputRef.current);
  // The settings that open for a card can delete its project too.
  const mayLeave = (action?: (project: Project) => void) =>
    action &&
    ((project: Project) => {
      cardLeaves(project.id);
      action(project);
    });

  return (
    <div className={cn('flex h-full flex-col gap-4', className)}>
      <SearchInput
        ref={searchInputRef}
        aria-label="Search projects"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search projects"
      />

      <div ref={listRef} className="-m-1 flex-1 overflow-y-auto p-1">
        {visibleProjects.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {visibleProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                active={project.id === activeProjectId}
                {...(projectHref ? { href: projectHref(project) } : {})}
                onSelect={handleSelect}
                onShare={project.space === 'health' ? undefined : onShareProject}
                onEdit={mayLeave(onEditProject)}
                onArchive={mayLeave(onArchiveProject)}
                onUnarchive={mayLeave(onUnarchiveProject)}
                onDelete={mayLeave(onDeleteProject)}
                onStarChange={onStarProject}
              />
            ))}
          </div>
        ) : projects.length > 0 ? (
          <EmptyState
            title={
              moreAvailable
                ? 'No match in the projects loaded so far'
                : `No projects match "${query.trim()}"`
            }
            description="Try another name or description, or clear the search."
            action={
              <Button
                variant="outline"
                className="pointer-coarse:min-h-11"
                data-testid="projects-clear-search"
                onClick={clearSearch}
              >
                Clear search
              </Button>
            }
          />
        ) : archived ? (
          <EmptyState
            title="No archived projects"
            description="Projects you archive show up here."
          />
        ) : (
          <EmptyState
            title="No projects yet"
            description="A project keeps related chats, files and instructions together."
            action={{ label: 'New project', onClick: onNewProject }}
          />
        )}
      </div>
    </div>
  );
}

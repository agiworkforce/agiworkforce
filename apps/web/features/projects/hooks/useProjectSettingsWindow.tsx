'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useManagedCloudProjects, useProjectStore } from '@features/projects';

const ProjectSettingsDialog = dynamic(
  () =>
    import('../components/ProjectSettingsDialog').then((module) => module.ProjectSettingsDialog),
  { ssr: false },
);

/** The window behind Rename project and Project settings in the list, the same beside every page. */
export function useProjectSettingsWindow(): {
  openProjectSettings: (projectId: string) => void;
  projectSettingsWindow: ReactNode;
} {
  const { projects } = useManagedCloudProjects();
  const addProject = useProjectStore((state) => state.addProject);
  const updateProject = useProjectStore((state) => state.updateProject);
  const removeProject = useProjectStore((state) => state.removeProject);
  const [projectId, setProjectId] = useState<string | null>(null);
  const project = projectId === null ? undefined : projects.find(({ id }) => id === projectId);
  return {
    openProjectSettings: setProjectId,
    projectSettingsWindow: project ? (
      <ProjectSettingsDialog
        open
        onOpenChange={(open) => {
          if (!open) setProjectId(null);
        }}
        project={project}
        onUpdate={updateProject}
        onDuplicated={addProject}
        onDelete={(id) => {
          removeProject(id);
          setProjectId(null);
        }}
      />
    ) : null,
  };
}

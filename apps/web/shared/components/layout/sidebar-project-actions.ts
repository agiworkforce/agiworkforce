/**
 * Behaviour for the sidebar's project rows, shared by the two web shells
 * (WebChatPage and WebAppShell each mount their own `<Sidebar>`).
 */

import { toast } from 'sonner';
import { useProjectStore } from '@/features/projects/stores/project-store';
import { webManagedCloudProjects } from '@/features/projects/services/managed-cloud-projects';
import { toUserMessage } from '@/lib/user-error-message';

export interface SidebarProjectRow {
  id: string;
  name?: string;
  starred?: boolean;
  updatedAt: string;
}

export function projectHref(projectId: string): string {
  return `/chat/projects/${encodeURIComponent(projectId)}`;
}

export function projectNewChatHref(projectId: string): string {
  return `/chat?projectId=${encodeURIComponent(projectId)}`;
}

export const PROJECT_SHARE_QUERY_PARAM = 'share';

/**
 * Share from a sidebar row opens the project with its sharing dialog, where the
 * audience and invitations are set. Copying the bare project URL shared nothing:
 * the link opens only for someone who already has access.
 */
export function projectShareHref(projectId: string): string {
  return `${projectHref(projectId)}?${PROJECT_SHARE_QUERY_PARAM}=1`;
}

export async function toggleProjectPin(
  project: SidebarProjectRow,
  applyStarred: (projectId: string, starred: boolean) => void,
): Promise<void> {
  const previous = project.starred ?? false;
  applyStarred(project.id, !previous);
  try {
    await webManagedCloudProjects.updateProject(project.id, { starred: !previous });
  } catch (error) {
    useProjectStore.getState().revertProject(project.id, {
      starred: previous,
      updatedAt: project.updatedAt,
    });
    toast.error(toUserMessage(error, 'Failed to update pin'));
  }
}

export async function deleteProjectOptimistically<T extends SidebarProjectRow>(
  project: T,
  removeProject: (projectId: string) => void,
  restoreProject: (project: T) => void,
): Promise<void> {
  removeProject(project.id);
  try {
    await webManagedCloudProjects.deleteProject(project.id);
  } catch (error) {
    restoreProject(project);
    toast.error(toUserMessage(error, 'Failed to delete project'));
  }
}

import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: { updateProject: vi.fn(), deleteProject: vi.fn() },
}));
vi.mock('../KnowledgeFilesPanel', () => ({ KnowledgeFilesPanel: () => null }));
vi.mock('../ProjectMemoryPanel', () => ({ ProjectMemoryPanel: () => null }));

import { ProjectSettingsDialog } from '../ProjectSettingsDialog';
import type { Project } from '@features/projects/stores/project-store';

function renderDialog(iconEmoji?: string) {
  const project = {
    id: 'proj_icon',
    name: 'Launch plan',
    description: '',
    instructions: '',
    iconEmoji,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
  } as unknown as Project;
  render(
    <ProjectSettingsDialog
      open
      onOpenChange={vi.fn()}
      project={project}
      onUpdate={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
}

describe('ProjectSettingsDialog project icon', () => {
  it('draws a registry icon id as an icon and never prints its name', () => {
    renderDialog('folder');
    expect(screen.queryByText('folder')).toBeNull();
  });

  it('shows the folder a project without a picture has in the list', () => {
    const picture = () =>
      screen.getByRole('textbox', { name: 'Project name' }).parentElement?.querySelector('svg')
        ?.outerHTML;
    renderDialog('folder');
    const folder = picture();
    cleanup();
    renderDialog();

    expect(folder).toBeDefined();
    expect(picture()).toBe(folder);
  });

  it('still prints a legacy emoji', () => {
    renderDialog('🚀');
    expect(screen.getByText('🚀')).toBeTruthy();
  });
});

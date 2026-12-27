import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({ listProjects: vi.fn(), duplicateProject: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  useSession: () => ({ isLoaded: true, isSignedIn: true, userId: 'user-1' }),
}));
vi.mock('../services/managed-cloud-projects', () => ({ webManagedCloudProjects: service }));
vi.mock('../components/KnowledgeFilesPanel', () => ({ KnowledgeFilesPanel: () => null }));
vi.mock('../components/ProjectMemoryPanel', () => ({ ProjectMemoryPanel: () => null }));
vi.mock('../components/ProjectDefaultModelField', () => ({ ProjectDefaultModelField: () => null }));
vi.mock('../components/ProjectChatDefaultsField', () => ({ ProjectChatDefaultsField: () => null }));

import {
  resetManagedCloudProjectStore,
  useProjectStore,
  type Project,
} from '@features/projects/stores/project-store';
import { useProjectSettingsWindow } from './useProjectSettingsWindow';

type IdentityModule = typeof import('@/lib/identity/client');

const lisbon = { id: 'p1', name: 'Lisbon trip', instructions: '' } as Project;
const copy = { ...lisbon, id: 'p2', name: 'Lisbon trip (copy)' };

function List() {
  const { openProjectSettings, projectSettingsWindow } = useProjectSettingsWindow();
  return (
    <>
      <button type="button" onClick={() => openProjectSettings('p1')}>
        Project settings
      </button>
      {projectSettingsWindow}
    </>
  );
}

beforeEach(() => {
  resetManagedCloudProjectStore();
  service.listProjects.mockResolvedValue([lisbon]);
  service.duplicateProject.mockResolvedValue({ project: copy, copiedKnowledgeFiles: 0 });
});

it('keeps what was typed when the project is duplicated', async () => {
  render(<List />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Project settings' }));
  const instructions = await screen.findByLabelText('Instructions');
  fireEvent.change(instructions, { target: { value: 'Not saved yet' } });

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
  });

  expect(screen.getByLabelText('Instructions')).toBe(instructions);
  expect(instructions).toHaveValue('Not saved yet');
  expect(useProjectStore.getState().projects.map(({ id }) => id)).toEqual(['p1', 'p2']);
  expect(service.listProjects).toHaveBeenCalledTimes(1);
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PROJECT_NAME_MAX_LENGTH } from '@agiworkforce/cloud-contracts';

const createProject = vi.hoisted(() => vi.fn());

vi.mock('@/features/projects/services/managed-cloud-projects', () => ({
  webManagedCloudProjects: { createProject },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@features/projects/stores/project-store', () => ({
  useProjectStore: (selector: (state: unknown) => unknown) =>
    selector({ addProject: vi.fn() } as never),
}));

const { CreateProjectDialog } = await import('./CreateProjectDialog');
const { PROJECT_TEMPLATES } = await import('@/features/projects/data/project-templates');

function open() {
  return render(<CreateProjectDialog open onOpenChange={vi.fn()} onCreated={vi.fn()} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  createProject.mockResolvedValue({ id: 'project-1', name: 'Research' });
});

describe('CreateProjectDialog, templates', () => {
  it('offers every template', async () => {
    open();

    for (const template of PROJECT_TEMPLATES) {
      expect(await screen.findByRole('button', { name: template.label })).toBeInTheDocument();
    }
  });

  it('starts on Blank so the default path is unchanged', async () => {
    open();

    const blank = await screen.findByRole('button', { name: 'Blank' });
    expect(blank).toHaveAttribute('aria-pressed', 'true');
  });

  it('takes a name as long as the project contract allows', async () => {
    open();

    expect(await screen.findByLabelText('Project name')).toHaveAttribute(
      'maxLength',
      String(PROJECT_NAME_MAX_LENGTH),
    );
  });

  it('fills the name when the field is untouched', async () => {
    open();

    await userEvent.click(await screen.findByRole('button', { name: 'Research' }));

    expect(screen.getByLabelText('Project name')).toHaveValue('Research');
  });

  it('never overwrites a name the user typed', async () => {
    open();
    const input = await screen.findByLabelText('Project name');
    await userEvent.type(input, 'Q3 competitive analysis');

    await userEvent.click(screen.getByRole('button', { name: 'Research' }));

    expect(input).toHaveValue('Q3 competitive analysis');
  });

  it('replaces another template’s suggestion when switching', async () => {
    open();

    await userEvent.click(await screen.findByRole('button', { name: 'Research' }));
    await userEvent.click(screen.getByRole('button', { name: 'Writing' }));

    expect(screen.getByLabelText('Project name')).toHaveValue('Writing');
  });

  it('sends the template’s instructions with the create request', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Engineering' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalled());
    const payload = createProject.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload['name']).toBe('Engineering');
    expect(String(payload['instructions'])).toContain('codebase');
  });

  it('creates the named project when Create project is submitted', async () => {
    const onCreated = vi.fn();
    render(<CreateProjectDialog open onOpenChange={vi.fn()} onCreated={onCreated} />);

    await userEvent.type(await screen.findByLabelText('Project name'), 'Field notes');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalled());
    expect(createProject.mock.calls[0]?.[0]).toMatchObject({ name: 'Field notes' });
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'project-1' })),
    );
  });

  it('sends no description or instructions for Blank', async () => {
    open();
    await userEvent.type(await screen.findByLabelText('Project name'), 'Untitled work');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalled());
    const payload = createProject.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('instructions');
    expect(payload).not.toHaveProperty('description');
  });
});

async function settleNameAutofocus() {
  const name = await screen.findByLabelText('Project name');
  await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
  expect(name).toHaveFocus();
}

describe('CreateProjectDialog, description', () => {
  it('sends the description the user wrote', async () => {
    const user = userEvent.setup();
    open();
    await settleNameAutofocus();
    await user.type(screen.getByLabelText('Project name'), 'Q3 plan');
    await user.type(screen.getByLabelText('Description'), 'Pricing and launch work');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalled());
    const payload = createProject.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload['description']).toBe('Pricing and launch work');
  });

  it('prefers a typed description over the template one', async () => {
    const user = userEvent.setup();
    open();
    await settleNameAutofocus();
    await user.click(await screen.findByRole('button', { name: 'Research' }));
    await user.type(screen.getByLabelText('Description'), 'Competitor pricing');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalled());
    const payload = createProject.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload['description']).toBe('Competitor pricing');
  });

  it('sends no description for a blank project left empty', async () => {
    const user = userEvent.setup();
    open();
    await settleNameAutofocus();
    await user.type(screen.getByLabelText('Project name'), 'Scratch');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(createProject).toHaveBeenCalled());
    const payload = createProject.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('description');
  });
});

describe('CreateProjectDialog, quota recovery', () => {
  it('shows the actionable quota explanation and preserves the entered name for recovery', async () => {
    const message =
      'Your Free plan includes 1 project folder. Upgrade your plan to add more, or delete an existing folder to make room.';
    createProject.mockRejectedValueOnce(
      Object.assign(new Error(`HTTP 400: ${message}`), { status: 400 }),
    );
    open();
    await userEvent.type(await screen.findByLabelText('Project name'), 'Quarterly review');
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('alert')).not.toHaveTextContent('HTTP');
    expect(screen.getByLabelText('Project name')).toHaveValue('Quarterly review');
    expect(screen.getByRole('button', { name: 'Create project' })).toBeEnabled();
  });
});

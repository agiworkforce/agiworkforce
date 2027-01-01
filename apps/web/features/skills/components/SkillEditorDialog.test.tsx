import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkillEditorDialog } from './SkillEditorDialog';

describe('SkillEditorDialog', () => {
  it('renders empty fields and the create title in create mode', () => {
    render(<SkillEditorDialog open mode="create" onOpenChange={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'New skill' })).toBeTruthy();
    const form = screen.getByRole('form', { name: 'New skill' });
    const actions = screen.getByRole('group', { name: 'Skill actions' });
    expect(form).toContainElement(screen.getByLabelText('Name'));
    expect(form).toContainElement(actions);
    expect(actions).toContainElement(screen.getByRole('button', { name: 'Create skill' }));
    expect(screen.getByLabelText('Name')).toHaveValue('');
    expect(screen.getByLabelText('Description')).toHaveValue('');
    expect(screen.getByLabelText('Instructions')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Create skill' })).toBeTruthy();
  });

  // jsdom has no layout: this holds which part of the window scrolls, not where it is drawn.
  it('scrolls the fields and leaves the title, the errors and the buttons outside them', () => {
    render(
      <SkillEditorDialog
        open
        mode="create"
        submitError="That name is taken."
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    const scroller = screen.getByLabelText('Name').closest('.overflow-y-auto')!;

    expect(scroller).not.toBe(screen.getByRole('dialog'));
    expect(scroller).toHaveClass('relative', 'min-h-0');
    expect(scroller).toContainElement(screen.getByLabelText('Instructions'));
    expect(scroller).not.toContainElement(screen.getByRole('heading', { name: 'New skill' }));
    expect(scroller).not.toContainElement(screen.getByRole('alert'));
    expect(scroller).not.toContainElement(screen.getByRole('group', { name: 'Skill actions' }));
  });

  it('pre-fills fields from the existing skill in edit mode', () => {
    render(
      <SkillEditorDialog
        open
        mode="edit"
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        initialSkill={{
          name: 'release-notes',
          description: 'Draft release notes.',
          body: 'Summarize the diff.',
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Edit skill' })).toBeTruthy();
    const form = screen.getByRole('form', { name: 'Edit skill' });
    expect(form).toContainElement(screen.getByLabelText('Instructions'));
    expect(form).toContainElement(screen.getByRole('group', { name: 'Skill actions' }));
    expect(screen.getByLabelText('Name')).toHaveValue('release-notes');
    expect(screen.getByLabelText('Description')).toHaveValue('Draft release notes.');
    expect(screen.getByLabelText('Instructions')).toHaveValue('Summarize the diff.');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it('preserves edits when saving state changes with the same initial skill', () => {
    const skill = {
      name: 'release-notes',
      description: 'Draft release notes.',
      body: 'Summarize the diff.',
    };
    const props = { open: true, mode: 'edit' as const, onOpenChange: vi.fn(), onSubmit: vi.fn() };
    const { rerender } = render(<SkillEditorDialog {...props} initialSkill={{ ...skill }} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'weekly-release' } });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Write weekly release notes.' },
    });
    fireEvent.change(screen.getByLabelText('Instructions'), {
      target: { value: 'Group the changes by product area.' },
    });

    rerender(<SkillEditorDialog {...props} initialSkill={{ ...skill }} submitting />);

    expect(screen.getByLabelText('Name')).toHaveValue('weekly-release');
    expect(screen.getByLabelText('Description')).toHaveValue('Write weekly release notes.');
    expect(screen.getByLabelText('Instructions')).toHaveValue('Group the changes by product area.');

    rerender(
      <SkillEditorDialog
        {...props}
        initialSkill={{ ...skill }}
        submitError="Could not save this skill."
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save this skill.');
    expect(screen.getByLabelText('Name')).toHaveValue('weekly-release');
    expect(screen.getByLabelText('Description')).toHaveValue('Write weekly release notes.');
    expect(screen.getByLabelText('Instructions')).toHaveValue('Group the changes by product area.');
  });

  it('initializes new server content when another skill is loaded', () => {
    const props = { open: true, mode: 'edit' as const, onOpenChange: vi.fn(), onSubmit: vi.fn() };
    const { rerender } = render(
      <SkillEditorDialog
        {...props}
        initialSkill={{
          name: 'release-notes',
          description: 'Draft release notes.',
          body: 'Draft.',
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText('Instructions'), { target: { value: 'Unsaved edit.' } });

    rerender(
      <SkillEditorDialog
        {...props}
        initialSkill={{
          name: 'support-reply',
          description: 'Reply to support.',
          body: 'Be clear.',
        }}
      />,
    );

    expect(screen.getByLabelText('Name')).toHaveValue('support-reply');
    expect(screen.getByLabelText('Description')).toHaveValue('Reply to support.');
    expect(screen.getByLabelText('Instructions')).toHaveValue('Be clear.');
  });

  it('initializes the current instructions after they finish loading', () => {
    const skill = { name: 'release-notes', description: 'Draft release notes.', body: '' };
    const props = { open: true, mode: 'edit' as const, onOpenChange: vi.fn(), onSubmit: vi.fn() };
    const { rerender } = render(<SkillEditorDialog {...props} initialSkill={skill} bodyLoading />);

    rerender(
      <SkillEditorDialog {...props} initialSkill={{ ...skill, body: 'Loaded instructions.' }} />,
    );

    expect(screen.getByLabelText('Instructions')).toHaveValue('Loaded instructions.');
  });

  it('resets an unsaved draft when the editor opens again', () => {
    const skill = {
      name: 'release-notes',
      description: 'Draft release notes.',
      body: 'Summarize the diff.',
    };
    const props = { mode: 'edit' as const, onOpenChange: vi.fn(), onSubmit: vi.fn() };
    const { rerender } = render(<SkillEditorDialog {...props} open initialSkill={skill} />);
    fireEvent.change(screen.getByLabelText('Instructions'), { target: { value: 'Unsaved edit.' } });

    rerender(<SkillEditorDialog {...props} open={false} initialSkill={skill} />);
    rerender(<SkillEditorDialog {...props} open initialSkill={skill} />);

    expect(screen.getByLabelText('Instructions')).toHaveValue('Summarize the diff.');
  });

  it('shows a loading state instead of the body field while the current body loads', () => {
    render(
      <SkillEditorDialog open mode="edit" onOpenChange={vi.fn()} onSubmit={vi.fn()} bodyLoading />,
    );

    expect(screen.getByText('Loading current instructions…')).toBeTruthy();
    expect(screen.queryByLabelText('Instructions')).toBeNull();
  });

  it('blocks submit, says what is wrong under each field and moves to the first one', async () => {
    const onSubmit = vi.fn();
    render(<SkillEditorDialog open mode="create" onOpenChange={vi.fn()} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create skill' }));

    expect(await screen.findAllByRole('alert')).toHaveLength(3);
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Name is required.');
    expect(screen.getByLabelText('Name')).toBeInvalid();
    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(screen.getByLabelText('Instructions')).toHaveAccessibleDescription(
      'Skill instructions are required.',
    );
    expect(screen.getByText('Description is required.')).toBeTruthy();
    expect(screen.getByText('Skill instructions are required.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the trimmed draft once every field is valid', async () => {
    const onSubmit = vi.fn();
    render(<SkillEditorDialog open mode="create" onOpenChange={vi.fn()} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  release-notes  ' } });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: '  Draft release notes from a diff.  ' },
    });
    fireEvent.change(screen.getByLabelText('Instructions'), {
      target: { value: '  Summarize the diff into a changelog entry.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create skill' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: 'release-notes',
        description: 'Draft release notes from a diff.',
        body: 'Summarize the diff into a changelog entry.',
      }),
    );
  });

  it('shows a server submit error without discarding the draft', () => {
    render(
      <SkillEditorDialog
        open
        mode="create"
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        submitError='You already have a skill named "release-notes".'
      />,
    );

    expect(screen.getByText('You already have a skill named "release-notes".')).toBeTruthy();
  });

  it('fills every field from an imported SKILL.md instead of making the user retype it', async () => {
    render(<SkillEditorDialog open mode="create" onOpenChange={vi.fn()} onSubmit={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Import a SKILL.md file'), {
      target: {
        files: [
          new File(
            [
              '---\nname: release-notes\ndescription: Draft release notes.\n---\n\nSummarize the diff.\n',
            ],
            'SKILL.md',
            { type: 'text/markdown' },
          ),
        ],
      },
    });

    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('release-notes'));
    expect(screen.getByLabelText('Description')).toHaveValue('Draft release notes.');
    expect(screen.getByLabelText('Instructions')).toHaveValue('Summarize the diff.');
  });

  it('reports why an imported file is unusable and leaves the draft alone', async () => {
    render(<SkillEditorDialog open mode="create" onOpenChange={vi.fn()} onSubmit={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'kept-name' } });
    fireEvent.change(screen.getByLabelText('Import a SKILL.md file'), {
      target: {
        files: [
          new File(['# Just a heading\n\nSome prose.'], 'notes.md', { type: 'text/markdown' }),
        ],
      },
    });

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(/no SKILL.md frontmatter/)).toBeTruthy();
    expect(screen.getByLabelText('Name')).toHaveValue('kept-name');
  });

  it('refuses an imported SKILL.md with a frontmatter key an upload would refuse', async () => {
    render(<SkillEditorDialog open mode="create" onOpenChange={vi.fn()} onSubmit={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Import a SKILL.md file'), {
      target: {
        files: [
          new File(
            [
              '---\nname: release-notes\ndescription: Draft release notes.\nwhen_to_use: Always.\n---\n\nSummarize the diff.\n',
            ],
            'SKILL.md',
            { type: 'text/markdown' },
          ),
        ],
      },
    });

    expect(
      await screen.findByText(/Unexpected key\(s\) in SKILL.md frontmatter: when_to_use/),
    ).toBeTruthy();
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('calls onOpenChange(false) when Cancel is clicked', () => {
    const onOpenChange = vi.fn();
    render(<SkillEditorDialog open mode="create" onOpenChange={onOpenChange} onSubmit={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shares the saved skill with the workspace only after confirming', async () => {
    const onShare = vi.fn();
    const skill = { name: 'release-notes', description: 'Draft release notes.', body: 'Do it.' };
    const { rerender } = render(
      <SkillEditorDialog
        open
        mode="edit"
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        initialSkill={skill}
        workspaceShare={{ sharing: false, shared: false, error: null, onShare }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Share with workspace' }));
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm.textContent).toContain('Everyone in the workspace');
    expect(onShare).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Share with workspace' }).at(-1)!);
    await waitFor(() => expect(onShare).toHaveBeenCalledTimes(1));

    rerender(
      <SkillEditorDialog
        open
        mode="edit"
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
        initialSkill={skill}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Share with your workspace' })).toBeNull();
  });
});

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ConversationTitleMenu, ConversationTitlePlaceholder } from '../ConversationTitleMenu';

beforeAll(() => {
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
});

const projects = [
  { id: 'p1', name: 'Alpha' },
  { id: 'p2', name: 'Beta' },
];

describe('ConversationTitleMenu', () => {
  it('stops a new name at the saved limit and says what it is', async () => {
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: /rename/i }));
    const field = screen.getByRole('textbox', { name: 'Rename conversation' });

    expect(field).toHaveAttribute('maxlength', '500');
    fireEvent.change(field, { target: { value: 'n'.repeat(500) } });

    expect(screen.getByText('A name can hold 500 characters.')).toBeInTheDocument();
  });

  it.each([
    ['saves the name being written when the chat goes with the field', 'Domains', ['Domains']],
    ['saves nothing when the name was given up', null, []],
  ])('%s', async (_what, typed, saved) => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    const view = render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: /rename/i }));
    const field = screen.getByRole('textbox', { name: 'Rename conversation' });
    fireEvent.change(field, { target: { value: typed ?? 'Given up' } });
    if (typed === null) fireEvent.keyDown(field, { key: 'Escape' });
    view.unmount();

    expect(onRename.mock.calls.flat()).toEqual(saved);
  });

  it('renders the title as a dropdown trigger', () => {
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const trigger = screen.getByRole('button', { name: /conversation options/i });
    expect(trigger).toBeTruthy();
    expect(trigger.textContent).toContain('Domain strategy');
  });

  it('writes the title in full ink with three dots after it', () => {
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const trigger = screen.getByRole('button', { name: /conversation options/i });
    expect(trigger).toHaveClass('text-[var(--chat-text-primary)]');
    expect(trigger.textContent).toBe('Domain strategy');
    expect(trigger.lastElementChild?.querySelectorAll('circle')).toHaveLength(3);
  });

  it('stays in the header flex flow so side panels cannot overlap it', () => {
    render(
      <ConversationTitleMenu
        title="A long conversation title"
        projects={projects}
        onRename={vi.fn()}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const wrapper = screen.getByRole('button', { name: /conversation options/i }).parentElement;
    expect(wrapper).toHaveClass('min-w-0');
    expect(wrapper).not.toHaveClass('flex-1');
    expect(wrapper).not.toHaveClass('absolute');
  });

  it('opens the chat instructions and names whether some are set', async () => {
    const user = userEvent.setup();
    const onEditInstructions = vi.fn();
    const { unmount } = render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onEditInstructions={onEditInstructions}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Add chat instructions' }));
    expect(onEditInstructions).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onEditInstructions={onEditInstructions}
        hasInstructions
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    expect(await screen.findByRole('menuitem', { name: 'Edit chat instructions' })).toBeTruthy();
  });

  it('offers Archive, and Unarchive once the conversation is archived', async () => {
    // The sidebar hides an archived row behind its archive filter, so without
    // these the conversation's own header had no way to bring it back.
    const user = userEvent.setup();
    const onArchiveToggle = vi.fn();
    const { unmount } = render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onArchiveToggle={onArchiveToggle}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));
    expect(onArchiveToggle).toHaveBeenCalledTimes(1);
    unmount();

    render(
      <ConversationTitleMenu
        title="Domain strategy"
        archived
        projects={projects}
        onRename={vi.fn()}
        onArchiveToggle={onArchiveToggle}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    expect(await screen.findByRole('menuitem', { name: 'Unarchive' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBeNull();
  });

  it('copies the chat as Markdown from Export', async () => {
    const user = userEvent.setup();
    const onCopyMarkdown = vi.fn();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onCopyMarkdown={onCopyMarkdown}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Export' }));
    const copy = await screen.findByRole('menuitem', { name: 'Copy as Markdown' });
    await act(async () => {
      fireEvent.click(copy);
    });
    expect(onCopyMarkdown).toHaveBeenCalledTimes(1);
  });

  it('forks the chat from the public window title menu', async () => {
    const user = userEvent.setup();
    const onFork = vi.fn();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onFork={onFork}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Duplicate' }));
    expect(onFork).toHaveBeenCalledTimes(1);
  });

  it('groups its rows, with Delete last and red', async () => {
    const user = userEvent.setup();
    const noop = vi.fn();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={noop}
        onPinToggle={noop}
        onUnreadToggle={noop}
        onCopyLink={noop}
        onMoveToProject={noop}
        onEditInstructions={noop}
        onFork={noop}
        onShare={noop}
        onExport={noop}
        onArchiveToggle={noop}
        onDelete={noop}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    const menu = await screen.findByRole('menu');
    const rows = [...menu.querySelectorAll('[role="menuitem"], [role="separator"]')].map((row) =>
      row.getAttribute('role') === 'separator' ? '-' : row.querySelector('span')?.textContent,
    );

    expect(rows).toEqual([
      'Pin',
      'Mark as unread',
      'Rename',
      'Copy link',
      '-',
      'Move to project',
      'Add chat instructions',
      'Duplicate',
      '-',
      'Share',
      'Export',
      '-',
      'Archive',
      'Delete',
    ]);
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveClass('text-danger-text');
  });

  it('runs a row by its letter while the menu is open, and not while a submenu is', async () => {
    const user = userEvent.setup();
    const onPinToggle = vi.fn();
    const onFork = vi.fn();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onPinToggle={onPinToggle}
        onMoveToProject={vi.fn()}
        onFork={onFork}
        onDelete={vi.fn()}
      />,
    );
    const trigger = screen.getByRole('button', { name: /conversation options/i });
    await user.click(trigger);
    await screen.findByRole('menuitem', { name: 'Pin' });
    await user.keyboard('p');
    expect(onPinToggle).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    await user.click(trigger);
    await user.click(await screen.findByRole('menuitem', { name: 'Move to project' }));
    (await screen.findByRole('menuitem', { name: 'Beta' })).focus();
    await user.keyboard('d');
    expect(onFork).not.toHaveBeenCalled();
  });

  it('starts the export with the format that was picked', async () => {
    const user = userEvent.setup();
    const onExport = vi.fn();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onExport={onExport}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Export' }));
    const pdf = await screen.findByRole('menuitem', { name: 'PDF' });
    await act(async () => {
      fireEvent.click(pdf);
    });
    expect(onExport).toHaveBeenCalledWith('pdf');
  });

  it('opens to Rename / Move to project / Delete when projects exist', async () => {
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    expect(await screen.findByText('Rename')).toBeTruthy();
    expect(screen.getByText('Move to project')).toBeTruthy();
    expect(screen.getByText('Delete')).toBeTruthy();
  });

  it('reads Change project when the conversation already belongs to a project and still moves it', async () => {
    const onMoveToProject = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        projectId="p1"
        onRename={vi.fn()}
        onMoveToProject={onMoveToProject}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    expect(screen.queryByText('Move to project')).toBeNull();
    await user.click(await screen.findByText('Change project'));
    const beta = await screen.findByRole('menuitem', { name: 'Beta' });
    await act(async () => {
      fireEvent.click(beta);
    });
    expect(onMoveToProject).toHaveBeenCalledWith('p2');
  });

  it('offers Remove from project for a filed chat and sends a null project', async () => {
    const onMoveToProject = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        projectId="p1"
        onRename={vi.fn()}
        onMoveToProject={onMoveToProject}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Change project'));
    const remove = await screen.findByRole('menuitem', { name: 'Remove from project' });
    await act(async () => {
      fireEvent.click(remove);
    });
    expect(onMoveToProject).toHaveBeenCalledWith(null);
  });

  it('does not offer Remove from project for a chat outside any project', async () => {
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Move to project'));
    expect(await screen.findByRole('menuitem', { name: 'Beta' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Remove from project' })).toBeNull();
  });

  it('hides Move to project when there are no projects', async () => {
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={[]}
        onRename={vi.fn()}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    expect(await screen.findByText('Rename')).toBeTruthy();
    expect(screen.queryByText('Move to project')).toBeNull();
  });

  it('Rename swaps in an input and commits a trimmed new title on Enter', async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Old title"
        projects={projects}
        onRename={onRename}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));

    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    expect((input as HTMLInputElement).value).toBe('Old title');
    await user.clear(input);
    await user.type(input, '  New title  {Enter}');

    expect(onRename).toHaveBeenCalledWith('New title');
  });

  it('does not call onRename when the title is unchanged', async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Same"
        projects={projects}
        onRename={onRename}
        onMoveToProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.type(input, '{Enter}');
    expect(onRename).not.toHaveBeenCalled();
  });

  it('keeps the title slot busy while the conversation is still loading', () => {
    render(<ConversationTitlePlaceholder />);
    const slot = screen.getByRole('status', { name: 'Loading the chat name' });
    expect(slot).toHaveAttribute('aria-busy', 'true');
    expect(slot).toHaveClass('min-w-0', 'flex-1');
    expect(screen.queryByRole('button', { name: /conversation options/i })).toBeNull();
  });

  it.each([
    ['combining marks', 'Café déjà vu, Ünïcödé'],
    ['non-latin script', '会議のまとめ / Итоги встречи'],
    ['right to left', 'ملخص الاجتماع'],
    ['emoji with a skin-tone modifier', '🚀 Launch plan 👩🏽‍💻 v2 🇯🇵'],
  ])('renders a title with %s without mangling it', (_case, title) => {
    render(
      <ConversationTitleMenu
        title={title}
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const trigger = screen.getByRole('button', { name: /conversation options/i });
    expect(trigger.textContent).toContain(title);
  });

  it('round-trips an emoji title through rename without splitting the grapheme', async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Old"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.clear(input);
    await user.paste('👩🏽‍💻 Ünïcödé plan');
    await user.type(input, '{Enter}');

    expect(onRename).toHaveBeenCalledWith('👩🏽‍💻 Ünïcödé plan');
  });

  it('commits the draft when the input loses focus', async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Old title"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.clear(input);
    await user.type(input, 'Committed on blur');
    await user.tab();

    expect(onRename).toHaveBeenCalledWith('Committed on blur');
  });

  it('Escape abandons the draft and leaves the title untouched', async () => {
    const onRename = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Old title"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.clear(input);
    await user.type(input, 'Abandoned{Escape}');

    expect(onRename).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /conversation options/i }).textContent).toContain(
        'Old title',
      ),
    );
    expect(onRename).not.toHaveBeenCalled();
  });

  it('shows the new title before the server answers and restores it when the save fails', async () => {
    let settle: (accepted: boolean) => void = () => {};
    const onRename = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          settle = resolve;
        }),
    );
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Old title"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.clear(input);
    await user.type(input, 'Renamed in flight{Enter}');

    const trigger = await screen.findByRole('button', { name: /conversation options/i });
    expect(trigger.textContent).toContain('Renamed in flight');

    settle(false);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /conversation options/i }).textContent).toContain(
        'Old title',
      ),
    );
    expect(screen.getByRole('button', { name: /conversation options/i }).textContent).not.toContain(
      'Renamed in flight',
    );
  });

  it('restores the title when the save throws instead of answering', async () => {
    let fail: (reason: Error) => void = () => {};
    const onRename = vi.fn(
      () =>
        new Promise<boolean>((_resolve, reject) => {
          fail = reject;
        }),
    );
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Old title"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.clear(input);
    await user.type(input, 'Renamed in flight{Enter}');
    expect(
      (await screen.findByRole('button', { name: /conversation options/i })).textContent,
    ).toContain('Renamed in flight');

    fail(new Error('the request never landed'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /conversation options/i }).textContent).toContain(
        'Old title',
      ),
    );
  });

  it('keeps the optimistic title until the store catches up, then follows the store', async () => {
    const user = userEvent.setup();
    const onRename = vi.fn(async () => true);
    const { rerender } = render(
      <ConversationTitleMenu
        title="Old title"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: /rename conversation/i });
    await user.clear(input);
    await user.type(input, 'Renamed{Enter}');
    expect(
      (await screen.findByRole('button', { name: /conversation options/i })).textContent,
    ).toContain('Renamed');

    rerender(
      <ConversationTitleMenu
        title="Server chosen title"
        projects={projects}
        onRename={onRename}
        onDelete={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /conversation options/i }).textContent).toContain(
        'Server chosen title',
      ),
    );
  });

  it('Delete calls onDelete', async () => {
    const onDelete = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onMoveToProject={vi.fn()}
        onDelete={onDelete}
      />,
    );
    await user.click(screen.getByRole('button', { name: /conversation options/i }));
    await user.click(await screen.findByText('Delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('has the focus again after Rename, however it ends', async () => {
    const user = userEvent.setup();
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    for (const end of ['{Escape}', ' two{Enter}']) {
      act(() => screen.getByRole('button', { name: /conversation options/i }).focus());
      await user.keyboard('{Enter}');
      await user.click(await screen.findByRole('menuitem', { name: /rename/i }));
      expect(screen.getByRole('textbox', { name: 'Rename conversation' })).toHaveFocus();
      await user.keyboard(end);
      expect(screen.getByRole('button', { name: /conversation options/i })).toHaveFocus();
    }
  });

  it('has the focus before Delete or Share runs, so their window gives it back', async () => {
    const user = userEvent.setup();
    const focused: unknown[] = [];
    const note = () => void focused.push(document.activeElement);
    render(
      <ConversationTitleMenu
        title="Domain strategy"
        projects={projects}
        onRename={vi.fn()}
        onDelete={note}
        onShare={note}
      />,
    );
    const title = screen.getByRole('button', { name: /conversation options/i });
    await user.click(title);
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await user.click(title);
    await user.keyboard('s');
    expect(focused).toEqual([title, title]);
  });
});

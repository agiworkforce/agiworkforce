import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectCard } from '../ProjectCard';
import { useProjectStore } from '../../stores/projectStore';
import type { Project } from '../../lib/types';

const PROJECT: Project = {
  id: 'proj_card_1',
  name: 'Design System',
  description: 'Shared tokens',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  starred: false,
  conversationIds: [],
};

beforeEach(() => {
  useProjectStore.setState({ projects: [{ ...PROJECT }], activeProjectId: null });
});

const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'Project options' }));

describe('ProjectCard, valid HTML nesting', () => {
  it('puts the name, the star and the menu on one middle line', () => {
    render(<ProjectCard project={PROJECT} onDelete={vi.fn()} />);
    const row = screen.getByText(PROJECT.name).parentElement?.parentElement;
    expect(row?.className.split(' ')).toContain('items-center');
    expect(row?.contains(screen.getByRole('button', { name: 'Project options' }))).toBe(true);
  });

  it('does not render a <button> nested inside another <button>', () => {
    const { container } = render(<ProjectCard project={PROJECT} onDelete={vi.fn()} />);
    const nested = container.querySelectorAll('button button');
    expect(nested.length).toBe(0);
  });

  /**
   * The previous fix for nested <button> markup made the card a
   * `div role="button"` wrapping the star and menu buttons. That satisfies an
   * HTML validator but is the same defect to assistive tech, a control cannot
   * contain controls, and axe reports nested-interactive on the live page. The
   * open action is now a sibling stretched over the card instead.
   */
  it('never makes the open control an ancestor of the other controls', () => {
    render(<ProjectCard project={PROJECT} onDelete={vi.fn()} onEdit={vi.fn()} />);
    const open = screen.getByRole('button', { name: /open project design system/i });
    const others = screen.getAllByRole('button').filter((element) => element !== open);

    expect(others.length).toBeGreaterThan(0);
    for (const other of others) {
      expect(open.contains(other)).toBe(false);
    }
  });

  it('gives the open action a real button so keyboard activation is native', () => {
    render(<ProjectCard project={PROJECT} />);
    const open = screen.getByRole('button', { name: /open project design system/i });
    expect(open.tagName).toBe('BUTTON');
    expect(open.getAttribute('tabindex')).toBeNull();
  });
});

describe('ProjectCard, independent click handlers', () => {
  it('renders the canonical server conversation count when ids are not loaded', () => {
    render(
      <ProjectCard project={{ ...PROJECT, conversationIds: undefined, conversationCount: 2 }} />,
    );

    expect(screen.getByText('2 chats')).toBeTruthy();
  });

  it('opens the project when the card body is clicked', () => {
    const onSelect = vi.fn();
    render(<ProjectCard project={PROJECT} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /open project design system/i }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(PROJECT);
  });

  it('opens the project from the keyboard without a hand-rolled key handler', () => {
    const onSelect = vi.fn();
    render(<ProjectCard project={PROJECT} onSelect={onSelect} />);
    const open = screen.getByRole('button', { name: /open project design system/i });

    // A native button turns Enter and Space into click itself; jsdom models that
    // through the click, which is the behaviour a real browser produces.
    open.focus();
    expect(document.activeElement).toBe(open);
    fireEvent.click(open);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('toggles the star WITHOUT opening the project (stopPropagation preserved)', () => {
    const onSelect = vi.fn();
    render(<ProjectCard project={PROJECT} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: /star project/i }));

    expect(useProjectStore.getState().projects[0]!.starred).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('ProjectCard, archive/unarchive menu', () => {
  it('shows Archive for an active project and calls onArchive', async () => {
    const onArchive = vi.fn();
    render(<ProjectCard project={PROJECT} onArchive={onArchive} onUnarchive={vi.fn()} />);
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(onArchive).toHaveBeenCalledWith(PROJECT);
  });

  it('shows Unarchive for an archived project and calls onUnarchive', async () => {
    const archived = { ...PROJECT, isArchived: true };
    const onUnarchive = vi.fn();
    render(<ProjectCard project={archived} onArchive={vi.fn()} onUnarchive={onUnarchive} />);
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBeNull();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Unarchive' }));
    expect(onUnarchive).toHaveBeenCalledWith(archived);
  });
});

describe('ProjectCard, kebab menu (leader-matched shape)', () => {
  it('lists Share, Edit details, Archive, Delete in that order, without a duplicate Star', async () => {
    render(
      <ProjectCard
        project={PROJECT}
        onShare={vi.fn()}
        onEdit={vi.fn()}
        onArchive={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    await openMenu();
    const items = screen.getAllByRole('menuitem').map((el) => el.textContent?.trim());
    expect(items).toEqual(['Share', 'Edit details', 'Archive', 'Delete']);
  });

  it('calls onShare with the project and closes the menu', async () => {
    const onShare = vi.fn();
    render(<ProjectCard project={PROJECT} onShare={onShare} onEdit={vi.fn()} />);
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledWith(PROJECT);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('omits Share when the host supplies no handler', async () => {
    render(<ProjectCard project={PROJECT} onEdit={vi.fn()} />);
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Share' })).toBeNull();
  });
});

/**
 * The row navigated with `router.push` from a button, so middle-click,
 * cmd-click and "open in new tab" all did nothing and the browser could not
 * show the destination before the click. It is an anchor when the host says
 * where it goes, and a plain left click is still taken over so client-side
 * navigation is unchanged.
 */
describe('ProjectCard as a link', () => {
  const HREF = '/chat/projects/proj_card_1';

  it('renders the open action as an anchor carrying the destination', () => {
    render(<ProjectCard project={PROJECT} href={HREF} />);
    const open = screen.getByRole('link', { name: /open project design system/i });
    expect(open.tagName).toBe('A');
    expect(open.getAttribute('href')).toBe(HREF);
  });

  it('takes over a plain left click so the host still routes client-side', () => {
    const onSelect = vi.fn();
    render(<ProjectCard project={PROJECT} href={HREF} onSelect={onSelect} />);

    const open = screen.getByRole('link', { name: /open project design system/i });
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    open.dispatchEvent(event);

    expect(onSelect).toHaveBeenCalledWith(PROJECT);
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves a modified click to the browser so a new tab actually opens', () => {
    const onSelect = vi.fn();
    render(<ProjectCard project={PROJECT} href={HREF} onSelect={onSelect} />);

    const open = screen.getByRole('link', { name: /open project design system/i });
    for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey'] as const) {
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        button: 0,
        [modifier]: true,
      });
      open.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the row actions as siblings, not descendants of the link', () => {
    render(<ProjectCard project={PROJECT} href={HREF} onDelete={vi.fn()} onEdit={vi.fn()} />);
    const open = screen.getByRole('link', { name: /open project design system/i });
    const buttons = screen.getAllByRole('button');

    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(open.contains(button)).toBe(false);
    }
  });

  it('stays a button when the host supplies no destination', () => {
    render(<ProjectCard project={PROJECT} />);
    expect(screen.getByRole('button', { name: /open project design system/i }).tagName).toBe(
      'BUTTON',
    );
    expect(screen.queryByRole('link', { name: /open project design system/i })).toBeNull();
  });
});

describe('ProjectCard, a menu that no container can cut off', () => {
  const renderInScrollBox = () => {
    const handlers = {
      onSelect: vi.fn(),
      onShare: vi.fn(),
      onEdit: vi.fn(),
      onArchive: vi.fn(),
      onDelete: vi.fn(),
    };
    const { container } = render(
      <div style={{ height: 80, overflowY: 'auto' }}>
        <ProjectCard project={PROJECT} {...handlers} />
      </div>,
    );
    return { container, handlers };
  };

  it('draws the open menu outside the scrolling list the card sits in', async () => {
    const { container } = renderInScrollBox();
    await openMenu();
    expect(screen.getAllByRole('menuitem')).toHaveLength(4);
    expect(container.contains(screen.getByRole('menu'))).toBe(false);
  });

  it('opens, moves, chooses and gives focus back from the keyboard', async () => {
    const { handlers } = renderInScrollBox();
    const trigger = screen.getByRole('button', { name: 'Project options' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Share' })),
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Share' })),
    );
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(handlers.onEdit).toHaveBeenCalledWith(PROJECT);
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  it.each([undefined, 'health'] as const)(
    'says that a deletion pauses the scheduled tasks of the project (space: %s)',
    async (space) => {
      render(<ProjectCard project={{ ...PROJECT, space }} onDelete={vi.fn()} />);
      await openMenu();
      await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));

      expect((await screen.findByRole('alertdialog')).textContent).toMatch(
        /its scheduled tasks pause\. This can['’]t be undone\./,
      );
    },
  );

  it('returns focus to the three dots when a deletion is called off', async () => {
    const { handlers } = renderInScrollBox();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Project options' })),
    );
    expect(handlers.onDelete).not.toHaveBeenCalled();
    expect(document.body.style.pointerEvents).not.toBe('none');
  });
});

describe('ProjectCard, what the role allows', () => {
  const handlers = () => ({
    onShare: vi.fn(),
    onEdit: vi.fn(),
    onArchive: vi.fn(),
    onDelete: vi.fn(),
  });
  const menuOf = async (project: Project) => {
    render(<ProjectCard project={project} {...handlers()} />);
    await openMenu();
    return screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());
  };

  it('offers a member who may only read neither edit, archive, delete nor star', async () => {
    expect(await menuOf({ ...PROJECT, isOrgShared: true, sharedAccess: 'read' })).toEqual([
      'Share',
    ]);
    expect(screen.queryByRole('button', { name: 'Star project' })).toBeNull();
  });

  it('offers an editor the details, and leaves archiving and deleting to the owner', async () => {
    expect(await menuOf({ ...PROJECT, isOrgShared: true, sharedAccess: 'write' })).toEqual([
      'Share',
      'Edit details',
    ]);
  });

  it('names what a deletion takes, from whom, and that it is final', async () => {
    render(<ProjectCard project={PROJECT} {...handlers()} />);
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('instructions and files are deleted');
    expect(dialog.textContent).toContain(
      "Its instructions and files are deleted, and people it's shared with lose access. Its chats move to “All Chats” and its scheduled tasks pause. This can't be undone.",
    );
    expect(dialog.textContent).toContain("can't be undone");
  });
});

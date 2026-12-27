import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SIDEBAR_TOOLTIP_DELAY_MS } from '../SidebarHead';
import { Sidebar } from '../Sidebar';
import type { SidebarNavItem, SidebarProject, SidebarSession } from '../types';

const Dot = () => <svg />;

const navItems: SidebarNavItem[] = [
  { id: 'projects', label: 'Projects', icon: Dot, onClick: vi.fn() },
  { id: 'library', label: 'Library', icon: Dot, onClick: vi.fn(), isActive: true },
];

const now = new Date().toISOString();

const sessions: SidebarSession[] = [
  { id: 's1', title: 'Quarterly revenue model', updatedAt: now, pinned: true },
  { id: 's2', title: 'Recent thread', updatedAt: now, projectId: 'p1' },
];

const projects: SidebarProject[] = [{ id: 'p1', name: 'Atlas' }];

function renderSidebar(overrides: Partial<React.ComponentProps<typeof Sidebar>> = {}) {
  return render(
    <Sidebar
      sessions={sessions}
      projects={projects}
      navItems={navItems}
      headerSlot={
        <span data-host-slot="" data-testid="brand">
          AGI
        </span>
      }
      footerSlot={
        <button data-host-slot="" type="button">
          Account menu
        </button>
      }
      onNewChat={vi.fn()}
      onOpenSearch={vi.fn()}
      onOpenCode={vi.fn()}
      onToggleCollapse={vi.fn()}
      onSelect={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePin={vi.fn()}
      onArchive={vi.fn()}
      onProjectOpen={vi.fn()}
      onProjectNewChat={vi.fn()}
      onProjectCreate={vi.fn()}
      onRetryLoad={vi.fn()}
      {...overrides}
    />,
  );
}

/** Controls the sidebar renders itself, excluding anything a host injected. */
function ownControls(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('button, a[href]')).filter(
    (element) => !element.closest('[data-host-slot]'),
  );
}

function describeControl(element: HTMLElement): string {
  return (
    element.getAttribute('aria-label') ??
    element.getAttribute('title') ??
    element.textContent?.trim() ??
    element.outerHTML.slice(0, 80)
  );
}

function accessibleNameOf(element: HTMLElement): string {
  return (
    element.getAttribute('aria-label') ?? element.getAttribute('title') ?? element.textContent ?? ''
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the controls of the list', () => {
  /**
   * Anything the expanded panel truncates has to be recoverable. The row itself
   * is what carries the full text: a `title` on the conversation link, the
   * project name inside the expand control's own label.
   */
  it('leaves no truncated label without its full text on the control around it', () => {
    const { container } = renderSidebar();

    const unrecoverable = Array.from(container.querySelectorAll<HTMLElement>('.truncate'))
      .filter((element) => Boolean(element.textContent?.trim()))
      .filter((element) => {
        const control = element.closest<HTMLElement>('button, a[href]');
        if (!control) return true;
        return !accessibleNameOf(control).includes(element.textContent!.trim());
      })
      .map((element) => element.textContent?.trim());

    expect(unrecoverable).toEqual([]);
  });

  it.each([
    ['expanded', false],
    ['collapsed', true],
  ])('gives every %s control a visible keyboard focus state', (_label, collapsed) => {
    const { container } = renderSidebar({ collapsed });

    const withoutFocusState = ownControls(container).filter(
      (control) =>
        !control.className.includes('focus-visible:ring') &&
        !control.className.includes('focus-visible:bg'),
    );

    expect(withoutFocusState.map(describeControl)).toEqual([]);
  });
});

describe('the folded list explains itself on hover, after a pause', () => {
  it('waits before showing a label and does not make the reader wait long', async () => {
    vi.useFakeTimers();
    renderSidebar({ collapsed: true });
    const trigger = screen.getByRole('button', { name: 'New chat' });

    fireEvent.pointerMove(trigger, { pointerType: 'mouse' });
    await act(async () => {
      vi.advanceTimersByTime(Math.max(SIDEBAR_TOOLTIP_DELAY_MS - 50, 0));
    });
    expect(screen.queryByRole('tooltip')).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    expect(screen.getByRole('tooltip').textContent).toContain('New chat');
  });

  it('keeps the pause short enough to read and long enough to sweep past', () => {
    expect(SIDEBAR_TOOLTIP_DELAY_MS).toBeGreaterThan(0);
    expect(SIDEBAR_TOOLTIP_DELAY_MS).toBeLessThanOrEqual(400);
  });
});

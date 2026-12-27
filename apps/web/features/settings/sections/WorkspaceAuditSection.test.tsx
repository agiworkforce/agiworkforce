import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import '@/app/i18n/index';

const audit = vi.hoisted(() => ({ data: null as unknown }));

vi.mock('../hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<HooksUseSettingsQueriesModule>()),
  useWorkspaceAudit: () => ({ data: audit.data, isLoading: false, error: null }),
  useTeamMembers: () => ({
    data: [{ userId: 'user_member', name: 'Ada Admin', email: 'ada@acme.test' }],
  }),
}));

import { WorkspaceAuditSection } from './WorkspaceAuditSection';
type HooksUseSettingsQueriesModule = typeof import('../hooks/use-settings-queries');

const LONG_ACTOR = 'user_2abcdefghijklmnopqrstuvwxyz0123456789';

function seed(actorUserId = LONG_ACTOR) {
  audit.data = {
    facets: { actions: [] },
    nextCursor: null,
    events: [
      {
        id: 'event-1',
        organizationId: 'org-1',
        actorUserId,
        surface: 'web',
        action: 'workspace.policy.update',
        resourceType: 'policy',
        resourceId: null,
        outcome: 'success',
        severity: 'info',
        createdAt: '2026-11-25T10:00:00.000Z',
      },
    ],
  };
}

function overrideWidths(scrollWidth: number, clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WorkspaceAuditSection table', () => {
  it('uses a fixed layout so long values truncate instead of widening the table', () => {
    seed();
    render(<WorkspaceAuditSection />);

    expect(screen.getByRole('table').style.tableLayout).toBe('fixed');
    expect(screen.getByText(LONG_ACTOR).style.textOverflow).toBe('ellipsis');
  });

  it('names an actor who is a member and keeps the id of one who is not', () => {
    seed();
    const data = audit.data as { events: Array<Record<string, unknown>> };
    data.events.push({ ...data.events[0], id: 'event-2', actorUserId: 'user_member' });
    render(<WorkspaceAuditSection />);

    expect(screen.getByText('Ada Admin')).toBeInTheDocument();
    expect(screen.getByText(LONG_ACTOR)).toBeInTheDocument();
  });

  it('says support access for a step of staff access, and names no operator', () => {
    seed();
    const data = audit.data as { events: Array<Record<string, unknown>> };
    data.events = [
      {
        ...data.events[0],
        action: 'admin_policy_changed',
        resourceType: 'support_access_grant',
      },
      { ...data.events[0], id: 'event-2', action: 'admin_policy_changed' },
    ];
    render(<WorkspaceAuditSection />);

    const [, access, policy] = screen.getAllByRole('row');
    expect(within(access!).getByText('Support access')).toBeInTheDocument();
    expect(within(access!).getByText(`${COMPANY_SITE_NAME} support`)).toBeInTheDocument();
    expect(within(access!).queryByText(LONG_ACTOR)).not.toBeInTheDocument();
    expect(within(policy!).getByText('Admin policy changed')).toBeInTheDocument();
    expect(within(policy!).getByText(LONG_ACTOR)).toBeInTheDocument();
  });

  it('makes a truncated value focusable and shows the full value in a tooltip', async () => {
    seed();
    overrideWidths(300, 100);
    render(<WorkspaceAuditSection />);

    const cell = screen.getByText(LONG_ACTOR);
    expect(cell.getAttribute('tabindex')).toBe('0');

    act(() => cell.focus());
    expect(document.activeElement).toBe(cell);
    expect((await screen.findByRole('tooltip')).textContent).toBe(LONG_ACTOR);
  });

  it('keeps a long value reachable without any measurement', () => {
    seed();
    render(<WorkspaceAuditSection />);

    expect(screen.getByText(LONG_ACTOR).getAttribute('tabindex')).toBe('0');
    expect(screen.getByText('Web').getAttribute('tabindex')).toBeNull();
  });

  it('becomes reachable when the cell shrinks after first paint, keeping the same element', () => {
    seed('user_member');
    const notified: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notified.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const widths = { scroll: 100, client: 100 };
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() => widths.scroll);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => widths.client);
    render(<WorkspaceAuditSection />);

    const cell = screen.getByText('Ada Admin');
    expect(cell.getAttribute('tabindex')).toBeNull();

    widths.scroll = 300;
    act(() => notified.forEach((resized) => resized()));

    expect(screen.getByText('Ada Admin')).toBe(cell);
    expect(cell.getAttribute('tabindex')).toBe('0');
    vi.unstubAllGlobals();
  });

  it('adds no tab stop to a value that fits', () => {
    seed('user_member');
    overrideWidths(100, 100);
    render(<WorkspaceAuditSection />);

    expect(screen.getByText('Ada Admin').getAttribute('tabindex')).toBeNull();
  });
});

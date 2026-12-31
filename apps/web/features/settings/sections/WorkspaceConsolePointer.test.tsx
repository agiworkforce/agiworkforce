import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { overview } = vi.hoisted(() => ({ overview: vi.fn() }));

vi.mock('../hooks/use-settings-queries', () => ({
  useOrganizationOverview: () => ({ data: overview() }),
}));

import { WorkspaceConsolePointer } from './WorkspaceConsolePointer';
import { SettingsSectionNavigationProvider } from '../components/SettingsSectionLink';

beforeEach(() => {
  overview.mockReturnValue({ organization: { currentUserRole: 'owner' } });
});
afterEach(cleanup);

describe('WorkspaceConsolePointer', () => {
  it('renders a plain row linking to the workspace console, not a promotional card', () => {
    render(<WorkspaceConsolePointer />);

    const link = screen.getByRole('link', { name: /workspace administration/i });
    expect(link).toHaveAttribute('href', '/workspace');
    expect(screen.queryByText(/security posture, identity and sso/i)).toBeNull();
  });

  it.each([
    ['an account with no workspace', { organization: null, workspaces: [] }],
    [
      "You aren't in a workspace yet, so there's nobody to share with.",
      { organization: { currentUserRole: 'member' }, workspaces: [{ role: 'member' }] },
    ],
  ])('is not offered to %s', (_who, data) => {
    overview.mockReturnValue(data);
    render(<WorkspaceConsolePointer />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('is offered to a member whose custom role opens part of the console', () => {
    overview.mockReturnValue({
      organization: { currentUserRole: 'member' },
      opensConsole: true,
      workspaces: [{ role: 'member' }],
    });
    render(<WorkspaceConsolePointer />);
    expect(screen.getByRole('link', { name: /workspace administration/i })).toBeInTheDocument();
  });

  it('is offered to an admin who is in their personal account', () => {
    overview.mockReturnValue({ organization: null, workspaces: [{ role: 'admin' }] });
    render(<WorkspaceConsolePointer />);
    expect(screen.getByRole('link', { name: /workspace administration/i })).toBeInTheDocument();
  });
});

it('exits settings on same-tab navigation but preserves it for a new tab', () => {
  const onExit = vi.fn();
  render(
    <SettingsSectionNavigationProvider onNavigate={vi.fn()} onExit={onExit}>
      <WorkspaceConsolePointer />
    </SettingsSectionNavigationProvider>,
  );
  const link = screen.getByRole('link', { name: /workspace administration/i });
  fireEvent.click(link, { metaKey: true });
  expect(onExit).not.toHaveBeenCalled();
  fireEvent.click(link);
  expect(onExit).toHaveBeenCalledOnce();
});

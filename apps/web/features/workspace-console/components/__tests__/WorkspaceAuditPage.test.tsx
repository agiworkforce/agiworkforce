import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/features/settings/sections/WorkspaceAuditSection', () => ({
  WorkspaceAuditSection: () => null,
}));
vi.mock('../WorkspaceSupportAccess', () => ({
  WorkspaceSupportAccess: () => <div data-testid="support-access" />,
}));
vi.mock('../WorkspaceAuditStreaming', () => ({ WorkspaceAuditStreaming: () => null }));
vi.mock('../WorkspaceApiKeys', () => ({ WorkspaceApiKeys: () => null }));
vi.mock('@/features/support/components/HelpArticleLink', () => ({ HelpArticleLink: () => null }));

import WorkspaceAuditPage from '@/app/workspace/audit/page';

describe('workspace audit page', () => {
  it('describes the record without naming how the database writes it', () => {
    render(<WorkspaceAuditPage />);
    expect(screen.getByText(/cannot be edited or deleted from the app/)).toBeInTheDocument();
    expect(screen.queryByText(/security-definer/)).not.toBeInTheDocument();
  });

  it('shows what staff asked for and read', () => {
    render(<WorkspaceAuditPage />);
    expect(screen.getByTestId('support-access')).toBeInTheDocument();
  });
});

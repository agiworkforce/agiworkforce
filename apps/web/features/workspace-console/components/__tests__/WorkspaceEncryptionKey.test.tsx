import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ change: vi.fn() }));

type UseEncryptionKeyOriginalModule = typeof import('../../hooks/use-encryption-key');
vi.mock('../../hooks/use-encryption-key', async (importOriginal) => ({
  ...(await importOriginal<UseEncryptionKeyOriginalModule>()),
  useWorkspaceEncryptionKey: () => ({
    isLoading: false,
    error: null,
    data: {
      kind: 'ready',
      key: {
        organizationId: 'org-1',
        status: {
          availability: {
            state: 'customer_managed',
            descriptor: { provider: 'aws_kms', keyUri: 'arn:aws:kms:key/1', region: 'us-east-1' },
            keyVersion: 'v1',
          },
          lastRotatedAt: null,
          revokedAt: null,
        },
        activeVersion: 'v1',
        retiredVersions: [],
        rewrapRuns: [],
        canRevoke: true,
      },
    },
  }),
  useChangeEncryptionKey: () => ({
    mutate: mocks.change,
    isPending: false,
    error: null,
    stepUpDialog: null,
  }),
}));

import { WorkspaceEncryptionKey } from '../WorkspaceEncryptionKey';

beforeEach(() => vi.clearAllMocks());

describe('WorkspaceEncryptionKey revocation copy', () => {
  it('names what the key seals: the audit stream secret, not chats, files or memories', () => {
    render(<WorkspaceEncryptionKey />);

    const warning = screen.getByText(/Revoking makes the audit stream/);
    expect(warning.textContent).toMatch(/Chats, files and memories are not sealed under this key/);
    expect(warning.textContent).not.toMatch(/everything sealed/i);
  });

  it('confirms the revocation without claiming conversations become unreadable', () => {
    render(<WorkspaceEncryptionKey />);

    fireEvent.change(screen.getByLabelText('Why the key is being revoked'), {
      target: { value: 'Key leaked' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Revoke key' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toMatch(
      /audit stream.s saved secret becomes permanently unreadable/,
    );
    expect(dialog.textContent).toMatch(/Chats, files and memories are not sealed under this key/);
    expect(dialog.textContent).not.toMatch(/stop working for every member/);
  });
});

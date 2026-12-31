import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bindArtifactAccount, useArtifactsStore } from '@/features/chat/stores/artifacts-store';
import { removeArtifactDraft, writeArtifactDraft } from '@/features/chat/lib/artifact-drafts';
import { LogoutConfirmation, confirmLogout } from '../LogoutConfirmation';

const ID = '00000000-0000-4000-8000-00000000a001';

function seedSavedArtifact(): void {
  useArtifactsStore
    .getState()
    .addArtifactForMessage(
      '00000000-0000-4000-8000-00000000d001',
      { id: ID, type: 'document', title: 'Trip plan', language: 'markdown', content: 'first' },
      '00000000-0000-4000-8000-00000000c001',
    );
}

describe('logging out with artifact changes that are only in this browser', () => {
  beforeEach(() => {
    localStorage.clear();
    useArtifactsStore.getState().reset();
    bindArtifactAccount('user-1');
    seedSavedArtifact();
  });

  it('logs out at once when nothing would be lost', async () => {
    const logOut = vi.fn();
    render(<LogoutConfirmation />);

    await confirmLogout(logOut);

    expect(logOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    ['a draft', () => void writeArtifactDraft(ID, 'half a sentence', 'first')],
    [
      'an edit on its way to the account',
      () => void useArtifactsStore.getState().saveArtifactEdit(ID, 'second'),
    ],
  ])('asks first and names the artifact for %s', async (_kind, change) => {
    const logOut = vi.fn();
    render(<LogoutConfirmation />);
    change();

    await confirmLogout(logOut);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Trip plan');
    expect(dialog).toHaveTextContent(/\. Logging out deletes these changes for good\./i);
    expect(logOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(logOut).not.toHaveBeenCalled();

    await confirmLogout(logOut);
    fireEvent.click(await screen.findByRole('button', { name: 'Log out anyway' }));
    await vi.waitFor(() => expect(logOut).toHaveBeenCalledTimes(1));
  });

  it('forgets a draft that was saved or discarded', async () => {
    const logOut = vi.fn();
    render(<LogoutConfirmation />);
    writeArtifactDraft(ID, 'half a sentence', 'first');
    removeArtifactDraft(ID);

    await confirmLogout(logOut);

    expect(logOut).toHaveBeenCalledTimes(1);
  });
});

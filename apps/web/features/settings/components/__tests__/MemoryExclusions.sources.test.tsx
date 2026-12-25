import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionAuthority } from '@/lib/identity/request-authority';

let session: SessionAuthority;
let sequence = 0;
function replaceAccount() {
  const id = `exclusions-${++sequence}`;
  const next: SessionAuthority = {
    userId: id,
    sessionId: id,
    isCurrent: () => session === next,
    getToken: async () => 'fixture-token',
  };
  session = next;
}

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useSessionSnapshot: () => () => session,
}));

const fetchStoredPreferenceNamespace = vi.fn(async () => ({
  excludedTerms: ['salary'],
  suppressedSources: [] as string[],
}));
const savePreferenceNamespace = vi.fn(async () => undefined);

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  fetchOwnedPreferenceNamespace: (_owner: unknown, ...args: unknown[]) =>
    fetchStoredPreferenceNamespace(...(args as [])),
  saveOwnedPreferenceNamespace: (_owner: unknown, ...args: unknown[]) =>
    savePreferenceNamespace(...(args as [])),
}));

import { MemoryExclusions } from '../MemoryExclusions';

describe('memory source suppression control', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    replaceAccount();
  });

  it('suppresses a source without losing the excluded terms', async () => {
    const user = userEvent.setup();
    render(<MemoryExclusions />);

    const toggle = await screen.findByRole('checkbox', {
      name: /automatically captured/i,
    });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    await waitFor(() => expect(savePreferenceNamespace).toHaveBeenCalled());
    expect(savePreferenceNamespace).toHaveBeenCalledWith('memory', {
      excludedTerms: ['salary'],
      suppressedSources: ['auto'],
    });
    await waitFor(() => expect(toggle).toBeChecked());
  });

  it('restores a suppressed source', async () => {
    fetchStoredPreferenceNamespace.mockResolvedValueOnce({
      excludedTerms: [],
      suppressedSources: ['desktop'],
    });
    const user = userEvent.setup();
    render(<MemoryExclusions />);

    const toggle = await screen.findByRole('checkbox', { name: /desktop/i });
    await waitFor(() => expect(toggle).toBeChecked());

    await user.click(toggle);

    await waitFor(() =>
      expect(savePreferenceNamespace).toHaveBeenCalledWith('memory', {
        excludedTerms: [],
        suppressedSources: [],
      }),
    );
  });

  it('does not render a retired account read after replacement', async () => {
    let finish!: (value: { excludedTerms: string[]; suppressedSources: string[] }) => void;
    fetchStoredPreferenceNamespace.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const view = render(<MemoryExclusions />);
    fetchStoredPreferenceNamespace.mockResolvedValueOnce({
      excludedTerms: ['current-account'],
      suppressedSources: [],
    });
    replaceAccount();
    view.rerender(<MemoryExclusions />);
    expect(await screen.findByText('current-account')).toBeVisible();
    await act(async () => {
      finish({ excludedTerms: ['old-account'], suppressedSources: ['auto'] });
    });
    expect(screen.queryByText('old-account')).toBeNull();
    expect(screen.getByRole('checkbox', { name: /automatically captured/i })).not.toBeChecked();
  });

  it('ignores a retired account save failure and finally cleanup', async () => {
    let fail!: (reason: unknown) => void;
    savePreferenceNamespace.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const user = userEvent.setup();
    const view = render(<MemoryExclusions />);
    const toggle = screen.getByRole('checkbox', { name: /automatically captured/i });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    await waitFor(() => expect(savePreferenceNamespace).toHaveBeenCalledTimes(1));
    fetchStoredPreferenceNamespace.mockResolvedValueOnce({
      excludedTerms: ['current-account'],
      suppressedSources: [],
    });
    replaceAccount();
    view.rerender(<MemoryExclusions />);
    expect(await screen.findByText('current-account')).toBeVisible();
    await act(async () => {
      fail(new Error('old-account failure'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('checkbox', { name: /automatically captured/i })).toBeEnabled();
  });
});

type ImportedModule0 = typeof import('@/lib/identity/useSessionSnapshot');
type ImportedModule1 = typeof import('@/app/settings/_lib/preferences-client');

describe('adding a term that does not save', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    replaceAccount();
  });

  it('keeps the typed words in the box', async () => {
    savePreferenceNamespace.mockRejectedValueOnce(new Error('The save failed.'));
    const user = userEvent.setup();
    render(<MemoryExclusions />);
    const box = screen.getByRole('textbox', { name: 'Term to never remember' });
    await waitFor(() => expect(box).toBeEnabled());

    await user.type(box, 'Purple Kite{Enter}');

    expect(await screen.findByRole('alert')).toBeVisible();
    expect(box).toHaveValue('Purple Kite');
  });
});

describe('exclusions that could not be read, or were refused for an ended session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    replaceAccount();
  });

  it('reads them again on Try again', async () => {
    fetchStoredPreferenceNamespace.mockRejectedValueOnce(new Error('The read failed.'));
    const user = userEvent.setup();
    render(<MemoryExclusions />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('salary')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the session ended and offers the way to sign in', async () => {
    savePreferenceNamespace.mockRejectedValueOnce(
      Object.assign(new Error('Unauthorized'), { status: 401 }),
    );
    const user = userEvent.setup();
    render(<MemoryExclusions />);
    const box = screen.getByRole('textbox', { name: 'Term to never remember' });
    await waitFor(() => expect(box).toBeEnabled());

    await user.type(box, 'Purple Kite{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Your session has expired.');
    expect(screen.getByRole('link', { name: 'Sign in again' })).toBeVisible();
  });
});

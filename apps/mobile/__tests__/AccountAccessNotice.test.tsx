import { Alert, Modal, TextInput, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountUnavailableRefusal } from '@agiworkforce/cloud-contracts';

const mockSignOut = jest.fn();
jest.mock('../src/features/auth/store', () => ({
  useAuthStore: (select: (state: { signOut: () => Promise<void> }) => unknown) =>
    select({ signOut: () => mockSignOut() }),
}));

jest.mock('../src/features/accounts/deviceAccounts', () => ({
  DeviceAccountError: class DeviceAccountError extends Error {},
  deviceAccountErrorMessage: () => 'Could not log out. Try again.',
}));

const mockOpenWebContentPage = jest.fn();
jest.mock('../src/platform/webContentPage', () => ({
  openWebContentPage: (...args: unknown[]) => mockOpenWebContentPage(...args),
}));

import {
  AccountAccessNotice,
  AccountAccessNoticeHost,
  accountNoticeAction,
} from '../src/features/auth/components/AccountAccessNotice';
import {
  accountRequestSequence,
  clearAccountAccessNotice,
  noteAccountReachable,
  raiseAccountAccessNotice,
  useAccountAccessNoticeStore,
} from '../src/features/auth/services/accountAccessNotice';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const SUSPENDED: AccountUnavailableRefusal = {
  reason: 'suspended',
  message: 'Your account has been suspended.',
  recoveryPath: '/appeal',
};
const LOCKED: AccountUnavailableRefusal = {
  reason: 'locked',
  message: 'Your account is locked.',
  recoveryPath: '/auth/reset-password',
};
const DELETED: AccountUnavailableRefusal = {
  reason: 'deleted',
  message: 'This account has been deleted.',
  recoveryPath: null,
};
const UNKNOWN: AccountUnavailableRefusal = {
  reason: null,
  message: 'This account cannot be used.',
  recoveryPath: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  clearAccountAccessNotice();
  __resetCloudAccountSessionForTests();
  mockSignOut.mockResolvedValue(undefined);
});

describe('accountNoticeAction', () => {
  it('opens the page the server named', () => {
    expect(accountNoticeAction(SUSPENDED)).toEqual({ kind: 'open', path: '/appeal' });
    expect(accountNoticeAction(LOCKED)).toEqual({ kind: 'open', path: '/auth/reset-password' });
  });

  it('opens help for a reason this build does not know', () => {
    expect(accountNoticeAction(UNKNOWN)).toEqual({ kind: 'open', path: '/help' });
    expect(accountNoticeAction({ ...UNKNOWN, recoveryPath: '/somewhere' })).toEqual({
      kind: 'open',
      path: '/somewhere',
    });
  });

  it('sends a deleted account back to sign-in', () => {
    expect(accountNoticeAction(DELETED)).toEqual({ kind: 'sign-out' });
  });
});

describe('AccountAccessNotice', () => {
  function renderNotice(denial: AccountUnavailableRefusal) {
    const onSignOut = jest.fn();
    const onOpenPage = jest.fn();
    render(<AccountAccessNotice denial={denial} onSignOut={onSignOut} onOpenPage={onOpenPage} />);
    return { onSignOut, onOpenPage };
  }

  it('shows the suspended heading, the server sentence, the appeal and sign-out', () => {
    const { onSignOut, onOpenPage } = renderNotice(SUSPENDED);

    expect(screen.getByRole('header')).toHaveTextContent('This account is suspended');
    expect(screen.getByTestId('account-access-notice-message')).toHaveTextContent(
      'Your account has been suspended.',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Appeal this suspension' }));
    expect(onOpenPage).toHaveBeenCalledWith('/appeal');
    fireEvent.press(screen.getByRole('button', { name: 'When accounts are suspended' }));
    expect(onOpenPage).toHaveBeenLastCalledWith('/terms#s-11');
    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows the locked heading and opens password reset', () => {
    const { onOpenPage } = renderNotice(LOCKED);

    expect(screen.getByRole('header')).toHaveTextContent('This account is locked');
    fireEvent.press(screen.getByRole('button', { name: 'Reset your password' }));
    expect(onOpenPage).toHaveBeenCalledWith('/auth/reset-password');
    expect(screen.queryByRole('button', { name: 'When accounts are suspended' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeOnTheScreen();
  });

  it('shows a deleted account one way out, which signs out', () => {
    const { onSignOut } = renderNotice(DELETED);

    expect(screen.getByRole('header')).toHaveTextContent('This account has been deleted');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Back to sign-in' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows an unrecognised reason a heading and the help page', () => {
    const { onOpenPage } = renderNotice(UNKNOWN);

    expect(screen.getByRole('header')).toHaveTextContent('This account can’t be used right now');
    fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(onOpenPage).toHaveBeenCalledWith('/help');
  });
});

describe('AccountAccessNoticeHost', () => {
  function renderApp() {
    return render(
      <View>
        <TextInput testID="composer" />
        <AccountAccessNoticeHost />
      </View>,
    );
  }

  it('renders nothing while the account is usable', () => {
    renderApp();
    expect(screen.queryByTestId('account-access-notice')).toBeNull();
    expect(screen.queryByTestId('account-access-notice-message')).toBeNull();
  });

  it('covers the app in its own window when a call is refused, and ignores Android back', () => {
    renderApp();
    act(() => raiseAccountAccessNotice(SUSPENDED, '/api/me'));

    const window = screen.UNSAFE_getByType(Modal);
    expect(window.props.visible).toBe(true);
    expect(screen.getByTestId('account-access-notice')).toBeOnTheScreen();
    act(() => window.props.onRequestClose());
    expect(screen.getByTestId('account-access-notice')).toBeOnTheScreen();
    expect(useAccountAccessNoticeStore.getState().denial).not.toBeNull();
  });

  it('signs out only when the person asks, and reports a sign-out that fails', async () => {
    renderApp();
    act(() => raiseAccountAccessNotice(SUSPENDED, '/api/me'));
    expect(mockSignOut).not.toHaveBeenCalled();

    mockSignOut.mockRejectedValueOnce(new Error('offline'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    });

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      'Log out failed',
      'Could not log out. Try again.',
      expect.any(Array),
    );
    alert.mockRestore();
  });

  it('opens the appeal on the web from the primary action', () => {
    renderApp();
    act(() => raiseAccountAccessNotice(SUSPENDED, '/api/me'));

    fireEvent.press(screen.getByRole('button', { name: 'Appeal this suspension' }));
    expect(mockOpenWebContentPage).toHaveBeenCalledWith('/appeal');
  });

  it('goes away when the account signs out', () => {
    activateCloudAccount('suspended-user');
    renderApp();
    act(() => raiseAccountAccessNotice(SUSPENDED, '/api/me'));
    expect(screen.getByTestId('account-access-notice')).toBeOnTheScreen();

    act(() => invalidateCloudAccount());
    expect(screen.queryByTestId('account-access-notice')).toBeNull();
  });
});

describe('account access notice state', () => {
  it('survives the same account being activated again', () => {
    activateCloudAccount('suspended-user');
    raiseAccountAccessNotice(SUSPENDED, '/api/me');

    activateCloudAccount('suspended-user');
    expect(useAccountAccessNoticeStore.getState().denial).not.toBeNull();
  });

  it('clears when a different account signs in', () => {
    activateCloudAccount('suspended-user');
    raiseAccountAccessNotice(SUSPENDED, '/api/me');

    activateCloudAccount('other-user');
    expect(useAccountAccessNoticeStore.getState().denial).toBeNull();
  });

  it('clears only for a refused route answered after the notice was raised', () => {
    const before = accountRequestSequence();
    raiseAccountAccessNotice(SUSPENDED, '/api/me?fresh=1');

    noteAccountReachable('/api/models', accountRequestSequence());
    noteAccountReachable('/api/me', before);
    expect(useAccountAccessNoticeStore.getState().denial).not.toBeNull();

    noteAccountReachable('/api/me', accountRequestSequence());
    expect(useAccountAccessNoticeStore.getState().denial).toBeNull();
  });

  it('shows the latest refusal when the reason changes', () => {
    raiseAccountAccessNotice(LOCKED, '/api/me');
    raiseAccountAccessNotice(SUSPENDED, '/api/sync');

    expect(useAccountAccessNoticeStore.getState().denial?.reason).toBe('suspended');
    expect(useAccountAccessNoticeStore.getState().refusedPaths).toEqual(['/api/me', '/api/sync']);
  });
});

// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';

import { PasswordPanel, TwoFactorPanel } from './TwoFactor';

function Harness() {
  const securityForm = useForm({ defaultValues: { session_timeout: 30 } } as never);
  const passwordForm = useForm({
    defaultValues: { current_password: '', new_password: '', confirm_password: '' },
  } as never);
  return (
    <TwoFactorPanel
      securityForm={securityForm as never}
      isSaving={false}
      isUpdateSettingsPending={false}
      onSaveSecurity={vi.fn()}
      passwordPanel={
        <PasswordPanel
          passwordForm={passwordForm as never}
          isChangePasswordPending={false}
          blocked={false}
          hasPassword
          showNewPassword={false}
          showConfirmPassword={false}
          error={null}
          notice={null}
          onPasswordSubmit={vi.fn()}
          onReset={vi.fn()}
          onAcknowledge={vi.fn()}
          onToggleShowNewPassword={vi.fn()}
          onToggleShowConfirmPassword={vi.fn()}
        />
      }
    />
  );
}

describe('Security copy', () => {
  it('uses sentence case, like the rest of Settings', () => {
    render(<Harness />);

    expect(screen.getByText('Security settings')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save security settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument();
    expect(screen.queryByText('Security Settings')).toBeNull();
    expect(screen.queryByText('Change Password')).toBeNull();
  });

  it('marks the list of sign-out times as English, since it is drawn outside the section', () => {
    render(<Harness />);

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Sign out after inactivity' }), {
      key: 'Enter',
    });

    const list = screen.getByRole('listbox');
    expect(list).toHaveAttribute('lang', 'en');
    expect(list).toHaveAttribute('dir', 'ltr');
  });
});

/**
 * The Sign out control of the options page. Signing out asks once and says what it ends, what it removes
 * and what stays on this computer. A sign-out that could not be confirmed says that nothing changed and
 * can be tried again.
 */
export type LogoutKey =
  | 'optLogoutCancel'
  | 'optLogoutConfirm'
  | 'optLogoutAsk'
  | 'optLogoutFailed'
  | 'optLogoutHint'
  | 'optLogoutLabel'
  | 'optLoggingOut'
  | 'optLogoutNothingChanged'
  | 'optLogoutProfileFailed'
  | 'optProfileHint';

/** The hint under the Sign out row: what signing out ends. */
export function logoutHint(t: (key: LogoutKey) => string): string {
  return t('optLogoutHint');
}

/** The hint under the autofill profile: when its saved copy is removed. */
export function autofillProfileHint(t: (key: LogoutKey) => string): string {
  return t('optProfileHint');
}

export interface LogoutControlDependencies {
  /** Ends the session and then clears what belonged to it. Rejects with nothing cleared. */
  signOut: () => Promise<{ profileCleared: boolean }>;
  /** Draws the signed-out account row. */
  signedOut: () => void;
  status: HTMLElement;
  t: (key: LogoutKey) => string;
}

export interface LogoutControl {
  readonly button: HTMLButtonElement;
  readonly cancel: HTMLButtonElement;
}

export function createLogoutControl(deps: LogoutControlDependencies): LogoutControl {
  const button = document.createElement('button');
  button.className = 'opt-btn-danger';
  button.id = 'opt-logout-btn';
  button.type = 'button';
  button.textContent = deps.t('optLogoutLabel');
  const cancel = document.createElement('button');
  cancel.className = 'opt-btn-secondary';
  cancel.id = 'opt-logout-cancel';
  cancel.type = 'button';
  cancel.hidden = true;
  cancel.textContent = deps.t('optLogoutCancel');
  let armed = false;
  const disarm = (): void => {
    armed = false;
    button.textContent = deps.t('optLogoutLabel');
    cancel.hidden = true;
    deps.status.textContent = '';
  };
  cancel.addEventListener('click', disarm);
  button.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      button.textContent = deps.t('optLogoutConfirm');
      cancel.hidden = false;
      deps.status.textContent = deps.t('optLogoutAsk');
      return;
    }
    cancel.hidden = true;
    button.textContent = deps.t('optLoggingOut');
    button.disabled = true;
    try {
      const { profileCleared } = await deps.signOut();
      deps.signedOut();
      deps.status.textContent = profileCleared ? '' : deps.t('optLogoutProfileFailed');
    } catch {
      deps.status.textContent = deps.t('optLogoutNothingChanged');
      armed = false;
      button.textContent = deps.t('optLogoutFailed');
      button.disabled = false;
    }
  });
  return { button, cancel };
}

/**
 * The Log out control of the options page. Logging out asks once and says what it ends (the AGI web app's
 * session as well as this browser's, and the saved autofill profile on this device), and a failure is
 * worded through the extension's own locale catalog, not a bare "Error".
 */
export type LogoutKey =
  | 'optLogoutCancel'
  | 'optLogoutConfirm'
  | 'optLogoutAsk'
  | 'optLogoutFailed'
  | 'optLogoutHint'
  | 'optLogoutLabel'
  | 'optLoggingOut'
  | 'optLogoutBothFailed'
  | 'optLogoutWebFailed'
  | 'optLogoutProfileFailed';

/** The hint under the Log out row: what logging out ends. */
export function logoutHint(t: (key: LogoutKey) => string): string {
  return t('optLogoutHint');
}

export interface LogoutControlDependencies {
  /** Ends the session here, the web session and the saved profile; says which of those happened. */
  signOut: () => Promise<{ webSessionEnded: boolean; profileCleared: boolean }>;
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
      const { webSessionEnded, profileCleared } = await deps.signOut();
      deps.signedOut();
      if (!webSessionEnded && !profileCleared) {
        deps.status.textContent = deps.t('optLogoutBothFailed');
      } else if (!webSessionEnded) {
        deps.status.textContent = deps.t('optLogoutWebFailed');
      } else if (!profileCleared) {
        deps.status.textContent = deps.t('optLogoutProfileFailed');
      } else {
        deps.status.textContent = '';
      }
    } catch {
      armed = false;
      button.textContent = deps.t('optLogoutFailed');
      button.disabled = false;
    }
  });
  return { button, cancel };
}

import { app } from 'electron';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SettingRefused } from './settingRefused';
import { getPreferences, saveSettings, saveSettingsDurably } from './settingsStore';

const LOGIN_ITEMS_PLACE: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'System Settings, General, Login Items',
  win32: 'Settings, Apps, Startup',
};

function loginItemsPlace(): string {
  return LOGIN_ITEMS_PLACE[process.platform] ?? "your system's login items";
}

function refusalReason(enabled: boolean): string {
  const name = PRODUCT_NAMES.desktop;
  if (!enabled) {
    return `This computer still opens ${name} at login. Turn it off in ${loginItemsPlace()}.`;
  }
  return app.getLoginItemSettings().status === 'requires-approval'
    ? `macOS waits for you to allow this: turn on ${name} in ${LOGIN_ITEMS_PLACE.darwin}.`
    : `This computer did not add ${name} to what opens at login. Add it in ${loginItemsPlace()}.`;
}

/**
 * Opt-in launch at login.
 *
 * The login item lives in the system, and a person can remove it in System
 * Settings without opening this app, so the system's answer is what the app
 * reports and the stored choice follows it. Re-adding the item on the next
 * launch would overrule a choice the person made outside the app.
 */
export function isLaunchAtLoginEnabled(): boolean {
  return app.getLoginItemSettings().openAtLogin;
}

export function syncLaunchAtLogin(): void {
  const enabled = isLaunchAtLoginEnabled();
  if (getPreferences().launchAtLogin !== enabled) saveSettings({ launchAtLogin: enabled });
}

/** Saves what the system then holds, and throws with what to do when that is not what was asked. */
export function setLaunchAtLogin(enabled: boolean): void {
  saveSettingsDurably({ launchAtLogin: enabled });
  app.setLoginItemSettings({ openAtLogin: enabled });
  const applied = isLaunchAtLoginEnabled();
  saveSettings({ launchAtLogin: applied });
  if (applied !== enabled) throw new SettingRefused(refusalReason(enabled));
}

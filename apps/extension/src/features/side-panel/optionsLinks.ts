export const OPTIONS_DESTINATION = {
  permissions: 'opt-permissions',
  shortcuts: 'opt-shortcuts',
  help: 'opt-help',
  privacy: 'opt-privacy',
} as const;

export type OptionsDestinationId = (typeof OPTIONS_DESTINATION)[keyof typeof OPTIONS_DESTINATION];

export function optionsDestinationUrl(target: OptionsDestinationId): string {
  return `${chrome.runtime.getURL('src/options.html')}#${target}`;
}

/**
 * Opens a settings section, reusing a settings tab that is already open. The
 * settings page follows hash changes, so switching the open tab's hash shows the
 * section without a reload; each menu item used to add another settings tab.
 */
export async function openOptionsDestination(target: OptionsDestinationId): Promise<void> {
  const url = optionsDestinationUrl(target);
  const page = chrome.runtime.getURL('src/options.html');
  try {
    // Match patterns do not accept the chrome-extension scheme, so filter by URL here.
    const existing = (await chrome.tabs.query({})).find(
      (tab) => tab.id !== undefined && tab.url?.startsWith(page),
    );
    if (existing?.id !== undefined) {
      await chrome.tabs.update(existing.id, { url, active: true });
      await chrome.windows.update(existing.windowId, { focused: true });
      return;
    }
  } catch {
    // The tab closed between the query and the update: open a new one instead.
  }
  await chrome.tabs.create({ url });
}

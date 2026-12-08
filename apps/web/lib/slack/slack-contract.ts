export const SLACK_SETTINGS_SECTION = 'slack';
export const SLACK_SETTINGS_STATUS_PARAM = 'slack';
export const SLACK_INSTALL_PATH = '/api/slack/install';

export const SLACK_INSTALL_STATUSES = [
  'installed',
  'already_installed',
  'denied',
  'invalid_state',
  'unavailable',
  'workspace_install_only',
  'failed',
] as const;

export type SlackInstallStatus = (typeof SLACK_INSTALL_STATUSES)[number];

export function isSlackInstallStatus(value: unknown): value is SlackInstallStatus {
  return typeof value === 'string' && (SLACK_INSTALL_STATUSES as readonly string[]).includes(value);
}

export const SLACK_LINK_RESULT_PARAM = 'result';

export const SLACK_LINK_RESULTS = [
  'linked',
  'denied',
  'mismatch',
  'expired',
  'conflict',
  'invalid_state',
  'not_allowed',
  'unavailable',
  'failed',
] as const;

export type SlackLinkResult = (typeof SLACK_LINK_RESULTS)[number];

export function isSlackLinkResult(value: unknown): value is SlackLinkResult {
  return typeof value === 'string' && (SLACK_LINK_RESULTS as readonly string[]).includes(value);
}

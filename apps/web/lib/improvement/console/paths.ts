/** Where the console lives and how an address opens one part of it. Read by the server and the page. */
export const IMPROVEMENT_CONSOLE_PATH = '/admin/improvement';

export const CONSOLE_SECTIONS = [
  'needs-you',
  'problems',
  'reports',
  'engineering',
  'approvals',
  'agents',
] as const;
export type ConsoleSection = (typeof CONSOLE_SECTIONS)[number];

export function consoleHref(
  section: ConsoleSection,
  filters: Readonly<Record<string, string>> = {},
): string {
  return `${IMPROVEMENT_CONSOLE_PATH}?${new URLSearchParams({ section, ...filters })}`;
}

export function issueHref(issueId: string): string {
  return consoleHref('problems', { issue: issueId });
}

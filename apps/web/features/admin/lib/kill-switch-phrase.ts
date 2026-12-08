/**
 * The phrase an operator types to switch something back on. Switching off and
 * switching back on each reach everyone the switch covers, so the server checks
 * a phrase in both directions; the one for switching off is
 * `killSwitchConfirmation` in operator-actions.
 */
export function killSwitchReleaseConfirmation(subject: string): string {
  return `turn on ${subject}`;
}

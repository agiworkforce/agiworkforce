export const BULK_RESET_CONFIRMATION = 'RESET ALL USAGE';

/** The phrase an operator types to switch something off for everyone it covers. */
export function killSwitchConfirmation(subject: string): string {
  return `turn off ${subject}`;
}

/** The phrase an operator types to reopen a subject a mandatory restriction holds. */
export function restrictionLiftConfirmation(kind: string, id: string): string {
  return `lift ${kind} ${id}`;
}

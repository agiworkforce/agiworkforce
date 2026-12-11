import { MICROUSD_PER_CREDIT } from '@agiworkforce/types';

export const BULK_RESET_CONFIRMATION = 'RESET ALL USAGE';

/**
 * What a fleet-wide reset's step-up proof is bound to. The page passes it to
 * `withStepUp` and the route to `requireStepUp`, so a proof for one cannot
 * stand in for the other.
 */
export const RESET_ALL_STEP_UP_RESOURCE = 'all-accounts';

/**
 * The exact micro-dollar amount a goodwill grant of this many credits carries,
 * or null when the number is not positive or is finer than one micro-dollar.
 * Never rounds: a credit is half a cent, so a cent-based amount would turn 5
 * credits into 6.
 */
export function grantMicrousdForCredits(credits: number): number | null {
  if (!Number.isFinite(credits) || credits <= 0) return null;
  const exact = credits * MICROUSD_PER_CREDIT;
  const whole = Math.round(exact);
  return Math.abs(exact - whole) < 1e-6 && Number.isSafeInteger(whole) ? whole : null;
}

/** The phrase an operator types to switch something off for everyone it covers. */
export function killSwitchConfirmation(subject: string): string {
  return `turn off ${subject}`;
}

/** The phrase an operator types to reopen a subject a mandatory restriction holds. */
export function restrictionLiftConfirmation(kind: string, id: string): string {
  return `lift ${kind} ${id}`;
}

/** The phrase an operator types for a Free program change that refuses Free requests. */
export const FREE_PROGRAM_PAUSE_PHRASE = 'pause free usage';

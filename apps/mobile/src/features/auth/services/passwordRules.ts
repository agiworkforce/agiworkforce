/** The shortest password the account service accepts; it also refuses guessable and breached ones. */
export const MINIMUM_PASSWORD_LENGTH = 8;

export function isLongEnoughPassword(password: string): boolean {
  return password.length >= MINIMUM_PASSWORD_LENGTH;
}

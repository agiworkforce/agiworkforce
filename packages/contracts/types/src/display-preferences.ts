/**
 * Account display preferences that every surface reads. They live in the
 * `appearance` namespace of the account settings document, beside theme, text
 * size and the other presentation choices, and are written as partial updates
 * so one surface never replaces another's keys.
 */
export const DISPLAY_PREFERENCES_NAMESPACE = 'appearance';

/** "Show model name under responses": the model and effort line under each reply. */
export const SHOW_MODEL_NAME_KEY = 'showModelName';

export const SHOW_MODEL_NAME_DEFAULT = false;

/**
 * Reads the setting from the stored namespace object. Anything but an explicit
 * boolean is the default, so a missing, partial or corrupt document hides the line.
 */
export function readShowModelName(stored: unknown): boolean {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return SHOW_MODEL_NAME_DEFAULT;
  }
  const value = (stored as Record<string, unknown>)[SHOW_MODEL_NAME_KEY];
  return typeof value === 'boolean' ? value : SHOW_MODEL_NAME_DEFAULT;
}

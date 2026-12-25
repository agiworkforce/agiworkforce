/**
 * A change to a setting that this shell did not make, with the reason in words
 * for the person who asked. Anything else that goes wrong while a setting is
 * written is not one of these, and its text is not shown.
 */
export class SettingRefused extends Error {
  constructor(reason: string, options?: ErrorOptions) {
    super(reason, options);
    this.name = 'SettingRefused';
  }
}

import path from 'node:path';
import { PRODUCT_NAMES } from '@agiworkforce/types';

/**
 * The folder this app has always kept its data in, named after the app's
 * earlier name. Renaming it would leave every existing install's settings,
 * sessions, pairing and browser host behind, so it stays fixed.
 */
export const USER_DATA_FOLDER = 'AGI Cloud';

/**
 * An unpackaged build (a developer or QA run) may name its own data folder, so
 * it never opens, migrates or overwrites the data of an installed copy on the
 * same computer. A packaged build ignores it, like AGI_CLOUD_APP_ORIGIN.
 */
export const DEV_USER_DATA_DIR_ENV = 'AGI_DESKTOP_USER_DATA_DIR';

interface NamedApp {
  isPackaged?: boolean;
  getPath(name: 'appData'): string;
  setPath(name: 'userData', value: string): void;
  setName(name: string): void;
}

/** Runs before the single-instance lock, which lives in the data folder. */
export function settleAppIdentity(
  app: NamedApp,
  env: Readonly<Record<string, string | undefined>> = process.env,
): void {
  const devFolder = env[DEV_USER_DATA_DIR_ENV]?.trim();
  if (app.isPackaged === false && devFolder && path.isAbsolute(devFolder)) {
    app.setPath('userData', devFolder);
  } else {
    app.setPath('userData', path.join(app.getPath('appData'), USER_DATA_FOLDER));
  }
  app.setName(PRODUCT_NAMES.desktop);
}

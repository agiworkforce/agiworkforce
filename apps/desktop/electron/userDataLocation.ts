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

type Environment = Readonly<Record<string, string | undefined>>;

function ownDataFolder(app: Pick<NamedApp, 'isPackaged'>, env: Environment): string | null {
  const folder = env[DEV_USER_DATA_DIR_ENV]?.trim();
  return app.isPackaged === false && folder && path.isAbsolute(folder) ? folder : null;
}

/**
 * Whether this is a run beside an installed copy, which then also keeps what the system holds for
 * the app: the browser's sign-in links would otherwise open this run from then on.
 */
export function runsBesideInstalledCopy(
  app: Pick<NamedApp, 'isPackaged'>,
  env: Environment = process.env,
): boolean {
  return ownDataFolder(app, env) !== null;
}

/** Runs before the single-instance lock, which lives in the data folder. */
export function settleAppIdentity(app: NamedApp, env: Environment = process.env): void {
  const devFolder = ownDataFolder(app, env);
  if (devFolder !== null) {
    app.setPath('userData', devFolder);
  } else {
    app.setPath('userData', path.join(app.getPath('appData'), USER_DATA_FOLDER));
  }
  app.setName(PRODUCT_NAMES.desktop);
}

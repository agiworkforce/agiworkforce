import { PRODUCT_NAMES } from '@agiworkforce/types';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEV_USER_DATA_DIR_ENV,
  runsBesideInstalledCopy,
  settleAppIdentity,
  USER_DATA_FOLDER,
} from '../userDataLocation';

function fakeApp(isPackaged?: boolean) {
  const calls: string[] = [];
  const paths = new Map<string, string>();
  return {
    isPackaged,
    calls,
    paths,
    getPath: (name: 'appData') => {
      calls.push(`getPath:${name}`);
      return '/Users/someone/Library/Application Support';
    },
    setPath: (name: 'userData', value: string) => {
      calls.push(`setPath:${name}`);
      paths.set(name, value);
    },
    setName: (name: string) => {
      calls.push(`setName:${name}`);
    },
  };
}

describe('settleAppIdentity', () => {
  it('keeps existing installs on the data folder they already use', () => {
    const app = fakeApp();
    settleAppIdentity(app);
    expect(USER_DATA_FOLDER).toBe('AGI Cloud');
    expect(app.paths.get('userData')).toBe(
      path.join('/Users/someone/Library/Application Support', 'AGI Cloud'),
    );
  });

  it('pins the data folder before the new name could move it', () => {
    const app = fakeApp();
    settleAppIdentity(app);
    expect(app.calls).toEqual([
      'getPath:appData',
      'setPath:userData',
      `setName:${PRODUCT_NAMES.desktop}`,
    ]);
  });

  it('lets an unpackaged run keep its data in a folder of its own', () => {
    const app = fakeApp(false);
    settleAppIdentity(app, { [DEV_USER_DATA_DIR_ENV]: '/tmp/agi-qa-desktop' });
    expect(app.paths.get('userData')).toBe('/tmp/agi-qa-desktop');
  });

  it('ignores that folder in a packaged app', () => {
    const app = fakeApp(true);
    settleAppIdentity(app, { [DEV_USER_DATA_DIR_ENV]: '/tmp/agi-qa-desktop' });
    expect(app.paths.get('userData')).toBe(
      path.join('/Users/someone/Library/Application Support', 'AGI Cloud'),
    );
  });
});

describe('runsBesideInstalledCopy', () => {
  const apart = { [DEV_USER_DATA_DIR_ENV]: '/tmp/agi-qa-desktop' };

  it('leaves the sign-in links of the system to the installed app in a run with a folder of its own', () => {
    expect(runsBesideInstalledCopy(fakeApp(false), apart)).toBe(true);
  });

  it('takes them in every other run, a packaged one with that setting included', () => {
    expect(runsBesideInstalledCopy(fakeApp(false), {})).toBe(false);
    expect(runsBesideInstalledCopy(fakeApp(false), { [DEV_USER_DATA_DIR_ENV]: 'relative' })).toBe(
      false,
    );
    expect(runsBesideInstalledCopy(fakeApp(true), apart)).toBe(false);
  });
});

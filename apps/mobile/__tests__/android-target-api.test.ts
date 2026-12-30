import { readdirSync } from 'node:fs';
import path from 'node:path';
import config from '../app.config.js';

/**
 * Google Play has required API 36 for new submissions and for updates since
 * 2026-08-31. API 35 only keeps an already-published app available to existing
 * users; it does not let a new build through.
 *
 * The level is written down in app.config.js so that an Expo default that lags
 * behind Play cannot lower it: an AAB below the level is rejected at submission,
 * which is the most expensive place to find out.
 */
const PLAY_MINIMUM_TARGET_API = 36;

function androidBuildProperties(): Record<string, unknown> {
  const resolved = typeof config === 'function' ? config({ config: {} }) : config;
  const app = (resolved as { expo?: unknown }).expo ?? resolved;
  const plugins = (app as { plugins?: unknown[] }).plugins ?? [];
  const entry = plugins.find(
    (plugin): plugin is [string, { android?: Record<string, unknown> }] =>
      Array.isArray(plugin) && plugin[0] === 'expo-build-properties',
  );
  if (!entry) throw new Error('expo-build-properties is not configured');
  return entry[1].android ?? {};
}

describe('Android target API level', () => {
  it('targets at least the API level Play requires for a new submission', () => {
    const android = androidBuildProperties();
    expect(android['targetSdkVersion']).toBeGreaterThanOrEqual(PLAY_MINIMUM_TARGET_API);
  });

  it('leaves the compile SDK to Expo, whose own libraries need the one it ships with', () => {
    const android = androidBuildProperties();
    expect(android['compileSdkVersion']).toBeUndefined();
    expect(android['buildToolsVersion']).toBeUndefined();
  });
});

describe('Android processor types in the store bundle', () => {
  const packageDirectory = (name: string) =>
    path.dirname(require.resolve(`${name}/package.json`, { paths: [path.join(__dirname, '..')] }));
  const directories = (root: string) =>
    readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

  it('holds the 64-bit type of phones and the one of emulators and Chromebooks', () => {
    expect(androidBuildProperties()['buildArchs']).toEqual(['arm64-v8a', 'x86_64']);
  });

  it('offers no type the on-device model library was not built for', () => {
    const built = directories(
      path.join(packageDirectory('llama.rn'), 'android', 'src', 'main', 'jniLibs'),
    );
    expect(built).toEqual(
      expect.arrayContaining(androidBuildProperties()['buildArchs'] as string[]),
    );
  });
});

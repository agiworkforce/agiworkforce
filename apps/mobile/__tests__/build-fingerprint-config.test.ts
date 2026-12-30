import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const mobileRoot = join(__dirname, '..');
const RELEASE = {
  APP_ENV: 'production',
  EXPO_PUBLIC_APP_ENV: 'production',
  EXPO_PUBLIC_API_URL: 'https://agiworkforce.com',
  EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_contract_test',
};
// What a build machine adds to the environment that the release command had.
const inBuild = (platform: string) => ({
  EAS_BUILD: 'true',
  EAS_BUILD_PLATFORM: platform,
  EAS_BUILD_PROFILE: 'production',
  EAS_BUILD_RUNNER: 'eas-build',
});

// In a process of its own: Expo loads the libraries' plugins past Jest's copy of the environment.
function configWith(env: Record<string, string>) {
  const output = execFileSync(
    process.execPath,
    ['-e', "console.log('\\n' + JSON.stringify(require('expo/config').getConfig('.').exp))"],
    {
      cwd: mobileRoot,
      encoding: 'utf8',
      env: { NODE_ENV: 'development', PATH: process.env.PATH, HOME: process.env.HOME, ...env },
    },
  );
  return JSON.parse(output.trim().split('\n').at(-1)!) as {
    ios: { entitlements: Record<string, unknown> };
  };
}

describe('the configuration that the build fingerprint covers', () => {
  it.each(['ios', 'android'])('is the same before and inside an EAS build for %s', (platform) => {
    const before = configWith(RELEASE);
    expect(before.ios.entitlements).toHaveProperty([
      'com.apple.developer.kernel.increased-memory-limit',
    ]);
    expect(configWith({ ...RELEASE, ...inBuild(platform) })).toEqual(before);
  });
});

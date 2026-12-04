/* eslint-disable @typescript-eslint/no-require-imports */
import { dirname, join } from 'node:path';

const { stripDevLauncherLocalNetwork } =
  require('../native/ios/withoutDevLauncherLocalNetwork.cjs') as {
    stripDevLauncherLocalNetwork: (infoPlist: Record<string, unknown>) => Record<string, unknown>;
  };

const mobileRoot = join(__dirname, '..');
const DEV_LAUNCHER_SERVICE = '_expo._tcp';
const STRIP_PLUGIN = './native/ios/withoutDevLauncherLocalNetwork.cjs';

type IosMod = (config: Record<string, unknown>) => Promise<{ modResults: Record<string, unknown> }>;
type PrebuildConfig = Record<string, unknown> & {
  plugins: unknown[];
  mods: { ios: { infoPlist: IosMod; podfileProperties: IosMod } };
};

const CONFIG_ENV = {
  EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_contract_test',
  EXPO_PUBLIC_API_URL: 'https://agiworkforce.com',
};

// Runs the same plugin chain as `expo prebuild`, including the auto-applied expo-dev-client
// plugin that adds the local-network keys, without writing the native project.
async function prebuildIos(appEnv: string, modName: 'infoPlist' | 'podfileProperties') {
  const env = { ...CONFIG_ENV, APP_ENV: appEnv };
  const previous = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  Object.assign(process.env, env);
  try {
    jest.resetModules();
    const prebuildConfig = require(
      require.resolve('@expo/prebuild-config', {
        paths: [dirname(require.resolve('expo/package.json'))],
      }),
    ) as {
      getPrebuildConfigAsync: (
        projectRoot: string,
        options: { platforms: string[] },
      ) => Promise<{ exp: PrebuildConfig }>;
    };
    const { exp } = await prebuildConfig.getPrebuildConfigAsync(mobileRoot, {
      platforms: ['ios'],
    });
    const { modResults } = await exp.mods.ios[modName]({
      ...exp,
      modRawConfig: exp,
      modResults: {},
      modRequest: {
        projectRoot: mobileRoot,
        platformProjectRoot: join(mobileRoot, 'ios'),
        platform: 'ios',
        modName,
        introspect: true,
      },
    });
    return { plugins: exp.plugins, modResults };
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

describe('Expo Dev Launcher local-network keys', () => {
  it.each(['production', 'preview'])(
    'leaves no dev launcher Bonjour service or purpose string in the %s Info.plist',
    async (appEnv) => {
      const { plugins, modResults } = await prebuildIos(appEnv, 'infoPlist');
      expect(plugins).toContain(STRIP_PLUGIN);
      expect(modResults.NSBonjourServices).toBeUndefined();
      expect(modResults.NSLocalNetworkUsageDescription).toBeUndefined();
    },
    60_000,
  );

  it('keeps both keys in development builds, where the dev launcher finds the local server', async () => {
    const { plugins, modResults } = await prebuildIos('development', 'infoPlist');
    expect(plugins).not.toContain(STRIP_PLUGIN);
    expect(modResults.NSBonjourServices).toContain(DEV_LAUNCHER_SERVICE);
    expect(modResults.NSLocalNetworkUsageDescription).toEqual(
      expect.stringContaining('Expo Dev Launcher'),
    );
  }, 60_000);

  it('removes only the dev launcher entries and keeps any other local-network keys', () => {
    expect(
      stripDevLauncherLocalNetwork({
        NSBonjourServices: ['_expo._tcp.', '_share._tcp'],
        NSLocalNetworkUsageDescription: 'Finds your computer on this network.',
      }),
    ).toEqual({
      NSBonjourServices: ['_share._tcp'],
      NSLocalNetworkUsageDescription: 'Finds your computer on this network.',
    });
    expect(stripDevLauncherLocalNetwork({ UIStatusBarHidden: true })).toEqual({
      UIStatusBarHidden: true,
    });
  });
});

describe('precompiled Expo modules', () => {
  it('builds Expo modules from source, so SDWebImage ships its own privacy manifest', async () => {
    const { modResults } = await prebuildIos('production', 'podfileProperties');
    expect(modResults.EXPO_USE_PRECOMPILED_MODULES).toBe('false');
  }, 60_000);
});

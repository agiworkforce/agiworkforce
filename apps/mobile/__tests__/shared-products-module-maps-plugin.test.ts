/* eslint-disable @typescript-eslint/no-require-imports */

const { patchPodfile } = require('../native/ios/withSharedProductsModuleMaps.cjs') as {
  patchPodfile: (contents: string) => string;
};
const appConfig = require('../app.config.js') as { expo: { plugins?: unknown[] } };

const STOCK_PODFILE = `target 'Mobile' do
  use_expo_modules!

  use_react_native!(
    :path => config[:reactNativePath],
  )

  post_install do |installer|
    react_native_post_install(
      installer,
      config[:reactNativePath],
      :mac_catalyst_enabled => false,
      :ccache_enabled => ccache_enabled?(podfile_properties),
    )
  end
end
`;

describe('module maps of the pods that share the products folder', () => {
  it('is part of the iOS build', () => {
    expect(appConfig.expo.plugins).toContain('./native/ios/withSharedProductsModuleMaps.cjs');
  });

  it('runs after React Native has moved the pods, inside the same post_install', () => {
    const patched = patchPodfile(STOCK_PODFILE);
    const moved = patched.indexOf('react_native_post_install(');
    const rewritten = patched.indexOf("module_map.sub('umbrella header', 'header')");
    expect(moved).toBeGreaterThan(-1);
    expect(rewritten).toBeGreaterThan(moved);
    expect(patched.endsWith('    end\n  end\nend\n')).toBe(true);
    expect(patched).toContain("== '${PODS_CONFIGURATION_BUILD_DIR}'");
    expect(patched).toContain('.sub(/^ *module \\* \\{ export \\* \\}\\n/');
  });

  it('changes a Podfile once', () => {
    const patched = patchPodfile(STOCK_PODFILE);
    expect(patchPodfile(patched)).toBe(patched);
  });

  it('stops the build setup when the Podfile no longer has the place it belongs to', () => {
    expect(() => patchPodfile("target 'Mobile' do\nend\n")).toThrow(/react_native_post_install/);
  });
});

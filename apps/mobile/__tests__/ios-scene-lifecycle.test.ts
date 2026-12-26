import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { parse as parsePlist } from 'plist';
import config from '../app.config.js';

/**
 * An app built with the iOS 27 SDK traps in UIKit
 * (`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`) before
 * JavaScript loads unless it adopts the scene lifecycle, and App Store Connect
 * refuses a binary without a launch screen entry. Both come from Expo's native
 * template, so the installed template is what has to carry them. The crash only
 * shows on a device or simulator running iOS 27, never in a unit test or CI.
 */
const TEMPLATE_ROOT = 'package/ios/HelloWorld';
const templateArchive = join(dirname(require.resolve('expo/package.json')), 'template.tgz');

function templateFile(name: string): string {
  return execFileSync('tar', ['-xzOf', templateArchive, `${TEMPLATE_ROOT}/${name}`], {
    encoding: 'utf8',
  });
}

interface SceneManifest {
  UIApplicationSupportsMultipleScenes: boolean;
  UISceneConfigurations: {
    UIWindowSceneSessionRoleApplication: Array<{ UISceneDelegateClassName: string }>;
  };
}

const templateInfoPlist = parsePlist(templateFile('Info.plist')) as unknown as Record<
  string,
  unknown
>;
const appInfoPlist = config.expo.ios.infoPlist as Record<string, unknown>;

describe('iOS 27 launch requirements', () => {
  it('hands the window to a scene delegate, so the app launches on iOS 27', () => {
    const manifest = templateInfoPlist['UIApplicationSceneManifest'] as SceneManifest;
    expect(
      manifest.UISceneConfigurations.UIWindowSceneSessionRoleApplication[0]
        ?.UISceneDelegateClassName,
    ).toBe('$(PRODUCT_MODULE_NAME).SceneDelegate');
    expect(templateFile('SceneDelegate.swift')).toContain(
      'class SceneDelegate: ExpoAppSceneDelegate',
    );
    expect(appInfoPlist).not.toHaveProperty('UIApplicationSceneManifest');
  });

  it('keeps one scene, because React Native starts a single window', () => {
    const manifest = templateInfoPlist['UIApplicationSceneManifest'] as SceneManifest;
    expect(manifest.UIApplicationSupportsMultipleScenes).toBe(false);
  });

  it('declares a launch screen, which App Store Connect requires', () => {
    expect(templateInfoPlist['UILaunchStoryboardName']).toBe('SplashScreen');
    expect(appInfoPlist).not.toHaveProperty('UILaunchStoryboardName');
  });
});

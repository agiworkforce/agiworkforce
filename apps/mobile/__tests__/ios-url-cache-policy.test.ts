import fs from 'fs';
import path from 'path';

// MOBILE-URLCACHE-CHAT-AFTER-LOGOUT-01: authenticated responses must never persist in an iOS HTTP
// cache. These checks tie the app's native policy to the hooks the installed React Native and Expo
// sources really expose, so a dependency upgrade that drops a hook fails here, not on a device.

const nativeRoot = path.join(__dirname, '..', 'native', 'ios');
const readNative = (relPath: string) => fs.readFileSync(path.join(nativeRoot, relPath), 'utf8');
const policy = () => readNative('AGIURLCachePolicy.m');

function readPackageFile(packageName: string, relPath: string) {
  const root = path.dirname(require.resolve(`${packageName}/package.json`));
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

describe('AGIURLCachePolicy native file', () => {
  it('is copied into the app target by the native modules plugin', () => {
    const plugin = readNative('withAGINativeModulesIOS.cjs');
    const start = plugin.indexOf('const TOP_LEVEL_FILES = [');
    const list = plugin.slice(start, plugin.indexOf('];', start));
    expect(list).toContain("'AGIURLCachePolicy.m'");
  });

  it('installs the policy at image load, before any session exists', () => {
    expect(policy()).toMatch(/\+ \(void\)load\s*\{/);
  });

  it('replaces the shared URLCache with one that stores nothing', () => {
    expect(policy()).toMatch(
      /\[NSURLCache setSharedURLCache:\[\[NSURLCache alloc\] initWithMemoryCapacity:0\s+diskCapacity:0/,
    );
  });

  it('gives React Native networking and Expo fetch a configuration with no cache', () => {
    const source = policy();
    expect(source).toContain('configuration.URLCache = nil;');
    expect(source).toContain(
      'configuration.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;',
    );
    expect(source).toContain('RCTSetCustomNSURLSessionConfigurationProvider(');
    expect(source).toContain('NSClassFromString(@"EXFetchCustomExtension")');
    expect(source).toContain('NSSelectorFromString(@"setCustomURLSessionConfigurationProvider:")');
  });

  it('keeps the cookie and Wi-Fi-only defaults the libraries apply without a provider', () => {
    const source = policy();
    expect(source).toContain('configuration.HTTPShouldSetCookies = YES;');
    expect(source).toContain(
      'configuration.HTTPCookieAcceptPolicy = NSHTTPCookieAcceptPolicyAlways;',
    );
    expect(source).toContain(
      'configuration.HTTPCookieStorage = [NSHTTPCookieStorage sharedHTTPCookieStorage];',
    );
    expect(source).toContain('@"ReactNetworkForceWifiOnly"');
  });

  it('deletes the cache files an older build wrote', () => {
    const source = policy();
    expect(source).toContain('NSCachesDirectory');
    expect(source).toContain('[[NSBundle mainBundle] bundleIdentifier]');
    for (const name of ['Cache.db', 'Cache.db-wal', 'Cache.db-shm', 'fsCachedData']) {
      expect(source).toContain(`@"${name}"`);
    }
    expect(source.indexOf('AGIRemoveLegacyURLCacheFiles();')).toBeLessThan(
      source.indexOf('[NSURLCache setSharedURLCache:'),
    );
  });

  it('leaves TLS pinning to App Transport Security', () => {
    const source = policy().replace(/\/\/.*$/gm, '');
    expect(source).not.toMatch(
      /NSAppTransportSecurity|NSPinnedDomains|ephemeralSessionConfiguration/,
    );
    expect(source).not.toMatch(/didReceiveChallenge|setDelegate|protocolClasses/);
  });
});

describe('hooks in the installed libraries', () => {
  it('React Native networking accepts a session configuration provider', () => {
    const header = readPackageFile('react-native', 'Libraries/Network/RCTHTTPRequestHandler.h');
    expect(header).toContain(
      'RCT_EXTERN void RCTSetCustomNSURLSessionConfigurationProvider(NSURLSessionConfigurationProvider',
    );
    const handler = readPackageFile('react-native', 'Libraries/Network/RCTHTTPRequestHandler.mm');
    expect(handler).toContain('configuration = urlSessionConfigurationProvider();');
  });

  it('Expo fetch accepts a session configuration provider under the selector the policy calls', () => {
    const extension = readPackageFile('expo', 'ios/Expo/Fetch/ExpoFetchCustomExtension.swift');
    expect(extension).toContain('@objc(EXFetchCustomExtension)');
    expect(extension).toMatch(
      /@objc\s+public static func setCustomURLSessionConfigurationProvider\(_ provider: URLSessionConfigurationProvider\?\)/,
    );
    const fetchModule = readPackageFile('expo', 'ios/Expo/Fetch/ExpoFetchModule.swift');
    expect(fetchModule).toContain('let concreteConfig = urlSessionConfigurationProvider()');
  });
});

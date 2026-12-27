#import <Foundation/Foundation.h>
#import <React/RCTHTTPRequestHandler.h>
#import <objc/message.h>
#import <os/log.h>

// Authenticated API responses (chat text, account data) must never persist in an HTTP cache:
// the server marks them no-store, yet CFNetwork wrote them to Library/Caches/<bundle id>/Cache.db
// and they outlived Log out. Three layers keep every response body off the disk:
//   1. the shared URLCache is replaced with a zero-capacity one before any session exists, which
//      covers every session built from URLSessionConfiguration.default (the dev client's network
//      inspector, image downloaders, URLSession.shared in App Intents);
//   2. React Native networking and Expo fetch get a configuration with no URLCache at all, so a
//      library that later installs its own shared cache still cannot reach them;
//   3. the cache files an older build wrote are deleted at every launch.
// TLS pinning is unaffected: it is the ATS NSPinnedDomains Info.plist key, which applies to every
// URLSession in the process regardless of its configuration or delegate.

static NSURLSessionConfiguration *AGINoStoreSessionConfiguration(void)
{
  NSURLSessionConfiguration *configuration = [NSURLSessionConfiguration defaultSessionConfiguration];
  configuration.URLCache = nil;
  configuration.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;

  // A custom provider replaces the libraries' own defaults wholesale
  // (RCTHTTPRequestHandler.mm and ExpoFetchModule.swift), so restate them here: sign-in depends
  // on the shared cookie store, and ReactNetworkForceWifiOnly must keep working.
  configuration.HTTPShouldSetCookies = YES;
  configuration.HTTPCookieAcceptPolicy = NSHTTPCookieAcceptPolicyAlways;
  configuration.HTTPCookieStorage = [NSHTTPCookieStorage sharedHTTPCookieStorage];
  NSNumber *wifiOnly = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"ReactNetworkForceWifiOnly"];
  if ([wifiOnly isKindOfClass:[NSNumber class]]) {
    configuration.allowsCellularAccess = ![wifiOnly boolValue];
  }
  return configuration;
}

// CFNetwork keeps the default disk cache in Library/Caches/<bundle id>/ as Cache.db (SQLite, with
// its -wal and -shm journals) plus fsCachedData for large bodies. Deleting the files, rather than
// asking NSURLCache to remove its rows, also drops the freed SQLite pages that still hold the text.
static void AGIRemoveLegacyURLCacheFiles(void)
{
  NSString *bundleIdentifier = [[NSBundle mainBundle] bundleIdentifier];
  NSString *caches = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
  if (bundleIdentifier.length == 0 || caches.length == 0) {
    return;
  }
  NSString *directory = [caches stringByAppendingPathComponent:bundleIdentifier];
  NSFileManager *fileManager = [NSFileManager defaultManager];
  for (NSString *name in @[ @"Cache.db", @"Cache.db-wal", @"Cache.db-shm", @"fsCachedData" ]) {
    NSString *path = [directory stringByAppendingPathComponent:name];
    if (![fileManager fileExistsAtPath:path]) {
      continue;
    }
    NSError *error = nil;
    if (![fileManager removeItemAtPath:path error:&error]) {
      os_log_error(OS_LOG_DEFAULT, "AGIURLCachePolicy: could not remove %{public}@: %{public}@", name,
                   error.localizedDescription);
    }
  }
}

@interface AGIURLCachePolicy : NSObject
@end

@implementation AGIURLCachePolicy

// +load runs before main(), so the policy is in place before React Native, Expo or any other
// module creates its URLSession (each creates one lazily on its first request).
+ (void)load
{
  AGIRemoveLegacyURLCacheFiles();
  [NSURLCache setSharedURLCache:[[NSURLCache alloc] initWithMemoryCapacity:0
                                                              diskCapacity:0
                                                              directoryURL:nil]];

  RCTSetCustomNSURLSessionConfigurationProvider(^NSURLSessionConfiguration * {
    return AGINoStoreSessionConfiguration();
  });

  // ExpoFetchCustomExtension (expo/ios/Expo/Fetch) is Swift. It is reached through the Objective-C
  // runtime so this file does not compile against Expo's generated Swift header and the modules it
  // imports. __tests__/ios-url-cache-policy.test.ts fails when the installed expo package renames
  // the class or the selector.
  Class fetchExtension = NSClassFromString(@"EXFetchCustomExtension");
  SEL setProvider = NSSelectorFromString(@"setCustomURLSessionConfigurationProvider:");
  if ([fetchExtension respondsToSelector:setProvider]) {
    NSURLSessionConfiguration * (^provider)(void) = ^NSURLSessionConfiguration * {
      return AGINoStoreSessionConfiguration();
    };
    ((void (*)(id, SEL, id))objc_msgSend)(fetchExtension, setProvider, provider);
  } else {
    os_log_fault(OS_LOG_DEFAULT,
                 "AGIURLCachePolicy: EXFetchCustomExtension is missing; Expo fetch keeps only the "
                 "zero-capacity shared URLCache");
  }
}

@end

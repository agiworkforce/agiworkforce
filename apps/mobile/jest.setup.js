/* eslint-disable */
const RN_PACKAGE_SEGMENT = '/node_modules/react-native/';

const reactNativePackageRoot = (specifier) => {
  const resolved = require.resolve(specifier);
  const end = resolved.lastIndexOf(RN_PACKAGE_SEGMENT);
  return end === -1 ? resolved : resolved.slice(0, end + RN_PACKAGE_SEGMENT.length);
};

// Must stay above the require below. jest-expo resolves the bare specifier and
// `react-native/Libraries/*` separately, so a workspace whose install is stale can
// point them at two pnpm copies; @react-native/jest-preset then mocks NativeModules
// on a package nothing loads and the require dies on an __fbBatchedBridgeConfig
// invariant that names neither the stale install nor react-native.
const bareReactNative = reactNativePackageRoot('react-native');
const nestedReactNative = reactNativePackageRoot(
  'react-native/Libraries/BatchedBridge/NativeModules',
);
if (bareReactNative !== nestedReactNative) {
  throw new Error(
    "react-native resolves to two different pnpm copies, so jest-expo's NativeModules mocks never reach the package under test. Run `pnpm install --frozen-lockfile` from the repo root.\n" +
      `  react-native:      ${bareReactNative}\n` +
      `  Libraries subpath: ${nestedReactNative}`,
  );
}

const { Animated, AppState, NativeModules } = require('react-native');

// A device reports its app state from launch, but the jest preset leaves a mock function there,
// which the app reads as a background app. Every finished chat turn then waits on notification
// preferences that nothing in a unit test hydrates, and that wait outlives the test environment.
if (typeof AppState.currentState !== 'string') {
  Object.defineProperty(AppState, 'currentState', {
    configurable: true,
    writable: true,
    value: 'active',
  });
}

if (!NativeModules.UIManager) {
  NativeModules.UIManager = {};
}
if (!NativeModules.UIManager.getViewManagerConfig) {
  NativeModules.UIManager.getViewManagerConfig = () => ({});
}
NativeModules.SourceCode.getConstants = () => ({
  scriptURL: 'http://localhost:8081/index.bundle',
});

const SUPPRESSED_WARNINGS = [
  'Attempted to import the module',
  'SafeAreaView has been deprecated',
  'expo-notifications:',
  'expo-background-task:',
  '`expo-notifications` functionality',
  '`Background Fetch` functionality',
  '[mmkv] Storage not yet initialized, returning no-op',
  '[OfflineQueue] onSuccess callback error:',
];

const SUPPRESSED_ERRORS = ['An update to Animated(View) inside a test was not wrapped in act(...)'];

const SUPPRESSED_DEBUG = ['[Audit] surface_activity_log insert failed (non-fatal):'];

const originalWarn = console.warn;
console.warn = (...args) => {
  const msg = typeof args[0] === 'string' ? args[0] : '';
  if (SUPPRESSED_WARNINGS.some((warning) => msg.includes(warning))) {
    return;
  }
  originalWarn(...args);
};

const originalError = console.error;
console.error = (...args) => {
  const msg = typeof args[0] === 'string' ? args[0] : '';
  if (SUPPRESSED_ERRORS.some((warning) => msg.includes(warning))) {
    return;
  }
  originalError(...args);
};

const originalDebug = console.debug;
console.debug = (...args) => {
  const msg = typeof args[0] === 'string' ? args[0] : '';
  if (SUPPRESSED_DEBUG.some((warning) => msg.includes(warning))) {
    return;
  }
  originalDebug(...args);
};

const createImmediateAnimation = () => ({
  start: (callback) => callback?.({ finished: true }),
  stop: () => {},
  reset: () => {},
});

Animated.spring = () => createImmediateAnimation();
Animated.timing = () => createImmediateAnimation();

jest.mock('react-native-worklets', () => {
  const createMockProxy = () => {
    const dummy = () => {};
    return new Proxy(dummy, {
      get(target, prop) {
        if (prop === '__esModule') return true;
        return createMockProxy();
      },
      apply() {
        return createMockProxy();
      },
    });
  };
  return createMockProxy();
});

jest.mock('react-native-reanimated', () => {
  const Reanimated = require('react-native-reanimated/mock');
  Reanimated.useReducedMotion = () => false;
  Reanimated.useSharedValue = (initial) => ({ value: initial });
  Reanimated.useAnimatedStyle = (fn) => fn();
  Reanimated.useDerivedValue = (fn) => ({ value: fn() });
  Reanimated.withTiming = (toValue) => toValue;
  Reanimated.withSpring = (toValue) => toValue;
  Reanimated.runOnJS = (fn) => fn;
  Reanimated.runOnUI = (fn) => fn;
  return Reanimated;
});

jest.mock('./components/ui/AgiMark', () => require('./__mocks__/agi-mark.mock').agiMarkMock());

jest.mock('expo-notifications', () =>
  require('./__mocks__/expo-notifications.mock').expoNotificationsMock(),
);

jest.mock('expo-router', () => require('./__mocks__/expo-router.mock').expoRouterMock());

jest.mock('react-native-webview', () => {
  const WebView = require('react-native').View;
  return { __esModule: true, WebView, default: WebView };
});

jest.mock('expo-speech-recognition', () => ({
  __esModule: true,
  ExpoSpeechRecognitionModule: {
    requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
    getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
    getSpeechRecognizerPermissionsAsync: jest.fn().mockResolvedValue({
      status: 'undetermined',
      granted: false,
      canAskAgain: true,
      expires: 'never',
    }),
    requestSpeechRecognizerPermissionsAsync: jest.fn().mockResolvedValue({
      status: 'undetermined',
      granted: false,
      canAskAgain: true,
      expires: 'never',
    }),
    supportsOnDeviceRecognition: jest.fn().mockReturnValue(true),
    start: jest.fn(),
    stop: jest.fn(),
    abort: jest.fn(),
  },
  useSpeechRecognitionEvent: jest.fn(),
  addSpeechRecognitionListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-iap', () => ({
  __esModule: true,
  useIAP: jest.fn(() => ({
    connected: false,
    products: [],
    subscriptions: [],
    availablePurchases: [],
    activeSubscriptions: [],
    fetchProducts: jest.fn().mockResolvedValue(undefined),
    requestPurchase: jest.fn().mockResolvedValue(null),
    finishTransaction: jest.fn().mockResolvedValue(undefined),
    getAvailablePurchases: jest.fn().mockResolvedValue(undefined),
    restorePurchases: jest.fn().mockResolvedValue(undefined),
    getActiveSubscriptions: jest.fn().mockResolvedValue(undefined),
    hasActiveSubscriptions: jest.fn().mockResolvedValue(false),
    reconnect: jest.fn().mockResolvedValue(false),
  })),
}));

import './polyfills';
import 'expo-router/entry';

// The on-device model runtime is optional, and importing it installs native
// bindings. A failure there must not abort the bundle: nothing in React exists
// yet to show the person why the app never opened.
try {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { initExecutorch } = require('react-native-executorch/legacy');
  const { ExpoResourceFetcher } = require('react-native-executorch-expo-resource-fetcher');
  /* eslint-enable @typescript-eslint/no-require-imports */
  initExecutorch({ resourceFetcher: ExpoResourceFetcher });
} catch (error) {
  console.warn('[startup] The on-device model runtime did not start:', error);
}

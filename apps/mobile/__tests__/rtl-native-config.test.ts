/* eslint-disable @typescript-eslint/no-require-imports */

describe('app.config.js, native RTL support', () => {
  it('leaves layout direction to the app language instead of the system locale', () => {
    const { expo } = require('../app.config.js') as {
      expo: {
        plugins: Array<string | [string, { supportsRTL?: boolean; forcesRTL?: boolean }]>;
      };
    };
    const localization = expo.plugins.filter(
      (plugin) =>
        plugin === 'expo-localization' ||
        (Array.isArray(plugin) && plugin[0] === 'expo-localization'),
    );

    // Listed once with no options, so neither ExpoLocalization_supportsRTL nor
    // ExpoLocalization_forcesRTL is written and native code never forces RTL.
    expect(localization).toEqual(['expo-localization']);
  });
});

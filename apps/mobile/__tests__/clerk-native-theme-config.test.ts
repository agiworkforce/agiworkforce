/* eslint-disable @typescript-eslint/no-require-imports */
import { agiEntryRadii, agiMobileEntryColors } from '@agiworkforce/design-tokens';

describe('Clerk native authentication theme', () => {
  it('registers the AGI theme with the Expo plugin for both native platforms', () => {
    const { expo } = require('../app.config.js') as {
      expo: {
        plugins: Array<string | [string, { theme?: string }]>;
      };
    };
    const clerkPlugin = expo.plugins.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === '@clerk/expo',
    );

    expect(clerkPlugin).toEqual(['@clerk/expo', { theme: './clerk-theme.json' }]);

    const theme = require('../clerk-theme.json') as {
      colors?: Record<string, string>;
      darkColors?: Record<string, string>;
      design?: { borderRadius?: number };
    };
    const nativePluginModule = require('@clerk/expo-native-components/app.plugin.js') as {
      _testing: { validateThemeJson: (value: unknown) => void };
    };

    expect(() => nativePluginModule._testing.validateThemeJson(theme)).not.toThrow();
    expect(theme.design?.borderRadius).toBe(agiEntryRadii.control);
    for (const [entry, colors] of [
      [agiMobileEntryColors.light, theme.colors],
      [agiMobileEntryColors.dark, theme.darkColors],
    ] as const) {
      expect(colors).toMatchObject(
        Object.fromEntries(
          Object.entries({
            primary: entry.blue,
            primaryForeground: entry.onBlue,
            background: entry.card,
            input: entry.card,
            foreground: entry.ink,
            inputForeground: entry.ink,
            mutedForeground: entry.text,
            neutral: entry.control,
            // The form thins its border colour itself; a pale one leaves its fields without an edge.
            border: entry.ink,
            ring: entry.blue,
            muted: entry.disabled,
            danger: entry.danger,
          }).map(([key, value]) => [key, value.toUpperCase()]),
        ),
      );
    }
  });
});

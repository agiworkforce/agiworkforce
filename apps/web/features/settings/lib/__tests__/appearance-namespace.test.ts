import { describe, expect, it } from 'vitest';

import {
  acknowledgedAppearance,
  appearanceDelta,
  fromAppearanceNamespace,
  readStoredLocale,
  toAppearanceNamespace,
  type AppearanceSettings,
} from '@/features/settings/lib/appearance-namespace';

const WEB_DEFAULTS: AppearanceSettings = {
  theme: 'system',
  accentColor: 'default',
  chatFont: 'default',
  chatTextSize: 'default',
  motion: 'system',
  highContrast: false,
  codeBlockWrap: false,
  codeTheme: 'github',
  sendWithEnter: true,
  followUpSuggestionsEnabled: true,
  followUpBehavior: 'queue',
  dictationEnabled: true,
  voiceSpeed: 'normal',
  hiddenNavIds: [],
};

describe('the appearance namespace web and mobile share', () => {
  it('writes the three keys mobile already reads, under mobile spellings', () => {
    const projected = toAppearanceNamespace({
      ...WEB_DEFAULTS,
      theme: 'dark',
      accentColor: 'violet',
      chatFont: 'sans',
    });

    expect(projected.theme).toBe('dark');
    expect(projected.accentColor).toBe('violet');
    expect(projected.font).toBe('system');
  });

  it('stores the default blue accent as blue and reads a phone amber back as the default', () => {
    expect(toAppearanceNamespace(WEB_DEFAULTS).accentColor).toBe('blue');
    expect(fromAppearanceNamespace({ accentColor: 'amber' }).accentColor).toBe('default');
  });

  it('leaves the accent alone when the phone holds a value web cannot render', () => {
    expect(fromAppearanceNamespace({ accentColor: 'neutral' }).accentColor).toBeUndefined();
  });

  it('acknowledges the local projection for values web cannot render, so they are not a delta', () => {
    const local = toAppearanceNamespace(WEB_DEFAULTS);
    const acknowledged = acknowledgedAppearance(
      { ...local, accentColor: 'neutral', theme: 'dark', futureKey: 'x' } as never,
      local,
    );

    expect(acknowledged).toMatchObject({ accentColor: 'blue', theme: 'dark', futureKey: 'x' });
    expect(appearanceDelta(acknowledged, local)).toEqual({ theme: 'system' });
  });

  it('passes an unreadable namespace through unchanged', () => {
    expect(acknowledgedAppearance(null, toAppearanceNamespace(WEB_DEFAULTS))).toBeNull();
  });

  it('round-trips every web value through the shared keys', () => {
    const settings: AppearanceSettings = {
      theme: 'light',
      accentColor: 'rose',
      chatFont: 'dyslexic',
      chatTextSize: 'large',
      motion: 'reduced',
      highContrast: true,
      codeBlockWrap: true,
      codeTheme: 'catppuccin',
      sendWithEnter: false,
      followUpSuggestionsEnabled: false,
      followUpBehavior: 'steer',
      dictationEnabled: false,
      voiceSpeed: 'fast',
      hiddenNavIds: ['projects'],
    };

    expect(fromAppearanceNamespace(toAppearanceNamespace(settings))).toEqual(settings);
  });

  it('no longer carries a default chat or Work mode either way', () => {
    expect(toAppearanceNamespace(WEB_DEFAULTS)).not.toHaveProperty('defaultWorkMode');
    expect(fromAppearanceNamespace({ defaultWorkMode: 'agiwork' })).toEqual({});
  });

  it('ignores stored values outside each control’s options', () => {
    expect(
      fromAppearanceNamespace({
        theme: 'sepia',
        textSize: 'enormous',
        motion: 'full',
        voiceSpeed: 9,
        highContrast: 'yes',
        hiddenNavIds: [1, 2],
        font: 'comic',
        codeTheme: 'solarized-light',
      }),
    ).toEqual({});
  });

  it('reads nothing out of a namespace that is missing or malformed', () => {
    expect(fromAppearanceNamespace(undefined)).toEqual({});
    expect(fromAppearanceNamespace([])).toEqual({});
    expect(fromAppearanceNamespace('appearance')).toEqual({});
  });

  it('sends only the keys that changed once the account has been read', () => {
    const acknowledged = toAppearanceNamespace(WEB_DEFAULTS);
    const next = toAppearanceNamespace({ ...WEB_DEFAULTS, chatTextSize: 'large' });

    expect(appearanceDelta(acknowledged, next)).toEqual({ textSize: 'large' });
    expect(appearanceDelta(acknowledged, acknowledged)).toBeNull();
  });

  it('notices a hidden sidebar item changing without a length change', () => {
    const acknowledged = toAppearanceNamespace({ ...WEB_DEFAULTS, hiddenNavIds: ['projects'] });
    const next = toAppearanceNamespace({ ...WEB_DEFAULTS, hiddenNavIds: ['schedules'] });

    expect(appearanceDelta(acknowledged, next)).toEqual({ hiddenNavIds: ['schedules'] });
  });

  it('seeds the whole projection into an account that has none', () => {
    expect(appearanceDelta(null, toAppearanceNamespace(WEB_DEFAULTS))).toEqual(
      toAppearanceNamespace(WEB_DEFAULTS),
    );
  });
});

describe('the language namespace', () => {
  it('accepts only a locale the product actually ships', () => {
    expect(readStoredLocale({ locale: 'fr' }, ['en', 'fr'])).toBe('fr');
    expect(readStoredLocale({ locale: 'xx' }, ['en', 'fr'])).toBeNull();
    expect(readStoredLocale({ locale: 7 }, ['en', 'fr'])).toBeNull();
    expect(readStoredLocale({}, ['en', 'fr'])).toBeNull();
    expect(readStoredLocale(null, ['en', 'fr'])).toBeNull();
  });
});

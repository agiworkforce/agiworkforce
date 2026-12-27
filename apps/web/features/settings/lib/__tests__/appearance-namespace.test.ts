import { describe, expect, it } from 'vitest';

import {
  acknowledgedAppearance,
  appearanceDelta,
  fromAppearanceNamespace,
  readStoredLocale,
  storedEntries,
  toAppearanceNamespace,
  withStoredEntries,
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
  showModelName: false,
  followUpBehavior: 'queue',
  dictationEnabled: true,
  voiceSpeed: 'normal',
  hiddenNavIds: [],
  shortcutBindings: {},
  disabledShortcutIds: [],
};

const RECORDED = { key: 'E', ctrl: true, meta: true, shift: true, alt: false };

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
      showModelName: true,
      followUpBehavior: 'steer',
      dictationEnabled: false,
      voiceSpeed: 'fast',
      hiddenNavIds: ['projects'],
      shortcutBindings: { 'copy-last-message': RECORDED },
      disabledShortcutIds: ['toggle-sidebar'],
    };

    const stored = toAppearanceNamespace(settings);
    expect({
      ...fromAppearanceNamespace(stored),
      ...withStoredEntries(WEB_DEFAULTS, storedEntries(stored)),
    }).toEqual(settings);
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

    expect(appearanceDelta(acknowledged, next)).toEqual({
      'hiddenNav.schedules': true,
      'hiddenNav.projects': null,
    });
  });

  it('sees no change in recorded keys that the database gives back in another order', () => {
    const next = toAppearanceNamespace({
      ...WEB_DEFAULTS,
      shortcutBindings: { 'copy-last-message': RECORDED },
    });
    const { key, ctrl, meta, shift, alt } = RECORDED;

    expect(
      appearanceDelta(
        { ...next, 'shortcutKeys.copy-last-message': { alt, key, ctrl, meta, shift } },
        next,
      ),
    ).toBeNull();
  });

  it('sends one shortcut at a time, and a default only over a choice the account holds', () => {
    const stored = toAppearanceNamespace({
      ...WEB_DEFAULTS,
      shortcutBindings: { 'copy-last-message': RECORDED },
      disabledShortcutIds: ['toggle-sidebar'],
    });

    expect(
      appearanceDelta(
        stored,
        toAppearanceNamespace({
          ...WEB_DEFAULTS,
          shortcutBindings: { 'copy-last-message': RECORDED, 'focus-composer': RECORDED },
        }),
      ),
    ).toEqual({ 'shortcutKeys.focus-composer': RECORDED, 'shortcutOff.toggle-sidebar': null });
    expect(appearanceDelta(toAppearanceNamespace(WEB_DEFAULTS), stored)).toEqual({
      'shortcutKeys.copy-last-message': RECORDED,
      'shortcutOff.toggle-sidebar': true,
    });
  });

  it('puts the account’s shortcuts over those here and leaves the ones it does not name', () => {
    const here = {
      hiddenNavIds: ['projects'],
      shortcutBindings: { 'copy-last-message': RECORDED, 'focus-composer': RECORDED },
      disabledShortcutIds: ['toggle-sidebar', 'toggle-voice'],
    };

    expect(
      withStoredEntries(here, {
        'shortcutKeys.copy-last-message': null,
        'shortcutOff.toggle-sidebar': null,
        'shortcutOff.select-model': true,
      }),
    ).toEqual({
      hiddenNavIds: ['projects'],
      shortcutBindings: { 'focus-composer': RECORDED },
      disabledShortcutIds: ['toggle-voice', 'select-model'],
    });
  });

  it('ignores recorded keys it cannot read, or that would take over plain typing', () => {
    const local = toAppearanceNamespace(WEB_DEFAULTS);
    for (const unreadable of [
      [],
      'E',
      { key: '' },
      { ...RECORDED, shift: 'yes' },
      { key: 'E' },
      { ...RECORDED, alt: true },
    ]) {
      const stored = { ...local, 'shortcutKeys.copy-last-message': unreadable };
      expect(storedEntries(stored)).toEqual({});
      expect(appearanceDelta(acknowledgedAppearance(stored as never, local), local)).toBeNull();
    }
    expect(storedEntries({ 'shortcutOff.toggle-sidebar': 'yes' })).toEqual({});
    expect(storedEntries(undefined)).toEqual({});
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

  it('carries "show model name under responses" as one boolean, hidden unless the account set it', () => {
    expect(toAppearanceNamespace(WEB_DEFAULTS).showModelName).toBe(false);
    expect(toAppearanceNamespace({ ...WEB_DEFAULTS, showModelName: true }).showModelName).toBe(
      true,
    );
    expect(fromAppearanceNamespace({ showModelName: true })).toEqual({ showModelName: true });
    expect(fromAppearanceNamespace({ showModelName: 'yes' })).toEqual({});
    expect(fromAppearanceNamespace({})).toEqual({});
  });

  it('sends only the changed key, so a write never replaces what another surface stored', () => {
    const stored = toAppearanceNamespace(WEB_DEFAULTS);
    const delta = appearanceDelta(
      stored,
      toAppearanceNamespace({ ...WEB_DEFAULTS, showModelName: true }),
    );
    expect(delta).toEqual({ showModelName: true });
  });
});

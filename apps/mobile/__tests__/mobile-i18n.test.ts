const mockStored: { value: string | null; throwOnRead: boolean; throwOnWrite: boolean } = {
  value: null,
  throwOnRead: false,
  throwOnWrite: false,
};
const mockLocaleState = {
  current: [{ languageCode: 'es', languageTag: 'es-US' }] as Array<{
    languageCode: string | null;
    languageTag: string;
  }>,
};

jest.mock('react-native', () => ({
  I18nManager: {
    isRTL: false,
    allowRTL: jest.fn(),
    forceRTL: jest.fn(),
    swapLeftAndRightInRTL: jest.fn(),
  },
}));

jest.mock('../lib/v1FeatureFlags', () => {
  const actual = jest.requireActual('../lib/v1FeatureFlags');
  return { ...actual, FEATURES: { ...actual.FEATURES, appLanguage: true } };
});

jest.mock('expo-localization', () => ({
  getLocales: () => mockLocaleState.current,
}));

const mockRestartMarks = new Map<string, string>();
const RESTART_MARK_KEY = 'agiworkforce-direction-restart';

jest.mock('../lib/mmkv', () => ({
  mmkvStorage: {
    getItem: (key: string) => {
      if (mockStored.throwOnRead) throw new Error('storage unavailable');
      if (key === RESTART_MARK_KEY) return mockRestartMarks.get(key) ?? null;
      return mockStored.value;
    },
    setItem: (key: string, value: string) => {
      if (mockStored.throwOnWrite) throw new Error('storage unavailable');
      if (key === RESTART_MARK_KEY) mockRestartMarks.set(key, value);
      else mockStored.value = value;
    },
    removeItem: (key: string) => {
      mockRestartMarks.delete(key);
    },
  },
}));

const mockI18nManager = jest.requireMock('react-native').I18nManager as {
  isRTL: boolean;
  allowRTL: jest.Mock;
  forceRTL: jest.Mock;
  swapLeftAndRightInRTL: jest.Mock;
};

type I18nModule = typeof import('../src/i18n');
let i18nModule: I18nModule;
const mockFeatures = jest.requireMock('../lib/v1FeatureFlags').FEATURES as {
  appLanguage: boolean;
};

beforeAll(() => {
  i18nModule = jest.requireActual('../src/i18n') as I18nModule;
});

describe('Mobile i18n applies the stored app language within the selectable set', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockFeatures.appLanguage = true;
    mockI18nManager.isRTL = false;
    mockLocaleState.current = [{ languageCode: 'es', languageTag: 'es-US' }];
    mockStored.value = null;
    mockRestartMarks.clear();
    mockStored.throwOnRead = false;
    mockStored.throwOnWrite = false;
    await i18nModule.default.changeLanguage('en');
  });

  it('adopts a selectable device language into the shared translation corpus', async () => {
    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'es',
      directionChanged: false,
    });

    expect(i18nModule.default.language).toBe('es');
    expect(i18nModule.default.t('settings:language')).toBe('Idioma');
  });

  it('falls back to English for a device language the catalogue does not offer yet', async () => {
    mockLocaleState.current = [
      { languageCode: 'ar', languageTag: 'ar-SA' },
      { languageCode: 'fr', languageTag: 'fr-FR' },
    ];

    expect(i18nModule.getDeviceLanguage()).toBe('en');
    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'en',
      directionChanged: false,
    });
    expect(mockI18nManager.forceRTL).not.toHaveBeenCalled();
  });

  it('returns a layout an earlier build forced right-to-left and asks for a reload', async () => {
    mockI18nManager.isRTL = true;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'es',
      directionChanged: true,
    });
    expect(mockI18nManager.forceRTL).toHaveBeenCalledWith(false);
  });

  it('restarts once for a direction the platform keeps refusing, then stops', async () => {
    mockI18nManager.isRTL = true;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toMatchObject({
      directionChanged: true,
    });
    expect(mockRestartMarks.get(RESTART_MARK_KEY)).toBe('ltr');

    // The restarted app reads the same direction back: a second restart would
    // repeat for ever and the app would never leave its loading screen.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(i18nModule.restoreStoredLanguage()).resolves.toMatchObject({
      directionChanged: false,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('still reports the other direction'));
    warn.mockRestore();
  });

  it('forgets the restart once the direction agrees, so a later change restarts again', async () => {
    mockI18nManager.isRTL = true;
    await i18nModule.restoreStoredLanguage();
    expect(mockRestartMarks.size).toBe(1);

    mockI18nManager.isRTL = false;
    await i18nModule.restoreStoredLanguage();
    expect(mockRestartMarks.size).toBe(0);

    mockI18nManager.isRTL = true;
    await expect(i18nModule.restoreStoredLanguage()).resolves.toMatchObject({
      directionChanged: true,
    });
  });

  it('does not let a right-to-left device language mirror a left-to-right app language', async () => {
    mockLocaleState.current = [{ languageCode: 'ar', languageTag: 'ar-EG' }];
    mockI18nManager.isRTL = true;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'en',
      directionChanged: true,
    });
    expect(mockI18nManager.allowRTL).toHaveBeenCalledWith(false);
    expect(mockI18nManager.allowRTL).not.toHaveBeenCalledWith(true);
  });

  it('applies a stored explicit choice over the device language', async () => {
    mockLocaleState.current = [{ languageCode: 'en', languageTag: 'en-US' }];
    mockStored.value = 'es';

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'es',
      directionChanged: false,
    });
    expect(i18nModule.useLanguagePreferenceStore.getState().preference).toBe('es');
  });

  it.each([
    ['a missing value', null],
    ['an unknown value', 'xx'],
    ['a language that is not offered', 'ar'],
  ])('falls back to the device language for %s', async (_label, stored) => {
    mockStored.value = stored;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'es',
      directionChanged: false,
    });
    expect(i18nModule.useLanguagePreferenceStore.getState().preference).toBe('device');
  });

  it('falls back to the device language when the stored value cannot be read', async () => {
    mockStored.throwOnRead = true;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'es',
      directionChanged: false,
    });
  });

  it('changes language at once, stores the choice, and matches the device again on request', async () => {
    mockLocaleState.current = [{ languageCode: 'en', languageTag: 'en-US' }];

    await expect(i18nModule.setLanguage('es')).resolves.toEqual({
      language: 'es',
      directionChanged: false,
    });
    expect(i18nModule.default.language).toBe('es');
    expect(mockStored.value).toBe('es');
    expect(i18nModule.useLanguagePreferenceStore.getState().preference).toBe('es');

    await i18nModule.setLanguage('device');
    expect(i18nModule.default.language).toBe('en');
    expect(mockStored.value).toBe('device');
  });

  it('refuses a language the catalogue does not offer', async () => {
    await expect(i18nModule.setLanguage('ar')).resolves.toBeNull();
    expect(mockStored.value).toBeNull();
  });

  it('keeps the new language for the session when saving it fails', async () => {
    mockStored.throwOnWrite = true;
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(i18nModule.setLanguage('es')).resolves.toEqual({
      language: 'es',
      directionChanged: false,
    });
    expect(i18nModule.default.language).toBe('es');
    warn.mockRestore();
  });

  it('translates the chat time divider day names in every shipped locale', async () => {
    const { readdirSync, readFileSync } = jest.requireActual('fs') as typeof import('fs');
    const { join } = jest.requireActual('path') as typeof import('path');
    const localesDir = join(__dirname, '../../../packages/ui/i18n/locales');
    const read = (locale: string) =>
      JSON.parse(readFileSync(join(localesDir, locale, 'chat.json'), 'utf8')) as {
        timeDivider?: { today?: string };
      };
    const locales = readdirSync(localesDir);
    const english = read('en').timeDivider;

    expect(locales).toHaveLength(12);
    expect(english).toEqual({ today: 'Today' });
    for (const locale of locales.filter((entry) => entry !== 'en')) {
      const divider = read(locale).timeDivider;
      expect(divider?.today).toBeTruthy();
      expect(divider?.today).not.toBe(english?.today);
    }

    await i18nModule.restoreStoredLanguage();
    expect(i18nModule.default.t('chat:timeDivider.today')).toBe('Hoy');
    const { translateDaysAgo, translateDaysAgoLabel } =
      jest.requireActual<typeof import('@/src/i18n/daysAgo')>('@/src/i18n/daysAgo');
    const now = new Date(2026, 11, 24, 12).getTime();
    expect(translateDaysAgo(new Date(2026, 11, 24, 9), now)).toBe('hoy');
    expect(translateDaysAgo(new Date(2026, 11, 23, 9), now)).toBe('hace 1 día');
    expect(translateDaysAgoLabel(new Date(2026, 11, 16, 9), now)).toBe('Hace 8 días');
    expect(translateDaysAgo(new Date(2026, 10, 1, 9), now)).toBe('hace 1 mes');
  });
});

describe('Mobile i18n while version 1 does not offer an app language', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockFeatures.appLanguage = false;
    mockI18nManager.isRTL = false;
    mockLocaleState.current = [{ languageCode: 'es', languageTag: 'es-US' }];
    mockStored.value = null;
    mockRestartMarks.clear();
    mockStored.throwOnRead = false;
    mockStored.throwOnWrite = false;
    await i18nModule.default.changeLanguage('es');
  });

  afterAll(() => {
    mockFeatures.appLanguage = true;
  });

  it('follows English on a device set to a language the catalogue carries', async () => {
    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'en',
      directionChanged: false,
    });
    expect(i18nModule.default.language).toBe('en');
    expect(i18nModule.getDeviceLanguage()).toBe('en');
  });

  it('falls back to English from a language chosen on an earlier build, and keeps that choice stored', async () => {
    mockStored.value = 'es';

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'en',
      directionChanged: false,
    });
    expect(i18nModule.default.language).toBe('en');
    expect(i18nModule.useLanguagePreferenceStore.getState().preference).toBe('device');
    expect(mockStored.value).toBe('es');
  });

  it('returns a layout an earlier build forced right-to-left', async () => {
    mockI18nManager.isRTL = true;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'en',
      directionChanged: true,
    });
    expect(mockI18nManager.forceRTL).toHaveBeenCalledWith(false);
  });

  it('keeps the English layout left-to-right on a device set to a right-to-left language', async () => {
    mockLocaleState.current = [{ languageCode: 'ar', languageTag: 'ar-SA' }];
    mockI18nManager.isRTL = true;

    await expect(i18nModule.restoreStoredLanguage()).resolves.toEqual({
      language: 'en',
      directionChanged: true,
    });
    expect(mockI18nManager.allowRTL).toHaveBeenCalledWith(false);
    expect(mockI18nManager.allowRTL).not.toHaveBeenCalledWith(true);
    expect(mockI18nManager.forceRTL).toHaveBeenCalledWith(false);

    mockI18nManager.isRTL = false;
    await expect(i18nModule.restoreStoredLanguage()).resolves.toMatchObject({
      directionChanged: false,
    });
    expect(mockI18nManager.allowRTL).not.toHaveBeenCalledWith(true);
  });

  it('refuses to change the language or store a choice', async () => {
    await i18nModule.default.changeLanguage('en');

    await expect(i18nModule.setLanguage('es')).resolves.toBeNull();
    expect(i18nModule.default.language).toBe('en');
    expect(mockStored.value).toBeNull();
  });
});

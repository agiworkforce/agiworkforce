type Namespace = 'appearance' | 'language' | 'custom_commands';

export const accountPreferences: { locale: string | null; writes: Array<[string, unknown]> } = {
  locale: null,
  writes: [],
};

export const preferencesClient = {
  fetchStoredPreferenceNamespace: async (namespace: Namespace) =>
    namespace === 'language' && accountPreferences.locale
      ? { locale: accountPreferences.locale }
      : {},
  savePreferenceNamespace: async (namespace: string, patch: unknown) => {
    accountPreferences.writes.push([namespace, patch]);
    return { version: null };
  },
};

export const signedInSession = { isLoaded: true, isSignedIn: true, userId: 'user-1' };

export const appTheme = { theme: 'system', setTheme: () => undefined };

export function languageWrites(): unknown[] {
  return accountPreferences.writes
    .filter(([namespace]) => namespace === 'language')
    .map(([, patch]) => patch);
}

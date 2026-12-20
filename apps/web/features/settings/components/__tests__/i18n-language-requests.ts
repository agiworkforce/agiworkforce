type Listener = (language: string) => void;

/**
 * i18next announces every language request, synchronously and before its bundle loads, as
 * 'languageChanging'. The settings sync attributes a change by that announcement, so a double
 * that changes the language has to make it too.
 */
export function languageRequests() {
  const listeners = new Set<Listener>();
  return {
    on(event: string, listener: Listener): void {
      if (event === 'languageChanging') listeners.add(listener);
    },
    off(_event: string, listener: Listener): void {
      listeners.delete(listener);
    },
    announce(language: string): void {
      for (const listener of listeners) listener(language);
    },
  };
}

export function formatThemeMode(mode: string): string {
  return mode === 'system' ? 'System' : mode === 'light' ? 'Light' : 'Dark';
}

export function formatAccentColor(accent: string): string {
  return accent.charAt(0).toUpperCase() + accent.slice(1);
}

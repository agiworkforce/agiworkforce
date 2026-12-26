const SETTINGS_RETURN_PATH = '/(app)/settings';
const ABOUT_RETURN_PATH = '/(app)/about';
const CHAT_RETURN_PATH = /^\/\(app\)\/chat\/[A-Za-z0-9-]+$/;

export function isChatPath(path: string): boolean {
  return CHAT_RETURN_PATH.test(path);
}

export function resolveReturnTo(value: unknown): string {
  if (value === ABOUT_RETURN_PATH) return ABOUT_RETURN_PATH;
  if (typeof value === 'string' && isChatPath(value)) return value;
  return SETTINGS_RETURN_PATH;
}

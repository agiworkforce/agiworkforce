const STORAGE_KEY = 'agi-artifact-panel-open';
const MAX_REMEMBERED = 50;

function readIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeIds(ids: string[]): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ids.slice(-MAX_REMEMBERED)));
  } catch {
    return;
  }
}

export function wasArtifactPanelOpen(conversationId: string): boolean {
  if (typeof window === 'undefined') return false;
  return readIds().includes(conversationId);
}

export function rememberArtifactPanel(conversationId: string, open: boolean): void {
  if (typeof window === 'undefined') return;
  const others = readIds().filter((id) => id !== conversationId);
  writeIds(open ? [...others, conversationId] : others);
}

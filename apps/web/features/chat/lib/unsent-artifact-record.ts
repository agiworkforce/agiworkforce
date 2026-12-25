/** `agi-` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
export const ARTIFACT_RECORD_KEY = 'agi-artifacts-store';
export const ARTIFACT_RECORD_VERSION = 4;
/**
 * Where this release keeps its record while a newer one, open in another tab, has written the
 * shared key in a form this one cannot read and must not write over.
 */
export const ARTIFACT_RECORD_KEY_BESIDE_NEWER = `${ARTIFACT_RECORD_KEY}.v${ARTIFACT_RECORD_VERSION}`;

type Bag = Record<string, unknown>;

function bag(value: unknown): Bag {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Bag) : {};
}

function bags(value: unknown): Bag[] {
  return Array.isArray(value) ? value.map(bag) : [];
}

function pick(byId: Bag, ids: ReadonlySet<string>): Bag {
  return Object.fromEntries(Object.entries(byId).filter(([id]) => ids.has(id)));
}

/**
 * Only what the account does not have: the edits still on their way and the ones waiting for an
 * answer, with the copies they are about. Null when there is none, or when the record is another
 * account's. Works on the stored text alone, because it runs in the sign-out path of every page.
 */
export function unsentPartOfArtifactRecord(raw: string, accountId: string): string | null {
  let envelope: Bag;
  try {
    envelope = bag(JSON.parse(raw));
  } catch {
    return null;
  }
  const version = envelope['version'];
  // Earlier records do not say whose they are, and later ones say it in a way unknown here.
  if (version !== ARTIFACT_RECORD_VERSION) return null;
  const state = bag(envelope['state']);
  const ownerId = state['ownerId'];
  if (ownerId !== accountId) return null;
  const versionsById = bag(state['versionsById']);
  const artifacts = bags(state['artifacts']);
  const unsent = new Set([
    ...Object.keys(bag(state['pendingById'])),
    ...Object.keys(bag(state['conflictsById'])),
  ]);
  if (unsent.size === 0) return null;
  const isUnsent = (copy: Bag) => unsent.has(String(copy['id']));
  return JSON.stringify({
    version,
    state: {
      ownerId: accountId,
      cursor: '0',
      cloudArtifacts: bags(state['cloudArtifacts']).filter(isUnsent),
      artifacts: artifacts.filter(isUnsent),
      versionsById: pick(versionsById, unsent),
      pendingById: bag(state['pendingById']),
      conflictsById: bag(state['conflictsById']),
      selectedArtifactId: null,
    },
  });
}

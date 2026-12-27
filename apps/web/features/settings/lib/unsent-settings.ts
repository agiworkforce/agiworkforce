const CSRF_REJECTION_CODE = 'CSRF_VALIDATION_FAILED';

export const UNSENT_SETTINGS_STORAGE_KEY = 'agiworkforce-web-settings:unsent';

/** A change the account has not acknowledged: what was chosen here, and what it replaced. */
export interface UnsentMark {
  value: unknown;
  base: unknown;
  at: number;
}

export type UnsentMarks = Record<string, UnsentMark>;

interface StoredUnsent {
  account: string;
  marks: UnsentMarks;
}

// The database gives an object's keys back in its own order.
function inKeyOrder(_key: string, value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}

export function sameSetting(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? null, inKeyOrder) === JSON.stringify(right ?? null, inKeyOrder);
}

// Read and written whole on every call: two tabs share the entry, and a copy
// held in memory would write over the other tab's marks.
export function readUnsent(account: string): UnsentMarks {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(UNSENT_SETTINGS_STORAGE_KEY) ?? 'null',
    ) as StoredUnsent | null;
    return stored?.account === account && stored.marks ? stored.marks : {};
  } catch {
    return {};
  }
}

function writeUnsent(account: string, marks: UnsentMarks): void {
  try {
    if (Object.keys(marks).length === 0) {
      window.localStorage.removeItem(UNSENT_SETTINGS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(UNSENT_SETTINGS_STORAGE_KEY, JSON.stringify({ account, marks }));
    }
  } catch {
    // Storage that refuses the write leaves the change unmarked; it still shows.
  }
}

export function markUnsent(account: string, key: string, value: unknown, base: unknown): void {
  const marks = readUnsent(account);
  const earlier = marks[key];
  marks[key] = { value, base: earlier ? earlier.base : base, at: Date.now() };
  writeUnsent(account, marks);
}

export function forgetUnsent(account: string, key: string): void {
  const marks = readUnsent(account);
  if (!(key in marks)) return;
  delete marks[key];
  writeUnsent(account, marks);
}

/** The account now holds `sent`. A newer choice stays marked, on top of it. */
export function acknowledgeUnsent(account: string, key: string, sent: unknown): void {
  const marks = readUnsent(account);
  const mark = marks[key];
  if (!mark) return;
  if (sameSetting(mark.value, sent)) delete marks[key];
  else marks[key] = { ...mark, base: sent ?? null };
  writeUnsent(account, marks);
}

export type UnsentVerdict = 'send' | 'account' | 'conflict';

/**
 * What a load does with a mark, given the account's value now. The account wins
 * only when it moved away from what the choice here replaced.
 */
export function settleUnsent(
  account: string,
  key: string,
  theirs: unknown,
  markedBeforeRead: UnsentMark | undefined,
): UnsentVerdict {
  const mark = readUnsent(account)[key];
  if (!mark) return 'account';
  if (sameSetting(mark.value, theirs) || sameSetting(mark.value, mark.base)) {
    forgetUnsent(account, key);
    return 'account';
  }
  const chosenDuringRead = !sameSetting(mark, markedBeforeRead);
  if (chosenDuringRead || theirs === undefined || sameSetting(theirs, mark.base)) return 'send';
  forgetUnsent(account, key);
  return 'conflict';
}

/** True when the server looked at the value and would refuse it again. */
export function isRefusedSetting(error: unknown): boolean {
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  if (status === 403) return code !== CSRF_REJECTION_CODE;
  return status === 400 || status === 413 || status === 422;
}

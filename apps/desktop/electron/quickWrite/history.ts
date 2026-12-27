import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  QUICK_WRITE_APP_KINDS,
  type QuickWriteAppKind,
  type QuickWriteRecord,
} from '@agiworkforce/local-runtime-contract';

export const MAX_QUICK_WRITE_RECORDS = 500;
const MAX_FIELD_LENGTH = 20_000;
const UNREADABLE = '.unreadable';

export interface HistoryCipher {
  available(): boolean;
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

function readRecord(raw: unknown): QuickWriteRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const source = raw as Record<string, unknown>;
  const kind = source['kind'];
  const appKind = source['appKind'];
  const strings = (['id', 'at', 'asked', 'source', 'text'] as const).map((key) => source[key]);
  if (!strings.every((value): value is string => typeof value === 'string')) return null;
  if (kind !== 'dictation' && kind !== 'request') return null;
  if (!(QUICK_WRITE_APP_KINDS as readonly unknown[]).includes(appKind)) return null;
  const [id, at, asked, sourceText, text] = strings as [string, string, string, string, string];
  return { id, at, kind, appKind: appKind as QuickWriteAppKind, asked, source: sourceText, text };
}

/**
 * The list of requests and cleaned dictations. It is kept on this computer
 * only, encrypted with a key macOS keeps in the login keychain, and never goes
 * to the server. A computer that cannot encrypt keeps no list.
 */
export function createQuickWriteHistory(file: string, cipher: HistoryCipher) {
  let records: QuickWriteRecord[] | null = null;

  /** Null when the file is there and cannot be read, which a locked keychain also causes. */
  const read = (from: string): QuickWriteRecord[] | null => {
    let data: Buffer;
    try {
      data = readFileSync(from);
    } catch {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(cipher.decrypt(data));
      if (!Array.isArray(parsed)) return [];
      return parsed.map(readRecord).filter((entry): entry is QuickWriteRecord => entry !== null);
    } catch (error) {
      console.warn('[quick-write] the saved list could not be read:', error);
      return null;
    }
  };

  /** Lists that could not be read once, oldest first. */
  const setAside = (): string[] => {
    try {
      const prefix = `${path.basename(file)}${UNREADABLE}`;
      return readdirSync(path.dirname(file))
        .filter((name) => name.startsWith(prefix))
        .sort()
        .map((name) => path.join(path.dirname(file), name));
    } catch {
      return [];
    }
  };

  const load = (): QuickWriteRecord[] => {
    if (records) return records;
    if (!cipher.available()) return [];
    const current = read(file);
    if (current === null) {
      // The next entry would write over it.
      try {
        renameSync(file, `${file}${UNREADABLE}-${Date.now()}`);
      } catch {
        return [];
      }
      records = [];
      return records;
    }
    records = current;
    for (const aside of setAside()) {
      const found = read(aside);
      if (found === null) continue;
      const known = new Set(records.map((entry) => entry.id));
      const missing = found.filter((entry) => !known.has(entry.id));
      save(
        [...records, ...missing]
          .sort((left, right) => right.at.localeCompare(left.at))
          .slice(0, MAX_QUICK_WRITE_RECORDS),
      );
      rmSync(aside, { force: true });
    }
    return records;
  };

  const save = (next: QuickWriteRecord[]): void => {
    if (next.length === 0) rmSync(file, { force: true });
    else {
      mkdirSync(path.dirname(file), { recursive: true });
      const staged = `${file}.new`;
      writeFileSync(staged, cipher.encrypt(JSON.stringify(next)), { mode: 0o600 });
      renameSync(staged, file);
    }
    records = next;
  };

  return {
    list(): QuickWriteRecord[] {
      return [...load()];
    },

    add(entry: Omit<QuickWriteRecord, 'id' | 'at'>, at: Date): void {
      if (!cipher.available()) return;
      const cut = (text: string) => text.slice(0, MAX_FIELD_LENGTH);
      const added: QuickWriteRecord = {
        id: randomUUID(),
        at: at.toISOString(),
        kind: entry.kind,
        appKind: entry.appKind,
        asked: cut(entry.asked),
        source: cut(entry.source),
        text: cut(entry.text),
      };
      save([added, ...load()].slice(0, MAX_QUICK_WRITE_RECORDS));
    },

    remove(id: string): void {
      const kept = load().filter((entry) => entry.id !== id);
      if (kept.length !== load().length) save(kept);
    },

    clear(): void {
      for (const aside of setAside()) rmSync(aside, { force: true });
      save([]);
    },
  };
}

export type QuickWriteHistory = ReturnType<typeof createQuickWriteHistory>;

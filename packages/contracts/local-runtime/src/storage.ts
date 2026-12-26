export const STORAGE_READ_COMMAND = 'desktop_storage_read';
export const STORAGE_CLEAN_COMMAND = 'desktop_storage_clean';

export const STORAGE_COMMANDS = [STORAGE_READ_COMMAND, STORAGE_CLEAN_COMMAND] as const;

export const STORAGE_CATEGORIES = [
  'sessions',
  'worktrees',
  'web-cache',
  'logs',
  'caches',
  'app-data',
] as const;

export type StorageCategory = (typeof STORAGE_CATEGORIES)[number];

export const STORAGE_CLEANUPS = [
  'web-cache',
  'old-logs',
  'shell-scratch',
  'archived-sessions',
] as const;

export type StorageCleanup = (typeof STORAGE_CLEANUPS)[number];

export function isStorageCleanup(value: unknown): value is StorageCleanup {
  return (STORAGE_CLEANUPS as readonly unknown[]).includes(value);
}

export const OLD_LOG_AGE_DAYS = 7;

export const OLD_ARCHIVE_AGE_DAYS = 30;

export interface StorageCategoryUsage {
  category: StorageCategory;
  bytes: number;
  /** The walk stopped at its entry limit, so the real size is at least `bytes`. */
  partial: boolean;
}

export interface StorageUsage {
  categories: StorageCategoryUsage[];
  totalBytes: number;
  /** The folder the CLI keeps sessions, worktrees and caches in. */
  dataPath: string;
  measuredAtMs: number;
}

/** What deleting old archived sessions did, and the folders it could not look in. */
export interface ArchivedSessionCleanup {
  deleted: number;
  failed: number;
  /** Folders where the agent may not run, which is what reads their sessions. */
  withheldFolders: string[];
  /** Folders whose sessions, or whose worktrees' sessions, could not be read. */
  unreadFolders: string[];
}

export interface StorageCleanupResult extends StorageUsage {
  /** Only after deleting archived sessions, and absent from shells that predate it. */
  archivedSessions?: ArchivedSessionCleanup;
}

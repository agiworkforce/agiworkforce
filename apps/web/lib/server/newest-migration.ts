import { readdirSync } from 'node:fs';

/** Set by `next.config.ts` when the app is built, because a deployment carries no migration files. */
export const NEWEST_MIGRATION_ENV_VAR = 'AGI_NEWEST_MIGRATION';

const MIGRATION_FILE = /^(\d{4})_.+\.sql$/;

export function newestMigrationIn(directory: string): string {
  const numbers = readdirSync(directory).flatMap((file) => MIGRATION_FILE.exec(file)?.[1] ?? []);
  return String(Math.max(0, ...numbers.map(Number)));
}

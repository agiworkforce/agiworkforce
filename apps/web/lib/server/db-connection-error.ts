import 'server-only';

import type { DatabaseConnectionErrorEvent } from '@agiworkforce/data-layer';
import { isDbUnavailableError } from '@/lib/db-error';
import { logger } from '@/lib/logger';
import { forgetDatabaseSighting } from '@/lib/server/database-sighting';

export function reportDatabaseConnectionError(event: DatabaseConnectionErrorEvent): void {
  logger.error(
    { scope: event.scope, applicationName: event.applicationName, err: event.error },
    'Neon connection transport error',
  );
}

/**
 * A request could not reach the database, so the notices must look for
 * themselves again. Not for the event above: an idle connection is cut each time
 * the database goes to sleep, which is not an outage.
 */
export function noteDatabaseFailure(error: unknown): void {
  if (isDbUnavailableError(error)) void forgetDatabaseSighting();
}

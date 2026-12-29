import 'server-only';

import { createError } from '@/lib/errors';
import type { AuthResult } from '@/lib/api-auth';

/**
 * A CLI, VS Code, Chrome or device-flow desktop token lives for days and nothing re-checks the
 * person behind it, so whoever holds a stolen one may ask for an export but never receive it.
 * Older apps show this sentence as it is.
 */
export function requireExportDownloadSignIn(surfaceClass: AuthResult['surfaceClass']): void {
  if (surfaceClass !== 'developer') return;
  throw createError
    .forbidden(
      'Your data can only be downloaded in the browser. Open Settings, then Privacy, on the web to request and download it.',
    )
    .asUserSafe();
}

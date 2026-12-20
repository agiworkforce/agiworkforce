import {
  CLIENT_NAME_REQUEST_HEADER,
  VSCODE_CLIENT_NAME,
  clientHandshakeHeaders,
} from '@agiworkforce/cloud-contracts';

import { SOURCE_SURFACE } from './surface';
import { getExtensionUserAgent, getExtensionVersion } from './version';

/**
 * One builder for every call from this extension, so a new client cannot ship
 * knowing only half the handshake.
 */
export function platformRequestHeaders(): Record<string, string> {
  return {
    'User-Agent': getExtensionUserAgent(),
    [CLIENT_NAME_REQUEST_HEADER]: VSCODE_CLIENT_NAME,
    ...clientHandshakeHeaders({ surface: SOURCE_SURFACE, version: getExtensionVersion() }),
  };
}

/**
 * How long a short account request (a list, a submit, a probe) may take. Long
 * chat streams have their own lifetime and never use this.
 */
export const ACCOUNT_REQUEST_TIMEOUT_MS = 20_000;

/** A fresh deadline for one short account request. */
export function accountRequestSignal(): AbortSignal {
  return AbortSignal.timeout(ACCOUNT_REQUEST_TIMEOUT_MS);
}

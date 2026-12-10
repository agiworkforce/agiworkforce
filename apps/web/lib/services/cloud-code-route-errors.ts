import 'server-only';

import { NextResponse } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { usageRefusalForAccount } from './account-usage-refusal';
import {
  createManagedUsageErrorBody,
  type ManagedUsageRequestError,
} from './managed-usage-request-service';

const QUOTA_ERROR_STATUS = 402;

/**
 * A billing refusal is not a malformed request. Answering with the ledger's own
 * status, worded for the account that hit it (`usageRefusalForAccount`), is
 * what lets the Code surface tell the reader what to do, instead of the
 * generic 400 every one of these used to collapse into.
 */
export async function managedUsageErrorResponse(
  error: ManagedUsageRequestError,
  account: { db: DatabaseAdapter; userId: string; surface: string },
): Promise<NextResponse> {
  const refusal = await usageRefusalForAccount(error, account);
  return NextResponse.json(
    createManagedUsageErrorBody(
      refusal.error,
      refusal.error.status === QUOTA_ERROR_STATUS ? 'insufficient_quota' : 'invalid_request_error',
      refusal.recovery,
    ),
    { status: refusal.error.status },
  );
}

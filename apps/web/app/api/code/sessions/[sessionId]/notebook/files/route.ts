import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { formatBytes } from '@agiworkforce/utils/format';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { scanUploadBytes } from '@/lib/security/upload-scan';
import { refuseUnsafeWholeUpload } from '@/lib/security/upload-scan-whole';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import { confineWorkspacePath } from '@/lib/e2b/execution-tools';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  listCloudCodeNotebookFiles,
  writeCloudCodeNotebookFile,
} from '@/lib/services/cloud-code-session-service';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { isManagedComputePrivateBetaEnabled } from '@/lib/managed-compute-gate';
import { MANAGED_COMPUTE_UNAVAILABLE_MESSAGE } from '@/lib/managed-compute-unavailable';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeAccess,
} from '@/lib/services/managed-compute-access';
import { rethrowCloudCodeError } from '@/lib/services/cloud-code-session-errors';

export const runtime = 'nodejs';
export const maxDuration = 600;

type RouteContext = { params: Promise<{ sessionId: string }> };

const MAX_NOTEBOOK_UPLOAD_BYTES = 10 * 1024 * 1024;
const NOTEBOOK_UPLOAD_MIME = 'application/octet-stream';

async function handleList(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const limited = await withRateLimit(request, 'files-serve', `user:${userId}`);
  if (limited) return limited;
  if (!e2bProvisioningReady()) {
    throw createError.capabilityUnavailable('Managed Code is not enabled for this deployment');
  }
  if (!isManagedComputePrivateBetaEnabled()) {
    throw createError.capabilityUnavailable(MANAGED_COMPUTE_UNAVAILABLE_MESSAGE);
  }
  const { sessionId } = await context.params;

  // Listing a session's files claims the session and provisions the sandbox, so
  // it buys managed compute exactly as the upload below does and answers to the
  // same gate.
  const entitlement = await resolveEntitlementBundle(db, userId);
  const accessGateResponse = buildManagedComputeAccessGateResponse(
    await evaluateManagedComputeAccess(
      db,
      userId,
      entitlement.subscription,
      authenticatedRequestSurface(request),
      {
        request,
      },
      'code',
    ),
  );
  if (accessGateResponse) return accessGateResponse;

  const planTier = entitlement.plan;
  try {
    return NextResponse.json(
      await listCloudCodeNotebookFiles(db, { userId, organizationId }, sessionId, planTier),
    );
  } catch (error) {
    rethrowCloudCodeError(error);
  }
}

async function handleUpload(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const limited = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (limited) return limited;
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;
  if (!e2bProvisioningReady()) {
    throw createError.capabilityUnavailable('Managed Code is not enabled for this deployment');
  }
  if (!isManagedComputePrivateBetaEnabled()) {
    throw createError.capabilityUnavailable(MANAGED_COMPUTE_UNAVAILABLE_MESSAGE);
  }

  let formData: FormData;
  try {
    formData = (await request.formData()) as unknown as FormData;
  } catch {
    throw createError.validation('Invalid multipart form data');
  }
  const file = formData.get('file');
  const path = formData.get('path');
  if (!file || typeof file === 'string') {
    throw createError.validation('Missing file');
  }
  if (typeof path !== 'string' || !path.trim()) {
    throw createError.validation('Missing path');
  }
  if (file.size > MAX_NOTEBOOK_UPLOAD_BYTES) {
    throw createError.payloadTooLarge(
      `That file is too large. The limit is ${formatBytes(MAX_NOTEBOOK_UPLOAD_BYTES, 0)}.`,
    );
  }

  const { sessionId } = await context.params;
  const entitlement = await resolveEntitlementBundle(db, userId);
  const accessDecision = await evaluateManagedComputeAccess(
    db,
    userId,
    entitlement.subscription,
    authenticatedRequestSurface(request),
    { request },
    'code',
  );
  const accessGateResponse = buildManagedComputeAccessGateResponse(accessDecision);
  if (accessGateResponse) return accessGateResponse;
  const planTier = entitlement.plan;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileName = 'name' in file && typeof file.name === 'string' ? file.name : path;
  const mimeType = file.type || NOTEBOOK_UPLOAD_MIME;
  // The sandbox keeps the bytes at `path` and code reads them by that name, so
  // the stored name is the one checked, and the file is read as that name says
  // as well as the part's own: a part named `blob` stored at `.env`, `keys.txt`
  // or `nb.ipynb` is a credential file, text or a notebook.
  const storedPath = confineWorkspacePath(path) ?? path;
  const storedName = storedPath.split('/').pop() || storedPath;
  const head = await scanUploadBytes(bytes, mimeType, { leadsObject: true, filename: storedName });
  for (const name of new Set([fileName, storedName])) {
    await refuseUnsafeWholeUpload(head, bytes, { fileName: name, mimeType });
  }
  const base64Content = Buffer.from(bytes).toString('base64');
  try {
    return NextResponse.json(
      await writeCloudCodeNotebookFile(
        db,
        { userId, organizationId },
        sessionId,
        path,
        base64Content,
        planTier,
      ),
    );
  } catch (error) {
    rethrowCloudCodeError(error);
  }
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleUpload);

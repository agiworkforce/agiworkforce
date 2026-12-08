import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { ObjectStorageEnvironmentMismatchError } from '@agiworkforce/object-storage';
import { logger } from '@/lib/logger';
import {
  assertObjectStorageEnvironment,
  getPresignedPrivateUploadUrl,
  getPresignedUploadUrl,
  isObjectStorageConfigured,
  isPrivateObjectStorageConfigured,
} from '@/lib/server/object-storage';
import {
  createLocalProjectKnowledgeUploadUrl,
  createProjectKnowledgeUploadAuthorization,
  deleteProjectKnowledgeObject,
  isProjectKnowledgeObjectStorageConfigured,
  isSealedProjectKnowledgeKey,
} from '@/lib/server/project-knowledge-object-storage';
import {
  IMAGE_ATTACHMENT_MIME_TYPES,
  MAX_AVATAR_BYTES,
  parseMediaType,
  validateAttachmentMeta,
} from '@agiworkforce/types';
import { randomUUID } from 'node:crypto';
import { isSupportedChatAttachment } from '@/lib/chat-attachment-policy';
import { admitAttachmentUpload } from '@/lib/server/attachment-allowance';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { uploadNeedsSameOriginRelay } from '@/lib/server/upload-transport';
import { uploadObjectKey } from '@/lib/server/upload-keys';
import { directUploadHeaders } from '@/lib/server/direct-upload-headers';
import { PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION } from '@agiworkforce/cloud-contracts';
import { createChatAttachmentRelayAuthorization } from '@/lib/server/chat-attachment-completion';
import { admitAvatarUpload } from './avatar-allowance';

const PresignRequestSchema = z.object({
  kind: z.enum(['avatar', 'knowledge-file', 'chat-attachment']),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  byteCount: z.number().int().positive(),
  projectId: z.string().min(1).max(200).optional(),
  uploadProtocolVersion: z.number().int().optional(),
  checksumSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
});
const CleanupRequestSchema = z.object({
  kind: z.literal('knowledge-file'),
  projectId: z.string().min(1).max(200),
  storageKey: z
    .string()
    .min(1)
    .max(1_000)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/),
});

async function handlePresign(request: NextRequest): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'uploads-presign');
  if (rateLimitResponse) return rateLimitResponse;

  const body = await request.json().catch(() => null);
  const parsed = PresignRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.validation(parsed.error.issues[0]?.message ?? 'Invalid request body');
  }
  const { kind, fileName, byteCount, projectId } = parsed.data;
  const checksumSha256 = parsed.data.checksumSha256?.toLowerCase();
  if (kind === 'knowledge-file' && !checksumSha256) {
    return knowledgeUploadProtocolUpgradeRequired();
  }

  // Before the configured check, which reads a refused store as absent: a
  // server holding another environment's keys answers 503, not "not configured".
  refuseStorageOfAnotherEnvironment();
  const storageConfigured =
    kind === 'chat-attachment'
      ? isPrivateObjectStorageConfigured()
      : kind === 'knowledge-file'
        ? isProjectKnowledgeObjectStorageConfigured()
        : isObjectStorageConfigured();
  if (!storageConfigured) {
    throw createError.internal('Object storage is not configured');
  }

  const validation = validateAttachmentMeta(fileName, parsed.data.mimeType, byteCount);
  if (!validation.ok) {
    throw createError.validation(validation.message);
  }
  const declaredType = parseMediaType(parsed.data.mimeType);
  if (!declaredType) {
    throw createError.validation('The file type must be a single media type.');
  }
  // A public-bucket object is served with the type signed here, so an avatar
  // binds only its essence and carries no caller-chosen parameter.
  const mimeType = kind === 'avatar' ? declaredType.essence : declaredType.value;
  if (kind === 'chat-attachment') {
    if (!isSupportedChatAttachment(fileName, mimeType)) {
      throw createError.validation(
        'Chat supports images, PDFs, Word, Excel, PowerPoint, and text or code files.',
      );
    }
  } else if (kind === 'avatar') {
    if (byteCount > MAX_AVATAR_BYTES) {
      throw createError.validation(
        `Avatars are limited to ${MAX_AVATAR_BYTES / (1024 * 1024)} MiB.`,
      );
    }
    if (!IMAGE_ATTACHMENT_MIME_TYPES.includes(mimeType)) {
      throw createError.validation('Avatars must be a PNG, JPEG, GIF, WebP, or HEIC image.');
    }
  }

  if (kind === 'knowledge-file') {
    if (!projectId) {
      throw createError.validation('projectId is required for knowledge-file uploads');
    }
    const [project] = await db.query<{ id: string }>(
      `select id
         from user_projects
        where id = $1
          and user_id = $2
          and organization_id is not distinct from $3::uuid
          and is_archived = false
          and deleted_at is null
        limit 1`,
      [projectId, userId, organizationId],
    );
    if (!project) {
      throw createError.notFound('Project not found');
    }
  }
  if (kind === 'chat-attachment' || kind === 'knowledge-file') {
    await admitAttachmentUpload({ db, userId, organizationId, kind, byteCount, mimeType });
  } else {
    await admitAvatarUpload({ db, userId, organizationId });
  }
  const key = uploadObjectKey(kind, { userId, projectId: projectId ?? null, fileName });

  const localKnowledgeUpload = kind === 'knowledge-file' && !isPrivateObjectStorageConfigured();
  const proxyChatAttachmentUpload =
    kind === 'chat-attachment' && uploadNeedsSameOriginRelay(request);
  // A direct browser PUT to R2's presigned URL needs the bucket's CORS
  // allowlist, which this route cannot configure, to include this origin. An
  // origin that is not on it relays through the same-origin put route instead,
  // as chat attachments do.
  const proxyKnowledgeFileUpload =
    kind === 'knowledge-file' && !localKnowledgeUpload && uploadNeedsSameOriginRelay(request);
  const upload = localKnowledgeUpload
    ? {
        uploadUrl: new URL(
          await createLocalProjectKnowledgeUploadUrl({
            userId,
            key,
            contentType: mimeType,
            byteCount,
            checksumSha256: checksumSha256!,
          }),
          request.nextUrl.origin,
        ).toString(),
      }
    : proxyChatAttachmentUpload
      ? {
          uploadUrl: new URL(
            `/api/uploads/chat-attachment/put?token=${encodeURIComponent(
              await createChatAttachmentRelayAuthorization({
                userId,
                key,
                contentType: mimeType,
                byteCount,
              }),
            )}`,
            request.nextUrl.origin,
          ).toString(),
        }
      : proxyKnowledgeFileUpload
        ? {
            uploadUrl: new URL(
              `/api/uploads/knowledge-file/put?token=${encodeURIComponent(
                await createProjectKnowledgeUploadAuthorization({
                  userId,
                  key,
                  contentType: mimeType,
                  byteCount,
                  checksumSha256: checksumSha256!,
                }),
              )}`,
              request.nextUrl.origin,
            ).toString(),
          }
        : kind === 'chat-attachment' || kind === 'knowledge-file'
          ? await getPresignedPrivateUploadUrl({
              key,
              contentType: mimeType,
              contentLength: byteCount,
              expiresInSeconds: 300,
            })
          : await getPresignedUploadUrl({
              key,
              contentType: mimeType,
              contentLength: byteCount,
              expiresInSeconds: 300,
            });

  return NextResponse.json({
    attachmentId: randomUUID(),
    storageKey: key,
    uploadUrl: upload.uploadUrl,
    uploadMethod: 'PUT' as const,
    uploadHeaders:
      proxyChatAttachmentUpload || proxyKnowledgeFileUpload
        ? { 'Content-Type': mimeType, 'x-csrf-token': request.headers.get('x-csrf-token') ?? '' }
        : directUploadHeaders(
            mimeType,
            'uploadHeaders' in upload ? upload.uploadHeaders : undefined,
          ),
    ...('publicUrl' in upload ? { publicUrl: upload.publicUrl } : {}),
    expiresAt: new Date(Date.now() + 300 * 1000).toISOString(),
  });
}

/**
 * A relayed upload never touches storage here, so without this check a server
 * holding another environment's storage keys would hand out an upload address
 * and fail only at the write.
 */
function refuseStorageOfAnotherEnvironment(): void {
  try {
    assertObjectStorageEnvironment();
  } catch (error) {
    if (!(error instanceof ObjectStorageEnvironmentMismatchError)) throw error;
    logger.error(
      { deployment: error.deployment, storageEnvironment: error.storageEnvironment ?? null },
      error.message,
    );
    throw createError
      .serviceUnavailable('File uploads are not available on this server.')
      .asUserSafe();
  }
}

/**
 * Version 1 authorized a storage key and nothing about its content, so a client
 * that still sends that shape is refused rather than served an unbound upload
 * url. The upgrade is one field the client already computes for registration.
 */
function knowledgeUploadProtocolUpgradeRequired(): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'UPLOAD_PROTOCOL_UPGRADE_REQUIRED',
        message: 'Upgrade this client before uploading a project source.',
      },
      requiredUploadProtocolVersion: PROJECT_KNOWLEDGE_UPLOAD_PROTOCOL_VERSION,
    },
    { status: 409 },
  );
}

async function handleCleanup(request: NextRequest): Promise<NextResponse> {
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'uploads-presign');
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = CleanupRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw createError.validation('Invalid upload cleanup request');
  const { projectId, storageKey } = parsed.data;
  const expectedPrefix = `knowledge-files/projects/${projectId}/`;
  if (
    !storageKey.startsWith(expectedPrefix) ||
    isSealedProjectKnowledgeKey(storageKey) ||
    storageKey.includes('//') ||
    storageKey.split('/').some((segment) => segment === '.' || segment === '..')
  ) {
    throw createError.validation('Invalid project upload key');
  }

  const [project] = await db.query<{ id: string }>(
    `select id
       from user_projects
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3::uuid
        and deleted_at is null
      limit 1`,
    [projectId, userId, organizationId],
  );
  if (!project) throw createError.notFound('Project not found');
  await deleteProjectKnowledgeObject(storageKey);
  return NextResponse.json({ success: true });
}

export const POST = withCorsRoute(withErrorHandler(handlePresign));
export const DELETE = withCorsRoute(withErrorHandler(handleCleanup));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  SURFACE_REQUEST_HEADER,
  type ManagedCloudChatAttachment,
} from '@agiworkforce/cloud-contracts';
import {
  SYNCED_APP_SURFACES,
  type ProductAnalyticsSurface,
  type SyncedAppSurface,
} from '@agiworkforce/types';
import type { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createError, isAppError, type AppError } from '@/lib/errors';
import {
  deletePrivateObject,
  putPrivateObject,
  getBoundedPrivateObject,
  headPrivateObject,
  StoredObjectTooLargeError,
  type BoundedStoredObject,
} from '@/lib/server/object-storage';
import { scanWholeUpload } from '@/lib/security/upload-scan-whole';
import {
  UPLOAD_INSPECTION_BYTES,
  scanUploadBytes,
  uploadFindingRejects,
  uploadRefusalMessage,
} from '@/lib/security/upload-scan';
import {
  inspectOutboundContent,
  type OutboundFinding,
} from '@/lib/security/outbound-content-inspection';
import { resolveSecretHandlingPolicy } from '@/lib/services/organization-policy-gate';
import { matchDenylistedUpload, recordModerationEvent } from '@/lib/moderation';
import { logger } from '@/lib/logger';
import {
  getMediaAssetByContentHash,
  getMediaAssetByStoragePathname,
  insertMediaAsset,
  type MediaAssetForServing,
} from '@/lib/server/media-assets';
import { sealedChatAttachmentPathname } from '@/lib/server/media-storage';
import {
  STAGED_COPY_METADATA_KEY,
  findLibraryChatFile,
  holdStoredChatFile,
} from '@/lib/server/staged-chat-copies';
import {
  admitUnderFileStorageLock,
  assertFileStorageAvailable,
  resolveFileStorageAllowance,
} from '@/lib/server/file-storage';
import {
  chatAttachmentSizeRefusal,
  isChatImageMimeType,
  isSupportedChatAttachment,
} from '@/lib/chat-attachment-policy';
import { trackProductAnalyticsEvent } from '@/lib/server/product-analytics';
import {
  ModelImageUnreadableError,
  checkModelImageDecode,
} from '@/app/api/llm/v1/chat/completions/lib/model-image';
import { readSignedUploadClaims, signUploadClaims } from '@/lib/server/upload-signing';

const SEALED_CHAT_ATTACHMENT_SUFFIX = sealedChatAttachmentPathname('');
const RELAY_AUTHORIZATION_VERSION = 1;
const RELAY_AUTHORIZATION_PURPOSE = `agi-chat-attachment-relay-authorization-v${RELAY_AUTHORIZATION_VERSION}`;
const RELAY_AUTHORIZATION_TTL_MS = 5 * 60 * 1000;

const UNSUPPORTED_CHAT_ATTACHMENT_MESSAGE =
  'Chat supports images, PDFs, Word, Excel, PowerPoint, and text or code files.';
const SAFETY_CHECK_REFUSAL_MESSAGE =
  'This file could not be attached because its contents failed a safety check.';

export interface ChatAttachmentCompletionInput {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  sourceSurface: SyncedAppSurface;
  analyticsSurface: ProductAnalyticsSurface;
  storageKey: string;
  fileName: string;
  mimeType: string;
  byteCount: number;
  conversationId?: string | undefined;
  temporary?: boolean | undefined;
  checksumSha256?: string | undefined;
  draftId?: string | undefined;
}

export function resolveUploadSourceSurface(request: NextRequest): SyncedAppSurface {
  const declared = request.headers.get(SURFACE_REQUEST_HEADER)?.trim().toLowerCase() ?? '';
  return (SYNCED_APP_SURFACES as readonly string[]).includes(declared)
    ? (declared as SyncedAppSurface)
    : 'web';
}

type LockedAdmission =
  | { outcome: 'stored'; id: string | null }
  | { outcome: 'held'; asset: MediaAssetForServing }
  | { outcome: 'refused'; refusal: AppError };

export interface UploadConversation {
  temporary: boolean;
  conversationId: string | null;
}

async function resolveUploadConversation(
  db: Pick<DatabaseAdapter, 'query'>,
  scope: { userId: string; organizationId: string | null },
  input: { conversationId?: string | undefined; temporary?: boolean | undefined },
): Promise<UploadConversation> {
  const { userId, organizationId } = scope;
  const declaredTemporary = input.temporary === true;
  if (!input.conversationId) return { temporary: declaredTemporary, conversationId: null };
  let row: { id: string; is_temporary: boolean } | undefined;
  try {
    [row] = await db.query<{ id: string; is_temporary: boolean }>(
      `select id, is_temporary
         from web_conversations
        where id = $1
          and user_id = $2
          and organization_id is not distinct from $3
          and deleted_at is null
        limit 1`,
      [input.conversationId, userId, organizationId],
    );
  } catch (error) {
    logger.warn(
      { err: error, userId, conversationId: input.conversationId },
      '[uploads] temporary-chat lookup failed; refusing the upload instead of guessing its retention',
    );
    throw createError.serviceUnavailable(
      'This file could not be attached because the chat could not be checked. Try again.',
    );
  }
  if (!row) return { temporary: declaredTemporary, conversationId: null };
  return { temporary: row.is_temporary === true, conversationId: row.id };
}

function reportedUploadFindings(
  findings: Awaited<ReturnType<typeof scanUploadBytes>>['findings'],
): OutboundFinding[] {
  const counts = new Map<string, OutboundFinding>();
  for (const finding of findings) {
    if (uploadFindingRejects(finding)) continue;
    const existing = counts.get(finding.code);
    if (existing) existing.count += 1;
    else
      counts.set(finding.code, {
        scanner: 'upload_scan',
        name: finding.code,
        severity: 'medium',
        count: 1,
      });
  }
  return [...counts.values()];
}

export async function purgeChatAttachmentUpload(userId: string, storageKey: string): Promise<void> {
  try {
    await deletePrivateObject(storageKey);
  } catch (deleteError) {
    logger.error(
      { err: deleteError, userId, storageKey },
      '[uploads] CRITICAL: could not delete a rejected upload from private storage',
    );
  }
}

export function isOwnedChatAttachmentUploadKey(storageKey: string, userId: string): boolean {
  const expectedPrefix = `chat-attachments/${userId}/`;
  return (
    storageKey.startsWith(expectedPrefix) &&
    storageKey.length > expectedPrefix.length &&
    /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(storageKey) &&
    !storageKey.endsWith(SEALED_CHAT_ATTACHMENT_SUFFIX) &&
    !storageKey.includes('//') &&
    !storageKey.split('/').some((segment) => segment === '.' || segment === '..')
  );
}

export interface ChatAttachmentRelayClaims {
  v: number;
  userId: string;
  key: string;
  contentType: string;
  byteCount: number;
  expiresAt: number;
  nonce: string;
}

function baseContentType(contentType: string): string {
  return contentType.split(';', 1)[0]!.trim().toLowerCase();
}

/**
 * The same-origin relay writes only the key, type and size an admitted presign
 * issued. A caller-chosen key would let the sealed copy of an inspected
 * attachment be overwritten, and would skip the plan's upload admission.
 */
export async function createChatAttachmentRelayAuthorization(input: {
  userId: string;
  key: string;
  contentType: string;
  byteCount: number;
}): Promise<string> {
  if (!isOwnedChatAttachmentUploadKey(input.key, input.userId)) {
    throw new Error('The chat attachment upload destination is invalid.');
  }
  const claims: ChatAttachmentRelayClaims = {
    v: RELAY_AUTHORIZATION_VERSION,
    userId: input.userId,
    key: input.key,
    contentType: baseContentType(input.contentType),
    byteCount: input.byteCount,
    expiresAt: Date.now() + RELAY_AUTHORIZATION_TTL_MS,
    nonce: randomUUID(),
  };
  return signUploadClaims(RELAY_AUTHORIZATION_PURPOSE, claims);
}

function parseRelayClaims(value: unknown, userId: string): ChatAttachmentRelayClaims | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const claims = value as Record<string, unknown>;
  if (
    claims['v'] !== RELAY_AUTHORIZATION_VERSION ||
    claims['userId'] !== userId ||
    typeof claims['key'] !== 'string' ||
    !isOwnedChatAttachmentUploadKey(claims['key'], userId) ||
    typeof claims['contentType'] !== 'string' ||
    !claims['contentType'] ||
    typeof claims['byteCount'] !== 'number' ||
    !Number.isSafeInteger(claims['byteCount']) ||
    claims['byteCount'] <= 0 ||
    typeof claims['expiresAt'] !== 'number' ||
    !Number.isSafeInteger(claims['expiresAt']) ||
    typeof claims['nonce'] !== 'string'
  ) {
    return null;
  }
  return claims as unknown as ChatAttachmentRelayClaims;
}

export async function verifyChatAttachmentRelayUpload(
  token: string,
  userId: string,
  body: { contentType: string; byteLength: number },
): Promise<ChatAttachmentRelayClaims> {
  const claims = parseRelayClaims(
    await readSignedUploadClaims(RELAY_AUTHORIZATION_PURPOSE, token),
    userId,
  );
  if (!claims || claims.expiresAt < Date.now()) {
    throw new Error('This upload authorization is invalid or expired.');
  }
  if (baseContentType(body.contentType) !== claims.contentType) {
    throw new Error('The uploaded content type does not match its authorization.');
  }
  if (body.byteLength !== claims.byteCount) {
    throw new Error('The uploaded byte count does not match its authorization.');
  }
  return claims;
}

function attachmentFrom(
  asset: Pick<MediaAssetForServing, 'id' | 'mimeType' | 'byteSize' | 'metadata'>,
  fallbackName: string,
  fallbackBytes: number,
): ManagedCloudChatAttachment {
  return {
    id: asset.id,
    name: String(asset.metadata['filename'] ?? fallbackName),
    mimeType: asset.mimeType,
    byteCount: asset.byteSize ?? fallbackBytes,
    type: isChatImageMimeType(asset.mimeType) ? 'image' : 'file',
    url: `/api/files/${asset.id}`,
  };
}

export async function findCompletedChatAttachment(
  input: Pick<
    ChatAttachmentCompletionInput,
    'db' | 'userId' | 'organizationId' | 'storageKey' | 'fileName' | 'byteCount'
  > & { temporaryChat: boolean },
): Promise<ManagedCloudChatAttachment | null> {
  const { db, userId, organizationId, storageKey, temporaryChat } = input;
  const sealed = await getMediaAssetByStoragePathname(
    userId,
    sealedChatAttachmentPathname(storageKey),
    organizationId,
    db,
    temporaryChat,
  );
  if (sealed) {
    await purgeChatAttachmentUpload(userId, storageKey);
    return attachmentFrom(sealed, input.fileName, input.byteCount);
  }
  const legacy = await getMediaAssetByStoragePathname(
    userId,
    storageKey,
    organizationId,
    db,
    temporaryChat,
  );
  return legacy ? attachmentFrom(legacy, input.fileName, input.byteCount) : null;
}

/**
 * Attaches a file the person picked from their Library without storing it again. Null when the
 * file cannot be taken as it is, and the client then uploads its bytes through every check.
 */
export async function attachLibraryChatFile(
  input: Pick<ChatAttachmentCompletionInput, 'db' | 'userId' | 'organizationId'> & {
    assetId: string;
  },
): Promise<ManagedCloudChatAttachment | null> {
  const file = await findLibraryChatFile(input.db, input, input.assetId);
  if (!file) return null;
  const attachment = attachmentFrom(file, `attachment-${file.id}`, file.byteSize);
  if (!isSupportedChatAttachment(attachment.name, attachment.mimeType)) return null;
  if (!(await headPrivateObject(file.storagePathname))) return null;
  return (await holdStoredChatFile(input.db, input, file.id)) ? attachment : null;
}

export async function resolveTemporaryChatUpload(
  input: Pick<
    ChatAttachmentCompletionInput,
    'db' | 'userId' | 'organizationId' | 'conversationId' | 'temporary'
  >,
): Promise<UploadConversation> {
  return resolveUploadConversation(input.db, input, {
    conversationId: input.conversationId,
    temporary: input.temporary,
  });
}

export async function completeChatAttachmentUpload(
  input: ChatAttachmentCompletionInput,
): Promise<ManagedCloudChatAttachment> {
  const { db, userId, organizationId, storageKey, fileName, mimeType, byteCount } = input;
  const conversation = await resolveUploadConversation(db, input, {
    conversationId: input.conversationId,
    temporary: input.temporary,
  });
  const temporaryChat = conversation.temporary;
  if (!isOwnedChatAttachmentUploadKey(storageKey, userId)) {
    throw createError.forbidden('Invalid upload destination');
  }
  if (!isSupportedChatAttachment(fileName, mimeType)) {
    throw createError.validation(UNSUPPORTED_CHAT_ATTACHMENT_MESSAGE);
  }
  const sizeRefusal = chatAttachmentSizeRefusal(fileName, mimeType, byteCount);
  if (sizeRefusal) {
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation(sizeRefusal);
  }

  const completed = await findCompletedChatAttachment({ ...input, temporaryChat });
  if (completed) return completed;

  const scannedKey = sealedChatAttachmentPathname(storageKey);
  let object: BoundedStoredObject | null;
  try {
    object = await getBoundedPrivateObject(storageKey, byteCount);
  } catch (error) {
    if (!(error instanceof StoredObjectTooLargeError)) throw error;
    logger.warn(
      { userId, storageKey, byteCount, storedBytes: error.contentLength },
      '[uploads] rejected an upload whose stored object exceeded its declared size',
    );
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation('Uploaded file size does not match the selected file.');
  }
  if (!object) throw createError.notFound('Uploaded file bytes were not found');
  if (object.data.byteLength !== byteCount) {
    throw createError.validation('Uploaded file size does not match the selected file.');
  }
  const storedContentType = object.contentType?.split(';', 1)[0]?.trim().toLowerCase();
  if (storedContentType && storedContentType !== mimeType.trim().toLowerCase()) {
    throw createError.validation('Uploaded file type does not match the selected file.');
  }

  const hashMatch = matchDenylistedUpload(object.data);
  if (hashMatch.matched) {
    await purgeChatAttachmentUpload(userId, storageKey);
    recordModerationEvent({
      surface: 'upload',
      action: 'block',
      categories: ['known_illegal_media'],
      ruleIds: ['upload.hash-denylist'],
      userId,
      contentSha256: hashMatch.sha256,
      ...(hashMatch.listLabel ? { listLabel: hashMatch.listLabel } : {}),
      storageKey,
    });
    throw createError.validation(SAFETY_CHECK_REFUSAL_MESSAGE);
  }
  if (input.checksumSha256 && hashMatch.sha256 !== input.checksumSha256.toLowerCase()) {
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation(
      'The uploaded bytes do not match the file you selected. Upload it again.',
    );
  }

  const duplicate = await getMediaAssetByContentHash(
    userId,
    hashMatch.sha256,
    organizationId,
    db,
    temporaryChat,
  );
  // A row for these bytes is reused only while its stored object still exists. An object lost to
  // a store reset or removed out of band left the row pointing at nothing, and reusing it would
  // hand the model an attachment it cannot read. The lookup is the uploader's own (user,
  // organization and temporary-chat scope, live rows only), so a deleted row never comes back.
  // A live row that is this user's own sealed chat attachment is repaired in place: these bytes go
  // through the same checks below and are written to the row's key the way a fresh copy is, so
  // every earlier message that points at it is readable again and the hash keeps one row. Any
  // other row is left alone and the upload becomes a new asset. Either way the row is held first:
  // it now serves a second holder, unless this is the draft that stored it uploading it again.
  let repairTarget: { asset: NonNullable<typeof duplicate>; pathname: string } | null = null;
  if (duplicate) {
    const pathname = duplicate.storagePathname;
    const stored = Boolean(pathname && (await headPrivateObject(pathname)));
    if (stored && (await holdStoredChatFile(db, input, duplicate.id, input.draftId))) {
      await purgeChatAttachmentUpload(userId, storageKey);
      logger.info(
        { userId, byteCount: object.data.byteLength },
        '[uploads] reused an attachment already held for these bytes; the copy was not stored',
      );
      return attachmentFrom(duplicate, fileName, object.data.byteLength);
    }
    if (
      !stored &&
      pathname &&
      pathname.endsWith(SEALED_CHAT_ATTACHMENT_SUFFIX) &&
      isOwnedChatAttachmentUploadKey(
        pathname.slice(0, -SEALED_CHAT_ATTACHMENT_SUFFIX.length),
        userId,
      ) &&
      (await holdStoredChatFile(db, input, duplicate.id, input.draftId))
    )
      repairTarget = { asset: duplicate, pathname };
  }

  // A file in a temporary chat is not counted toward storage, and a repair adds no row, so
  // neither takes an allowance or the storage lock.
  const storageAllowance =
    temporaryChat || repairTarget
      ? null
      : await resolveFileStorageAllowance({ db, userId, organizationId });
  if (storageAllowance) {
    try {
      await assertFileStorageAvailable(
        { db, userId, organizationId },
        object.data.byteLength,
        storageAllowance,
      );
    } catch (error) {
      if (isAppError(error) && error.statusCode < 500) {
        await purgeChatAttachmentUpload(userId, storageKey);
      }
      throw error;
    }
  }

  const scan = await scanWholeUpload(
    await scanUploadBytes(object.data, mimeType, {
      leadsObject: true,
      filename: fileName,
    }),
    object.data,
    { fileName, mimeType },
  );
  if (!scan.ok) {
    trackProductAnalyticsEvent(
      { userId, organizationId },
      {
        name: 'file_processed',
        surface: input.analyticsSurface,
        outcome: 'failed',
        properties: { errorCode: 'content_inspection' },
      },
    );
    logger.warn(
      { userId, storageKey, fileName, findings: scan.findings },
      '[uploads] rejected an attachment that failed content inspection',
    );
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation(uploadRefusalMessage(scan.findings, SAFETY_CHECK_REFUSAL_MESSAGE));
  }

  // A picture a browser draws can still hold pixel data no strict decoder
  // reads, and a provider refuses every request that carries it. Refused here,
  // by name, it never enters a conversation; a merely damaged checksum is kept
  // and repaired when it is sent. The same check runs at first send for files
  // stored before this one existed.
  if (
    isChatImageMimeType(mimeType) &&
    (await checkModelImageDecode(object.data)) === 'unreadable'
  ) {
    logger.warn(
      { userId, storageKey, byteCount: object.data.byteLength },
      '[uploads] rejected an image whose pixel data does not decode',
    );
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation(new ModelImageUnreadableError(fileName).message);
  }

  const dlp = await inspectOutboundContent({
    channel: 'upload',
    value: {
      fileName,
      mimeType,
      content: object.data.subarray(0, UPLOAD_INSPECTION_BYTES),
    },
    userId,
    organizationId,
    resourceId: scannedKey,
    priorFindings: reportedUploadFindings(scan.findings),
    resolveMode: async () => {
      const policy = await resolveSecretHandlingPolicy(db, userId);
      return policy.mode === 'redact' ? { ...policy, mode: 'block' } : policy;
    },
  });
  if (dlp.action === 'blocked') {
    logger.warn(
      { userId, storageKey, fileName },
      '[uploads] rejected an attachment that the workspace data policy blocks',
    );
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation(dlp.message);
  }

  if (object.etag) {
    // A repair is written exactly as a fresh copy is (same store, same call), under the row's own
    // key and with the row's own type, so the row describes what it serves.
    await putPrivateObject({
      key: repairTarget?.pathname ?? scannedKey,
      data: object.data,
      contentType: repairTarget?.asset.mimeType ?? mimeType,
      contentLength: object.data.byteLength,
    });
  } else {
    logger.warn(
      { userId, storageKey },
      '[uploads] rejected an attachment that had no entity tag after inspection',
    );
    await purgeChatAttachmentUpload(userId, storageKey);
    throw createError.validation(
      'The uploaded file changed during its safety check. Upload it again.',
    );
  }
  if (repairTarget) {
    await purgeChatAttachmentUpload(userId, storageKey);
    logger.warn(
      { userId, assetId: repairTarget.asset.id, byteCount: object.data.byteLength },
      '[uploads] repaired an attachment whose stored object was missing',
    );
    return attachmentFrom(repairTarget.asset, fileName, object.data.byteLength);
  }
  const mediaAsset: Parameters<typeof insertMediaAsset>[0] = {
    userId,
    organizationId,
    kind: isChatImageMimeType(mimeType) ? 'image' : 'file',
    mimeType,
    byteSize: object.data.byteLength,
    storageUrl: scannedKey,
    storagePathname: scannedKey,
    contentSha256: hashMatch.sha256,
    sourceSurface: input.sourceSurface,
    temporaryChat,
    ...(conversation.conversationId ? { conversationId: conversation.conversationId } : {}),
    metadata: {
      filename: fileName,
      origin: 'upload',
      surface: 'file',
      source: 'chat-attachment',
      previewable: isChatImageMimeType(mimeType) || mimeType === 'application/pdf',
      [STAGED_COPY_METADATA_KEY]: input.draftId ?? true,
    },
  };
  const storedBytes = object.data.byteLength;
  const admitted: LockedAdmission = storageAllowance
    ? await db.transaction(async (tx): Promise<LockedAdmission> => {
        let held: MediaAssetForServing | null;
        try {
          held = await admitUnderFileStorageLock(
            tx,
            { userId, organizationId },
            storedBytes,
            storageAllowance,
            () =>
              getMediaAssetByStoragePathname(userId, scannedKey, organizationId, tx, temporaryChat),
          );
        } catch (refusal) {
          if (!isAppError(refusal) || refusal.statusCode >= 500) throw refusal;
          return { outcome: 'refused', refusal };
        }
        if (held) return { outcome: 'held', asset: held };
        return { outcome: 'stored', id: await insertMediaAsset(mediaAsset, tx) };
      })
    : { outcome: 'stored', id: await insertMediaAsset(mediaAsset, db) };
  if (admitted.outcome === 'held') {
    await purgeChatAttachmentUpload(userId, storageKey);
    return attachmentFrom(admitted.asset, fileName, storedBytes);
  }
  if (admitted.outcome === 'refused') {
    // The sealed key is derived from the upload key, so a row the lookup above
    // cannot see (a temporary chat, the trash, another workspace) may point at
    // it: a refusal removes only the staging upload, never the sealed copy.
    await purgeChatAttachmentUpload(userId, storageKey);
    throw admitted.refusal;
  }
  const { id } = admitted;
  if (!id) {
    throw createError.internal('Chat attachment storage is not provisioned');
  }
  await purgeChatAttachmentUpload(userId, storageKey);

  trackProductAnalyticsEvent(
    { userId, organizationId },
    { name: 'file_uploaded', surface: input.analyticsSurface },
  );
  trackProductAnalyticsEvent(
    { userId, organizationId },
    { name: 'file_processed', surface: input.analyticsSurface, outcome: 'succeeded' },
  );

  return {
    id,
    name: fileName,
    mimeType,
    byteCount: object.data.byteLength,
    type: isChatImageMimeType(mimeType) ? 'image' : 'file',
    url: `/api/files/${id}`,
  };
}

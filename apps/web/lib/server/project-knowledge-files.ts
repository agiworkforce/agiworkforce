import 'server-only';

import { createError, ErrorCode, isAppError } from '@/lib/errors';
import {
  admitUnderFileStorageLock,
  assertFileStorageAvailable,
  resolveFileStorageAllowance,
  type FileStorageAllowance,
} from '@/lib/server/file-storage';
import { logger } from '@/lib/logger';
import { mapKnowledgeFileRow, projectKnowledgeFilePath } from '@/lib/projects';
import type { getUserScopedDb } from '@/lib/server/rls-db';
import { READABLE_PROJECT_SCOPE_SQL } from '@/lib/server/project-read-access';
import {
  ARCHIVED_PROJECT_SOURCES_MESSAGE,
  selectWritableProject,
} from '@/lib/server/project-write-access';
import {
  extractProjectKnowledgeFile,
  ProjectKnowledgeExtractionError,
} from '@/lib/server/project-knowledge-extraction';
import { objectKeyFromStorageUri } from '@/lib/server/object-storage';
import { fileTextPreviewKind } from '@/lib/server/file-text-preview';
import { enqueueJob } from '@/lib/jobs/job-service';
import {
  deleteProjectKnowledgeObject,
  isProjectKnowledgeUploadKey,
  sealProjectKnowledgeObject,
  sealedProjectKnowledgeKey,
} from '@/lib/server/project-knowledge-object-storage';
import { recordModerationEvent } from '@/lib/moderation';
import { inspectUploadDataPolicy } from '@/lib/security/upload-data-policy';
import { MAX_PROJECT_KNOWLEDGE_FILES, validateAttachmentMeta } from '@agiworkforce/types';
import { attachmentSizeRefusal } from '@/lib/server/attachment-allowance';
import type { ManagedCloudProjectKnowledgeRegisterRequest } from '@agiworkforce/cloud-contracts';
import type { ExternalResourceReferenceInput } from '@agiworkforce/types';
import { recordExternalResourceReferences } from '@/lib/server/external-resource-references';
import {
  SCAN_WITHHELD_TRAINING_OPT_OUT_MESSAGE,
  type ScanWithheldReason,
} from '@/lib/server/scanned-document-text';
import {
  externalOriginHoldsGoogleUserData,
  GOOGLE_USER_DATA_SCAN_WITHHELD_MESSAGE,
} from '@/lib/connectors/google-user-data-runs';
import type { BillingPlanTier, ProjectKnowledgeIndexState } from '@agiworkforce/types';
import {
  findProjectKnowledgeDocument,
  readProjectKnowledgeIndexStates,
} from '@/lib/services/retrieval-index-service';
import { dispatchRetrievalIndexWorkflows } from '@/lib/workflows/start-retrieval-index-workflow';

export interface ReadableProjectKnowledgeFile {
  mimeType: string;
  fileName: string;
  storageUri: string;
  byteCount: number;
}

export async function findReadableProjectKnowledgeFile(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  scope: { userId: string; organizationId: string | null },
  projectId: string,
  fileId: string,
): Promise<ReadableProjectKnowledgeFile | null> {
  const [file] = await db.query<{
    mime_type: string | null;
    file_name: string;
    storage_uri: string | null;
    byte_count: number | null;
  }>(
    `select f.mime_type, f.file_name, f.storage_uri, f.byte_count
       from project_knowledge_files f
       join user_projects p on p.id = f.project_id
      where ${READABLE_PROJECT_SCOPE_SQL}
        and f.id = $4
        and f.deleted_at is null
      limit 1`,
    [projectId, scope.userId, scope.organizationId, fileId],
  );
  if (!file?.storage_uri) return null;
  return {
    mimeType: file.mime_type || 'application/octet-stream',
    fileName: file.file_name,
    storageUri: file.storage_uri,
    byteCount: file.byte_count ?? 0,
  };
}

export function projectKnowledgeResponse(
  row: Record<string, unknown>,
  projectId: string,
  indexing: ProjectKnowledgeIndexState | null = null,
) {
  const file = mapKnowledgeFileRow(row);
  const previewKind = fileTextPreviewKind(file.fileName, file.mimeType);
  return {
    ...file,
    storageUri: projectKnowledgeFilePath(projectId, file.id),
    textPreview: previewKind === 'table' || previewKind === 'office',
    textPreviewKind: previewKind,
    indexing,
  };
}

export async function readIndexStates(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  projectId: string,
  fileIds: string[],
): Promise<Map<string, ProjectKnowledgeIndexState>> {
  try {
    return await readProjectKnowledgeIndexStates(db, projectId, fileIds);
  } catch (error) {
    logger.warn({ error }, '[knowledge-files] index state read failed');
    return new Map();
  }
}

async function dispatchKnowledgeIndexing(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  fileId: string,
  ownerUserId: string,
): Promise<void> {
  try {
    const document = await findProjectKnowledgeDocument(db, { fileId, ownerUserId });
    if (!document) return;
    await dispatchRetrievalIndexWorkflows([
      {
        documentId: document.id,
        userId: document.user_id,
        organizationId: document.organization_id,
      },
    ]);
  } catch (error) {
    logger.warn({ error, fileId }, '[knowledge-files] indexing was not dispatched');
  }
}

async function purgeUploadedKnowledgeObject(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  userId: string,
  projectId: string,
  storageUri: string,
): Promise<void> {
  const objectKey = objectKeyFromStorageUri(storageUri);
  if (!objectKey) return;
  // Only the caller's own upload is disposable here; a sealed key holds bytes
  // that stored rows reference, which only the reference-counted cleanup removes.
  if (
    !objectKey.startsWith(`knowledge-files/projects/${projectId}/`) ||
    !isProjectKnowledgeUploadKey(objectKey)
  ) {
    logger.warn(
      { userId, projectId, objectKey },
      '[knowledge-files] refused to purge an object that is not this project upload',
    );
    return;
  }
  try {
    await deleteProjectKnowledgeObject(objectKey);
  } catch (deleteError) {
    logger.error(
      { err: deleteError, userId, projectId, objectKey },
      '[knowledge-files] could not delete an uploaded object from storage; queued for retry',
    );
    try {
      await enqueueJob(db, {
        kind: 'file-processing.purge-upload-object',
        userId,
        idempotencyKey: `purge-upload:${objectKey}`.slice(0, 255),
        payload: { objectKey, projectId },
      });
    } catch (queueError) {
      logger.error(
        { err: queueError, userId, projectId, objectKey },
        '[knowledge-files] CRITICAL: an uploaded object is neither deleted nor queued for deletion',
      );
    }
  }
}

/** The curated line a person sees when a scan's pages were left unread. */
export function scanWithheldNotice(reason: ScanWithheldReason): string {
  return reason === 'google_user_data'
    ? GOOGLE_USER_DATA_SCAN_WITHHELD_MESSAGE
    : SCAN_WITHHELD_TRAINING_OPT_OUT_MESSAGE;
}

function unreadableUploadSummary(mimeType: string, extractedText: string | null): string | null {
  if (extractedText !== null) return null;
  return mimeType.trim().toLowerCase().startsWith('image/')
    ? 'Not readable: the model sees only the name of this picture.'
    : 'Not readable: no text found, so the model sees only the name of this file.';
}

export type ProjectKnowledgeRegistration = {
  status: 'created';
  file: ReturnType<typeof projectKnowledgeResponse>;
  /** What the person who added the file should know: what it replaced, or why part was not read. */
  notice?: string;
};

export interface ProjectKnowledgeScope {
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  userId: string;
  organizationId: string | null;
  projectId: string;
}

export type ProjectKnowledgeCapacity = {
  status: 'ready';
  planTier: BillingPlanTier;
  /** The project's owner, whose account holds the file's retrieval document. */
  projectOwnerUserId: string;
};

type ProjectKnowledgeCapacityCheck = Pick<
  ManagedCloudProjectKnowledgeRegisterRequest,
  'fileName' | 'mimeType' | 'byteCount' | 'checksumSha256' | 'replacesFileId'
>;

/**
 * Refuses a source made from a version that is no longer the current one, and
 * one that would silently take the name of a source its caller did not expect.
 */
async function assertReplacesCurrent(
  db: Pick<ProjectKnowledgeScope['db'], 'query'>,
  projectId: string,
  projectOwnerUserId: string,
  fileName: string,
  replacesFileId: string | null | undefined,
): Promise<void> {
  if (replacesFileId === undefined) return;
  const current = await db.query<{ id: string }>(
    `select id
       from project_knowledge_files
      where project_id = $1
        and (file_name = $2 or id = $3::uuid)
        and deleted_at is null
        and superseded_at is null
        and exists (
          select 1 from user_projects owner_project
           where owner_project.id = project_knowledge_files.project_id
             and owner_project.user_id = $4
             and owner_project.deleted_at is null
        )
        for update`,
    [projectId, fileName, replacesFileId, projectOwnerUserId],
  );
  if (replacesFileId === null) {
    if (current.length === 0) return;
    throw createError.conflict(
      `This project already has a source called "${fileName}". Rename this one, or remove the other first.`,
    );
  }
  if (current.length === 1 && current[0]?.id === replacesFileId) return;
  throw createError.conflict(
    `"${fileName}" changed in this project since you opened it, so it was not saved over.`,
  );
}

export async function checkProjectKnowledgeCapacity(
  scope: ProjectKnowledgeScope,
  body: ProjectKnowledgeCapacityCheck,
): Promise<ProjectKnowledgeCapacity> {
  const { status, planTier, projectOwnerUserId } = await admitProjectKnowledgeFile(scope, body);
  return { status, planTier, projectOwnerUserId };
}

async function admitProjectKnowledgeFile(
  scope: ProjectKnowledgeScope,
  body: ProjectKnowledgeCapacityCheck,
): Promise<
  ProjectKnowledgeCapacity & {
    /** Read before the insert's transaction, so only the count runs under the storage lock. */
    storageAllowance: FileStorageAllowance;
  }
> {
  const { db, userId, organizationId, projectId } = scope;
  const attachmentValidation = validateAttachmentMeta(
    body.fileName.trim(),
    body.mimeType.trim(),
    body.byteCount,
  );
  if (!attachmentValidation.ok) {
    throw createError.validation(attachmentValidation.message);
  }
  const project = await selectWritableProject(db, { userId, organizationId }, projectId);
  if (!project) {
    throw createError.notFound('Project not found');
  }
  if (project.isArchived) {
    throw createError.conflict(ARCHIVED_PROJECT_SOURCES_MESSAGE);
  }

  const replacesFileId = body.replacesFileId ?? null;
  await assertReplacesCurrent(
    db,
    projectId,
    project.ownerUserId,
    body.fileName.trim(),
    body.replacesFileId,
  );

  const [countRow] = await db.query<{ count: number; replaces_current?: boolean }>(
    `select count(*)::int as count,
            coalesce(bool_or(file_name = $2 or id = $3::uuid), false) as replaces_current
       from project_knowledge_files
      where project_id = $1 and deleted_at is null and superseded_at is null
        and exists (
          select 1 from user_projects owner_project
           where owner_project.id = project_knowledge_files.project_id
             and owner_project.user_id = $4
             and owner_project.deleted_at is null
        )`,
    [projectId, body.fileName.trim(), replacesFileId, project.ownerUserId],
  );
  const activeCount = countRow?.count ?? 0;
  if (activeCount >= MAX_PROJECT_KNOWLEDGE_FILES && countRow?.replaces_current !== true) {
    throw createError.conflict(
      `This project already has the maximum of ${MAX_PROJECT_KNOWLEDGE_FILES} knowledge files. Remove a file before adding another.`,
    );
  }

  const [duplicate] = await db.query<{ id: string; file_name: string }>(
    `select id, file_name
       from project_knowledge_files
      where project_id = $1 and checksum_sha256 = $2 and deleted_at is null
        and superseded_at is null and id is distinct from $4::uuid
        and exists (
          select 1 from user_projects owner_project
           where owner_project.id = project_knowledge_files.project_id
             and owner_project.user_id = $3
             and owner_project.deleted_at is null
        )
      limit 1`,
    [projectId, body.checksumSha256.trim(), project.ownerUserId, replacesFileId],
  );
  if (duplicate) {
    throw createError.conflict(`This file is already in the project as "${duplicate.file_name}".`);
  }

  const storageScope = { db, userId, organizationId };
  const allowance = await resolveFileStorageAllowance(storageScope);
  const sizeRefusal = attachmentSizeRefusal(allowance.planTier, 'knowledge-file', body.byteCount);
  if (sizeRefusal) throw sizeRefusal;
  await assertFileStorageAvailable(storageScope, body.byteCount, allowance);
  return {
    status: 'ready',
    planTier: allowance.planTier,
    projectOwnerUserId: project.ownerUserId,
    storageAllowance: allowance,
  };
}

async function selectCommittedKnowledgeFile(
  db: Pick<ProjectKnowledgeScope['db'], 'query'>,
  scope: Omit<ProjectKnowledgeScope, 'db'>,
  checksumSha256: string,
  sealedKey: string,
): Promise<Record<string, unknown> | null> {
  const [row] = await db.query<Record<string, unknown>>(
    `select f.*
       from project_knowledge_files f
       join user_projects p on p.id = f.project_id
      where ${READABLE_PROJECT_SCOPE_SQL}
        and f.checksum_sha256 = $4
        and f.added_by_user_id = $2
        and f.storage_uri = $5
        and f.deleted_at is null
        and f.superseded_at is null
      limit 1`,
    [scope.projectId, scope.userId, scope.organizationId, checksumSha256, sealedKey],
  );
  return row ?? null;
}

export async function findProjectKnowledgeFileByChecksum(
  scope: ProjectKnowledgeScope,
  checksumSha256: string,
  uploadKey: string,
): Promise<ReturnType<typeof projectKnowledgeResponse> | null> {
  const { db, projectId } = scope;
  const sealedKey = sealedProjectKnowledgeKey(uploadKey);
  if (!sealedKey) return null;
  const row = await selectCommittedKnowledgeFile(db, scope, checksumSha256, sealedKey);
  if (!row) return null;
  const fileId = String(row['id'] ?? '');
  const indexStates = await readIndexStates(db, projectId, [fileId]);
  return projectKnowledgeResponse(row, projectId, indexStates.get(fileId) ?? null);
}

type KnowledgeFileAdmission =
  | { outcome: 'stored'; row: Record<string, unknown>; replacedByName: boolean }
  | { outcome: 'held'; row: Record<string, unknown> };

export async function registerProjectKnowledgeFile(
  scope: ProjectKnowledgeScope,
  body: ManagedCloudProjectKnowledgeRegisterRequest,
  origin?: ExternalResourceReferenceInput,
): Promise<ProjectKnowledgeRegistration> {
  const { db, userId, organizationId, projectId } = scope;
  const { planTier, projectOwnerUserId, storageAllowance } = await admitProjectKnowledgeFile(
    scope,
    body,
  );

  let extraction: Awaited<ReturnType<typeof extractProjectKnowledgeFile>>;
  try {
    extraction = await extractProjectKnowledgeFile({
      projectId,
      storageUri: body.storageUri.trim(),
      fileName: body.fileName.trim(),
      mimeType: body.mimeType.trim(),
      byteCount: body.byteCount,
      checksumSha256: body.checksumSha256.trim(),
      // A scan has no text layer, so reading it costs a vision call. The
      // document id is the checksum: the same file re-uploaded resolves to the
      // reservation already taken for it rather than paying twice.
      transcribeScans: {
        db,
        userId,
        organizationId,
        planTier,
        documentId: `${projectId}:${body.checksumSha256.trim()}`,
        forceNoTraining: externalOriginHoldsGoogleUserData(origin),
      },
    });
  } catch (error) {
    if (error instanceof ProjectKnowledgeExtractionError) {
      if (error.code === 'content_rejected' || error.code === 'known_illegal_media') {
        const storageUri = body.storageUri.trim();
        logger.warn(
          {
            userId,
            projectId,
            fileName: body.fileName.trim(),
            code: error.code,
            findings: error.detail.findings,
          },
          '[knowledge-files] rejected a project source that failed content inspection',
        );
        await purgeUploadedKnowledgeObject(db, userId, projectId, storageUri);
        recordModerationEvent({
          surface: 'upload',
          action: 'block',
          categories:
            error.code === 'known_illegal_media' ? ['known_illegal_media'] : ['active_content'],
          ruleIds: [
            error.code === 'known_illegal_media'
              ? 'upload.hash-denylist'
              : 'upload.content-inspection',
          ],
          userId,
          ...(error.detail.sha256 ? { contentSha256: error.detail.sha256 } : {}),
          ...(error.detail.listLabel ? { listLabel: error.detail.listLabel } : {}),
          storageKey: storageUri,
        });
      }
      throw createError.validation(error.message);
    }
    logger.error({ error, projectId }, 'Failed to extract project knowledge file');
    throw createError.internal('Failed to process the uploaded file');
  }

  const dataPolicy = await inspectUploadDataPolicy({
    db,
    userId,
    organizationId,
    resourceId: extraction.objectKey,
    fileName: body.fileName.trim(),
    mimeType: extraction.contentType,
    content: extraction.bytes,
    findings: extraction.findings,
    refusedUnderRedact: 'named_key_formats',
  });
  if (dataPolicy.action === 'blocked') {
    logger.warn(
      { userId, projectId, objectKey: extraction.objectKey },
      '[knowledge-files] rejected a project source that the workspace data policy blocks',
    );
    await purgeUploadedKnowledgeObject(db, userId, projectId, extraction.objectKey);
    throw createError.validation(dataPolicy.message);
  }

  // The presigned PUT for the uploaded key stays writable for the rest of its
  // ttl, so the inspected bytes are promoted to a key no upload route can name
  // before any reader is pointed at them.
  const sealed = await sealProjectKnowledgeObject({
    key: extraction.objectKey,
    etag: extraction.etag,
    bytes: extraction.bytes,
    contentType: extraction.contentType,
  });
  if (!sealed) {
    await purgeUploadedKnowledgeObject(db, userId, projectId, extraction.objectKey);
    logger.warn(
      { userId, projectId, objectKey: extraction.objectKey, hadEtag: Boolean(extraction.etag) },
      '[knowledge-files] rejected a project source whose bytes changed after inspection',
    );
    throw createError.validation(
      'The uploaded file changed during its safety check. Upload it again.',
    );
  }

  let data: Record<string, unknown>;
  let replacedByName = false;
  const fileName = body.fileName.trim();
  const replacesFileId = body.replacesFileId ?? null;
  try {
    const checksumSha256 = body.checksumSha256.trim();
    const admitted = await db.transaction(async (tx): Promise<KnowledgeFileAdmission> => {
      await tx.execute(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
        `agi:knowledge-file:${projectId}:${fileName}`,
      ]);
      // A completion of this same upload that committed first stored the
      // file; it is answered, whether or not the account still has room.
      const held = await admitUnderFileStorageLock(
        tx,
        { userId, organizationId },
        body.byteCount,
        storageAllowance,
        () => selectCommittedKnowledgeFile(tx, scope, checksumSha256, sealed.key),
      );
      if (held) return { outcome: 'held', row: held };
      await assertReplacesCurrent(tx, projectId, projectOwnerUserId, fileName, body.replacesFileId);
      // The project id comes from the client, so every write below re-binds it
      // to the caller and the admitted workspace in its own statement. A
      // project the caller cannot reach inserts nothing and updates nothing.
      const [row] = await tx.query<Record<string, unknown>>(
        `insert into project_knowledge_files
           (project_id, file_name, mime_type, byte_count, checksum_sha256, summary, source_surface, added_by_user_id, storage_uri, extracted_text, extracted_at, version, supersedes_id, storage_targets)
         select p.id, $4::text, $5::text, $6::integer, $7::text, $8::text, $9::text, $2::text, $10::text, $11::text,
           case when $11::text is null then null else now() end,
           (select coalesce(max(version), 0) + 1
              from project_knowledge_files
             where project_id = $1 and (file_name = $4 or id = $13::uuid)
               and deleted_at is null and superseded_at is null),
           (select id
              from project_knowledge_files
             where project_id = $1 and (file_name = $4 or id = $13::uuid)
               and deleted_at is null and superseded_at is null
             order by version desc
             limit 1),
           $12::jsonb
           from user_projects p
          where ${READABLE_PROJECT_SCOPE_SQL}
         returning *`,
        [
          projectId,
          userId,
          organizationId,
          fileName,
          body.mimeType.trim(),
          body.byteCount,
          checksumSha256,
          extraction.scannedTextWithheld
            ? scanWithheldNotice(extraction.scannedTextWithheld)
            : unreadableUploadSummary(body.mimeType, extraction.extractedText),
          body.sourceSurface,
          sealed.key,
          extraction.extractedText,
          JSON.stringify(sealed.targets),
          replacesFileId,
        ],
      );
      if (!row) throw new Error('No row returned');
      const superseded = await tx.query<{ id: string }>(
        `update project_knowledge_files f
            set superseded_at = now()
           from user_projects p
          where ${READABLE_PROJECT_SCOPE_SQL}
            and f.project_id = p.id
            and (f.file_name = $4 or f.id = $6::uuid)
            and f.id <> $5
            and f.deleted_at is null
            and f.superseded_at is null
        returning f.id`,
        [projectId, userId, organizationId, fileName, row['id'], replacesFileId],
      );
      return {
        outcome: 'stored',
        row,
        replacedByName: body.replacesFileId === undefined && superseded.length > 0,
      };
    });
    if (admitted.outcome === 'held') {
      await purgeUploadedKnowledgeObject(db, userId, projectId, extraction.objectKey);
      const heldId = String(admitted.row['id'] ?? '');
      const heldStates = await readIndexStates(db, projectId, [heldId]);
      return {
        status: 'created',
        file: projectKnowledgeResponse(admitted.row, projectId, heldStates.get(heldId) ?? null),
      };
    }
    const inserted = admitted.row;
    data = inserted;
    replacedByName = admitted.replacedByName;

    // Written separately from the insert so a database without migration 0192
    // still accepts the upload, with the file simply carrying no anchors.
    if (extraction.anchors.length > 0 && typeof inserted['id'] === 'string') {
      try {
        await db.execute(
          `update project_knowledge_files f
              set extracted_anchors = $4::jsonb
             from user_projects p
            where ${READABLE_PROJECT_SCOPE_SQL}
              and f.project_id = p.id
              and f.id = $5
              and f.added_by_user_id = $2`,
          [projectId, userId, organizationId, JSON.stringify(extraction.anchors), inserted['id']],
        );
      } catch (anchorError) {
        logger.warn(
          { error: anchorError, projectId, fileId: inserted['id'] },
          '[knowledge-files] extraction anchors were not stored',
        );
      }
    }

    if (origin && typeof inserted['id'] === 'string') {
      try {
        const [reference] = await recordExternalResourceReferences(db, { userId, organizationId }, [
          origin,
        ]);
        if (reference) {
          await db.execute(
            `update project_knowledge_files f
                set external_reference_id = $4
               from user_projects p
              where ${READABLE_PROJECT_SCOPE_SQL}
                and f.project_id = p.id
                and f.id = $5
                and f.added_by_user_id = $2`,
            [projectId, userId, organizationId, reference.id, inserted['id']],
          );
        }
      } catch (referenceError) {
        logger.warn(
          { error: referenceError, projectId, fileId: inserted['id'] },
          '[knowledge-files] the imported source was not recorded',
        );
      }
    }
  } catch (error) {
    // A wait for the storage lock that passed its limit is a 503; the upload is
    // not purged, as on any server error.
    if (isAppError(error) && error.code === ErrorCode.SERVICE_UNAVAILABLE) throw error;
    if (isAppError(error) && error.statusCode < 500) {
      // Refused by the storage count under the lock. Nothing was inserted, so
      // the upload goes as it does on every refusal after inspection.
      await purgeUploadedKnowledgeObject(db, userId, projectId, extraction.objectKey);
      throw error;
    }
    logger.error({ error, projectId }, 'Failed to create knowledge file');
    throw createError.internal('Failed to create knowledge file');
  }
  await purgeUploadedKnowledgeObject(db, userId, projectId, extraction.objectKey);

  const fileId = String(data['id'] ?? '');
  await dispatchKnowledgeIndexing(db, fileId, projectOwnerUserId);
  const indexStates = await readIndexStates(db, projectId, [fileId]);
  const notice = [
    replacedByName ? `This replaced the earlier ${fileName} in this project.` : null,
    extraction.scannedTextWithheld ? scanWithheldNotice(extraction.scannedTextWithheld) : null,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    status: 'created',
    file: projectKnowledgeResponse(data, projectId, indexStates.get(fileId) ?? null),
    ...(notice ? { notice } : {}),
  };
}

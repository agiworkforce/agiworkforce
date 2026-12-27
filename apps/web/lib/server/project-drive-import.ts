import 'server-only';

import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  admitAttachmentUpload,
  attachmentLimitBytes,
  attachmentSizeRefusal,
} from '@/lib/server/attachment-allowance';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { createError } from '@/lib/errors';
import { freeFileName } from '@/lib/free-file-name';
import { logger } from '@/lib/logger';
import { isPrivateObjectStorageConfigured, putPrivateObject } from '@/lib/server/object-storage';
import { secureFilenameSegment } from '@/lib/secure-random';
import {
  connectorUnreachableMessage,
  resolveConnectorAccessToken,
} from '@/lib/connectors/oauth-access';
import {
  GOOGLE_DRIVE_CONNECTOR_ID,
  downloadGoogleDriveFile,
} from '@/lib/connectors/google-drive-files';
import {
  registerProjectKnowledgeFile,
  type ProjectKnowledgeScope,
} from '@/lib/server/project-knowledge-files';
import { deleteProjectKnowledgeObject } from '@/lib/server/project-knowledge-object-storage';
import { selectWritableProject } from '@/lib/server/project-write-access';

export interface DriveAccess {
  accessToken: string;
  accountKey: string;
}

export interface DriveImportLimits {
  maxBytes: number;
  tooLargeMessage: string | undefined;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  const ext =
    dot >= 0
      ? name
          .slice(dot + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
      : '';
  return ext || 'bin';
}

export async function assertDriveImportableProject(scope: ProjectKnowledgeScope): Promise<void> {
  const { db, userId, organizationId, projectId } = scope;
  // Write access first, so a viewer or non-member learns nothing about the
  // project, not even that it is shared.
  const project = await selectWritableProject(db, { userId, organizationId }, projectId);
  if (!project || project.isArchived) throw createError.notFound('Project not found');
  const [shared] = await db.query<{ project_id: string }>(
    `select project_id
       from public.organization_shared_projects
      where project_id = $1
        and organization_id is not distinct from $2::uuid
      limit 1`,
    [projectId, organizationId],
  );
  if (shared) {
    throw createError.conflict(
      'Google Drive files can be added only to a project that is not shared, so each person reads Drive with their own access.',
    );
  }
  if (!isPrivateObjectStorageConfigured()) {
    throw createError.capabilityUnavailable('Project sources need cloud file storage.');
  }
}

export async function resolveDriveAccess(
  userId: string,
  action: 'add' | 'refresh',
): Promise<DriveAccess | NextResponse> {
  const access = await resolveConnectorAccessToken(userId, GOOGLE_DRIVE_CONNECTOR_ID);
  if (access.status === 'unreachable') {
    throw createError.serviceUnavailable(connectorUnreachableMessage('Google Drive')).asUserSafe();
  }
  if (access.status !== 'ready') {
    const verb = action === 'add' ? 'add files from it' : 'refresh files from it';
    return NextResponse.json(
      {
        error: {
          code:
            access.status === 'reauthorization-required'
              ? 'google_drive_reconnect_required'
              : 'google_drive_not_connected',
          message:
            access.status === 'reauthorization-required'
              ? `Reconnect Google Drive to ${verb}.`
              : `Connect Google Drive to ${verb}.`,
        },
      },
      { status: 409 },
    );
  }
  return { accessToken: access.accessToken, accountKey: access.accountKey };
}

export async function driveImportLimits(scope: ProjectKnowledgeScope): Promise<DriveImportLimits> {
  const planTier = await resolveEntitledPlanTier(scope.db, scope.userId, {
    workspaceOrganizationId: scope.organizationId,
  });
  const maxBytes = attachmentLimitBytes(planTier, 'knowledge-file');
  const tooLarge = attachmentSizeRefusal(planTier, 'knowledge-file', maxBytes + 1);
  return { maxBytes, tooLargeMessage: tooLarge ? `is too large. ${tooLarge.message}` : undefined };
}

/**
 * Where a source came from. The reference is one row per Drive file and person,
 * so its version is that of the last import anywhere: it says nothing about
 * this source once a later one was made from the same file, and reads as null.
 */
export async function readDriveSource(
  { db, userId, projectId }: ProjectKnowledgeScope,
  fileId: string,
): Promise<{ provider: string; external_id: string | null; version: string | null } | null> {
  const [source] = await db.query<{
    provider: string;
    external_id: string | null;
    version: string | null;
  }>(
    `select ref.provider, ref.external_id,
            case when not exists (
              select 1 from project_knowledge_files later
               where later.external_reference_id = ref.id and later.added_at > file.added_at
            ) then ref.version end as version
       from project_knowledge_files file
       join external_resource_references ref on ref.id = file.external_reference_id
      where file.id = $1
        and file.project_id = $2
        and file.deleted_at is null
        and file.superseded_at is null
        and ref.user_id = $3
      limit 1`,
    [fileId, projectId, userId],
  );
  return source ?? null;
}

/**
 * Which source a Drive file replaces: the one being refreshed, or the one the
 * same Drive file already made, whatever either is called now. A title says
 * nothing about identity in Drive, so another source of that name is kept and
 * this one takes a free name beside it.
 */
async function driveSourceTarget(
  { db, userId, projectId }: ProjectKnowledgeScope,
  driveFileId: string,
  title: string,
  refreshedFileId: string | undefined,
): Promise<{ fileName: string; replacesFileId: string | null }> {
  const sources = await db.query<{
    id: string;
    file_name: string;
    drive_file_id: string | null;
  }>(
    `select file.id, file.file_name, ref.external_id as drive_file_id
       from project_knowledge_files file
       join user_projects project on project.id = file.project_id and project.user_id = $2
        and project.deleted_at is null
       left join external_resource_references ref
         on ref.id = file.external_reference_id and ref.provider = 'google_drive'
      where file.project_id = $1
        and file.deleted_at is null
        and file.superseded_at is null`,
    [projectId, userId],
  );
  const replacesFileId =
    refreshedFileId ?? sources.find((source) => source.drive_file_id === driveFileId)?.id ?? null;
  return {
    fileName: freeFileName(
      title.slice(0, 255),
      sources.filter((source) => source.id !== replacesFileId).map((source) => source.file_name),
    ),
    replacesFileId,
  };
}

export async function importDriveFileIntoProject(
  scope: ProjectKnowledgeScope,
  access: DriveAccess,
  limits: DriveImportLimits,
  fileId: string,
  options: { skipIfVersion?: string | null; replacesFileId?: string } = {},
): Promise<
  | { status: 'unchanged' }
  | { status: 'added'; registration: Awaited<ReturnType<typeof registerProjectKnowledgeFile>> }
> {
  const { db, userId, organizationId, projectId } = scope;
  const drive = await downloadGoogleDriveFile(
    access.accessToken,
    fileId,
    limits.maxBytes,
    limits.tooLargeMessage,
  );
  if (options.skipIfVersion && drive.version && drive.version === options.skipIfVersion) {
    return { status: 'unchanged' };
  }
  const target = await driveSourceTarget(scope, fileId, drive.fileName, options.replacesFileId);
  await admitAttachmentUpload({
    db,
    userId,
    organizationId,
    kind: 'knowledge-file',
    byteCount: drive.data.byteLength,
  });
  const key = `knowledge-files/projects/${projectId}/${Date.now()}_${secureFilenameSegment(13)}.${extensionOf(drive.fileName)}`;
  await putPrivateObject({
    key,
    data: drive.data,
    contentType: drive.mimeType,
    contentLength: drive.data.byteLength,
  });
  try {
    const registration = await registerProjectKnowledgeFile(
      scope,
      {
        ...target,
        mimeType: drive.mimeType,
        byteCount: drive.data.byteLength,
        checksumSha256: createHash('sha256').update(drive.data).digest('hex'),
        sourceSurface: 'web',
        storageUri: key,
      },
      {
        kind: 'connector_item',
        provider: 'google_drive',
        uri:
          drive.webViewLink ?? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`,
        externalId: fileId,
        title: drive.fileName,
        version: drive.version ? { kind: 'revision', value: drive.version } : null,
        access: 'connector',
        connectorId: GOOGLE_DRIVE_CONNECTOR_ID,
        accountKey: access.accountKey,
      },
    );
    return { status: 'added', registration };
  } catch (error) {
    await deleteProjectKnowledgeObject(key).catch((deleteError: unknown) =>
      logger.error(
        { error: deleteError, projectId, objectKey: key },
        '[knowledge-files] could not remove a Google Drive file that was not added',
      ),
    );
    throw error;
  }
}

import 'server-only';

import { createHash } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { TurnAttachment } from '@/lib/e2b/attachment-staging';
import { getActiveWorkspaceMediaAssetById } from '@/lib/server/media-assets';
import { readStoredMedia } from '@/lib/server/media-storage';
import { MAX_GENERATED_FILE_BYTES } from '@/lib/server/generated-file-persist';

/**
 * Office files the assistant made earlier in this conversation, offered as edit
 * sources the way an attached file is. "Edit that document" names no format,
 * and the edit path took only this turn's attachments, so the chat said it
 * could not edit a file it had made a turn before; ChatGPT and Claude edit it.
 *
 * Only files the office tool wrote (`origin: managed-office-tool`) qualify, so
 * an upload never skips its own inspection by coming back as a "generated" file.
 * Every read is scoped to the owner, the workspace and this conversation, and
 * goes through the same catalog row and private storage the download uses.
 */

export const MANAGED_OFFICE_FILE_ORIGIN = 'managed-office-tool';

const EDITABLE_MIME_TYPES: ReadonlySet<string> = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const MAX_LISTED_FILES = 10;

export interface EarlierOfficeFile {
  readonly id: string;
  readonly filename: string;
  readonly sha256: string;
  readonly mimeType: string;
}

export interface EarlierOfficeFileScope {
  readonly db: DatabaseAdapter;
  readonly userId: string;
  readonly organizationId: string | null;
  readonly conversationId: string;
}

/**
 * A request to change a file without naming its format: "edit that document",
 * "shorten the Word doc", "translate that document into Spanish", "add a
 * conclusion to it", "make it more formal and save as v2". Only a cheap first
 * filter for forcing the tool; the conversation's own files decide whether it
 * is offered, and a false positive costs one indexed query.
 */
const CHANGE_VERB =
  /\b(?:edit|update|modify|change|revise|add|insert|append|remove|delete|fix|correct|rename|replace|rewrite|reword|extend|shorten|lengthen|expand|make|translate|tweak|polish|format|reformat|summari[sz]e|simplify|proofread|adjust|improve|save)\b/iu;
const EARLIER_FILE_REFERENCE =
  /\b(?:(?:that|the|this|same|your|previous|last|earlier)\s+(?:(?:word|excel|pdf)\s+)?(?:document|doc|docx|file|spreadsheet|sheet|workbook|xlsx|table|report|memo|letter|note)|save\s+(?:it\s+|that\s+|this\s+)?as|(?:to|into|in)\s+it\b|(?:make|translate|shorten|expand|polish|format|rewrite|simplify|summari[sz]e)\s+(?:it|that)\b)/iu;

export function asksToChangeEarlierOfficeFile(text: string): boolean {
  return CHANGE_VERB.test(text) && EARLIER_FILE_REFERENCE.test(text);
}

function filenameOf(metadata: Record<string, unknown>): string | null {
  const name = metadata['filename'];
  return typeof name === 'string' && name.trim().length > 0 ? name : null;
}

function checksumOf(metadata: Record<string, unknown>): string | null {
  const sum = metadata['checksumSha256'];
  return typeof sum === 'string' && /^[a-f0-9]{64}$/u.test(sum) ? sum : null;
}

/**
 * The editable files this conversation holds, newest first, one per name: the
 * edit names its source by file name, so a name the assistant reused means the
 * newest version, as the person would read it.
 */
export async function listEarlierOfficeFiles(
  scope: EarlierOfficeFileScope,
): Promise<EarlierOfficeFile[]> {
  // The type, size and digest checks and the one-per-name rule run before the
  // limit, so newer decks, PDFs, a reused name or an unusable newest copy never
  // push an older editable Word or Excel file out.
  const rows = await scope.db.query<Record<string, unknown>>(
    `select id, mime_type, byte_size, metadata
       from (
         select distinct on (metadata->>'filename')
                id, mime_type, byte_size, metadata, created_at
           from public.media_assets
          where user_id = $1
            and organization_id is not distinct from $2::uuid
            and conversation_id = $3::uuid
            and deleted_at is null
            and metadata->>'origin' = $4
            and mime_type = any($6::text[])
            and byte_size <= $7
            and metadata->>'checksumSha256' ~ '^[a-f0-9]{64}$'
            and length(btrim(metadata->>'filename')) > 0
          order by metadata->>'filename', created_at desc
       ) newest
      order by created_at desc
      limit $5`,
    [
      scope.userId,
      scope.organizationId,
      scope.conversationId,
      MANAGED_OFFICE_FILE_ORIGIN,
      MAX_LISTED_FILES,
      [...EDITABLE_MIME_TYPES],
      MAX_GENERATED_FILE_BYTES,
    ],
  );
  const seen = new Set<string>();
  const files: EarlierOfficeFile[] = [];
  for (const row of rows) {
    const mimeType = String(row['mime_type'] ?? '');
    const byteSize = row['byte_size'] == null ? null : Number(row['byte_size']);
    const metadata = (row['metadata'] as Record<string, unknown> | null) ?? {};
    const filename = filenameOf(metadata);
    const sha256 = checksumOf(metadata);
    if (!EDITABLE_MIME_TYPES.has(mimeType) || !filename || !sha256) continue;
    if (byteSize === null || byteSize > MAX_GENERATED_FILE_BYTES) continue;
    if (seen.has(filename)) continue;
    seen.add(filename);
    files.push({ id: String(row['id']), filename, sha256, mimeType });
    if (files.length === MAX_LISTED_FILES) break;
  }
  return files;
}

/**
 * The bytes of one listed file, re-read and re-checked at edit time: the row
 * must still belong to this owner, workspace and conversation, still be a file
 * the office tool wrote, fit the edit size limit, and hash to the digest the
 * model chose. Anything else is not a source.
 */
export async function loadEarlierOfficeFile(
  scope: EarlierOfficeFileScope,
  file: EarlierOfficeFile,
): Promise<TurnAttachment | null> {
  const asset = await getActiveWorkspaceMediaAssetById(scope.userId, file.id, scope.db, {
    conversationId: scope.conversationId,
    organizationId: scope.organizationId,
  });
  if (!asset || !asset.storagePathname) return null;
  if (asset.metadata['origin'] !== MANAGED_OFFICE_FILE_ORIGIN) return null;
  if (!EDITABLE_MIME_TYPES.has(asset.mimeType) || asset.mimeType !== file.mimeType) return null;
  if (asset.byteSize === null || asset.byteSize > MAX_GENERATED_FILE_BYTES) return null;
  if (filenameOf(asset.metadata) !== file.filename) return null;
  const stored = await readStoredMedia(asset.storagePathname, MAX_GENERATED_FILE_BYTES);
  if (!stored) return null;
  if (createHash('sha256').update(stored.data).digest('hex') !== file.sha256) return null;
  return {
    filename: file.filename,
    mimeType: asset.mimeType,
    base64: stored.data.toString('base64'),
  };
}

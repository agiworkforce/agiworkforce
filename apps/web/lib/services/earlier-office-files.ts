import 'server-only';

import { createHash } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { TurnAttachment } from '@/lib/e2b/attachment-staging';
import { getActiveWorkspaceMediaAssetById } from '@/lib/server/media-assets';
import { readStoredMedia } from '@/lib/server/media-storage';
import { MAX_GENERATED_FILE_BYTES } from '@/lib/server/generated-file-persist';
import { extractOfficeDocumentText, officeDocumentKind } from '@/lib/server/office-document-text';
import { untrustedDocumentText } from '@/lib/server/untrusted-document-text';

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

/** A few hundred rows or several pages. The extractor says so where a longer file is cut. */
const MAX_CURRENT_TEXT_CHARS = 20_000;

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
  /\b(?:edit|update|modify|change|revise|add|insert|append|remove|delete|fix|correct|rename|replace|rewrite|reword|extend|shorten|lengthen|expand|make|translate|tweak|polish|format|reformat|summari[sz]e|simplify|proofread|adjust|improve|save|set(?=\s[^?!\n]{1,120}\sto\s))\b/iu;
const NEW_THING =
  /\b(?:make|write|create|draft|generate|build)\s+(?:(?:me|us)\s+)?(?:an?|another|some|new)\b/iu;
const EARLIER_FILE_REFERENCE =
  /\b(?:(?:that|the|this|same|your|previous|last|earlier)\s+(?:(?:word|excel|pdf)\s+)?(?:document|doc|docx|file|spreadsheet|sheet|workbook|xlsx|table|report|memo|letter|note)|save\s+(?:it\s+|that\s+|this\s+)?as|(?:to|into|in)\s+it\b|(?:make|translate|shorten|expand|polish|format|rewrite|simplify|summari[sz]e)\s+(?:it|that)\b)/iu;

/** Whether the words ask for a change of something, whatever they call it. */
export function namesAChange(text: string): boolean {
  return CHANGE_VERB.test(text);
}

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

const NAME_CHARACTER = /[\p{L}\p{N}_-]/u;
const OFFICE_FILENAME = /[^\s"'()]+\.(?:docx|xlsx|pptx)\b/iu;
const WORKBOOK_WORD = /\b(?:spreadsheet|workbook|sheet|excel)\b/iu;
const DOCUMENT_WORD = /\b(?:document|doc|word|letter|memo|report)\b/iu;

/** Whether the request holds this name on its own: "budget.xlsx" is not in "q3-budget.xlsx". */
function holdsName(request: string, name: string): boolean {
  const asked = request.toLowerCase();
  const wanted = name.toLowerCase();
  for (let at = asked.indexOf(wanted); at !== -1; at = asked.indexOf(wanted, at + 1)) {
    if (
      !NAME_CHARACTER.test(asked[at - 1] ?? '') &&
      !NAME_CHARACTER.test(asked[at + wanted.length] ?? '')
    )
      return true;
  }
  return false;
}

/** The newest file with the longest name the request holds, so "my budget.xlsx" beats "budget.xlsx". */
function fileNamedIn(
  request: string,
  files: readonly EarlierOfficeFile[],
  nameOf: (filename: string) => string = (filename) => filename,
): EarlierOfficeFile | undefined {
  return files
    .filter((file) => holdsName(request, nameOf(file.filename)))
    .reduce<EarlierOfficeFile | undefined>(
      (longest, file) =>
        longest && longest.filename.length >= file.filename.length ? longest : file,
      undefined,
    );
}

const withoutEnding = (filename: string) => filename.replace(/\.[^.]+$/u, '');

/** The file the request names, with or without its ending; otherwise the newest of the kind it says. */
function fileOfRequest(
  request: string,
  files: readonly EarlierOfficeFile[],
): EarlierOfficeFile | undefined {
  const kind = WORKBOOK_WORD.test(request) ? 'xlsx' : DOCUMENT_WORD.test(request) ? 'docx' : null;
  return (
    fileNamedIn(request, files) ??
    fileNamedIn(request, files, withoutEnding) ??
    files.find(
      (file) => kind !== null && officeDocumentKind(file.filename, file.mimeType) === kind,
    ) ??
    files[0]
  );
}

/** "Make a deck", "write me a poem": the first thing asked for is new, not a change. */
function asksForSomethingNew(request: string): boolean {
  const made = NEW_THING.exec(request);
  return made !== null && made.index <= (CHANGE_VERB.exec(request)?.index ?? 0);
}

/**
 * Whether the request concerns one of these files. It does when it names one or points at one, and
 * while the turns before were work on a file (`followsFileWork`), when it asks for a change at all.
 * It does not when it names another file, brings one along, or asks for something new.
 */
export function changesEarlierOfficeFile(
  request: string,
  files: readonly EarlierOfficeFile[],
  turn: { followsFileWork: boolean; bringsOfficeFile: boolean },
): boolean {
  if (files.length === 0 || !namesAChange(request)) return false;
  if (fileNamedIn(request, files)) return true;
  if (turn.bringsOfficeFile || OFFICE_FILENAME.test(request)) return false;
  if (EARLIER_FILE_REFERENCE.test(request)) return true;
  if (asksForSomethingNew(request)) return false;
  return turn.followsFileWork || fileNamedIn(request, files, withoutEnding) !== undefined;
}

/**
 * What the file a change concerns holds now, read from its bytes the way an attached file is. The
 * record of the call that made it keeps only a part of what went in, so without this the model asks
 * the person to attach a file it made itself. It is for the model alone and counts as outside
 * content: the file can repeat what a page or a document said. Null when no file can be read.
 */
export async function currentTextOfEarlierOfficeFile(
  scope: EarlierOfficeFileScope,
  files: readonly EarlierOfficeFile[],
  request: string,
): Promise<string | null> {
  const file = fileOfRequest(request, files);
  const kind = file ? officeDocumentKind(file.filename, file.mimeType) : null;
  const source = file && kind ? await loadEarlierOfficeFile(scope, file) : null;
  if (!file || !kind || !source) return null;
  const text = await extractOfficeDocumentText(
    Buffer.from(source.base64, 'base64'),
    file.filename,
    kind,
    { maxChars: MAX_CURRENT_TEXT_CHARS },
  );
  if (text.length === 0) return null;
  return [
    'A file you made earlier in this chat, as it stands now. Read it here instead of asking for it.',
    untrustedDocumentText(file.filename, text),
  ].join('\n');
}

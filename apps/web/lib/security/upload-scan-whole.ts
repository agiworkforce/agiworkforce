import 'server-only';

import { createError } from '@/lib/errors';

import { CHAT_LARGE_FILE_POLICY } from '@/lib/chat-attachment-policy';
import { logger } from '@/lib/logger';
import {
  mergeInspectionFindings,
  openBytesRange,
  scanCredentialRange,
} from '@/lib/server/chat-file-intake/full-inspection';
import {
  firstNotebookCursor,
  notebookScanApplies,
  scanNotebookStep,
  type NotebookInspectionCursor,
} from '@/lib/server/chat-file-intake/notebook-inspection';
import { sanitizeFilename } from '@/lib/redaction';

import { extendUploadScan } from './inline-upload-scan';
import {
  UPLOAD_REJECTED_MESSAGE,
  uploadFindingRejects,
  uploadRefusalMessage,
  type UploadScanFinding,
  type UploadScanResult,
} from './upload-scan';

/**
 * The upload routes that hold the whole file in one request and keep it: a
 * custom agent's file, a notebook file, a skill and a plugin archive. They
 * once called `refuseUnsafeUpload`, whose credential scan reads the first
 * 256,000 bytes and nothing at all of a declared type off the textual list.
 * This reads the file the way the product reads it, as the inline chat path
 * does: the whole text from its first byte whatever type was declared when
 * its name or type says text, a PDF's pages and an Office package's parts,
 * and a notebook's cells with their JSON escapes decoded.
 */

export interface WholeUploadFile {
  fileName: string;
  mimeType: string;
}

/** A step count no notebook within the upload limits reaches; past it the file is refused. */
const MAX_NOTEBOOK_STEPS = 10_000;
const ARCHIVE_ENTRY_TEXT_TYPE = 'text/plain';
const encoder = new TextEncoder();

function conclude(findings: readonly UploadScanFinding[]): UploadScanResult {
  return {
    ok: findings.every((finding) => !uploadFindingRejects(finding)),
    findings: [...findings],
  };
}

/**
 * A notebook's cells as preparation and the sandbox read them. A credential
 * written with a JSON escape (`\"`, `A`) is not in the file's bytes as
 * the detectors match it, only in the decoded cell.
 */
async function scanNotebookCells(
  data: Uint8Array,
  findings: readonly UploadScanFinding[],
): Promise<UploadScanResult> {
  let cursor: NotebookInspectionCursor = firstNotebookCursor('', findings);
  for (let step = 0; step < MAX_NOTEBOOK_STEPS; step += 1) {
    const scanned = await scanNotebookStep({ data, cursor, policy: CHAT_LARGE_FILE_POLICY });
    if (scanned.kind === 'continue') {
      cursor = scanned.cursor;
      continue;
    }
    return conclude(
      scanned.kind === 'rejected'
        ? mergeInspectionFindings([...findings], scanned.findings)
        : scanned.findings,
    );
  }
  return conclude([
    ...findings,
    { code: 'limits_exceeded', detail: 'The notebook cells could not be read to their end' },
  ]);
}

/**
 * `head` is what `scanUploadBytes` found over the same bytes; the caller runs it,
 * so the inspection stays visible where the bytes arrive. This adds every check
 * the inline chat path runs past it, and a notebook's decoded cells.
 */
export async function scanWholeUpload(
  head: UploadScanResult,
  data: Uint8Array,
  file: WholeUploadFile,
): Promise<UploadScanResult> {
  const extended = await extendUploadScan(head, data, file);
  if (!extended.ok || !notebookScanApplies(file)) return extended;
  return scanNotebookCells(data, extended.findings);
}

function refuse(result: UploadScanResult, context: Record<string, unknown>): void {
  if (result.ok) return;
  logger.warn(
    { ...context, findings: result.findings },
    '[upload-scan] refused an upload that failed content inspection',
  );
  throw createError.validation(uploadRefusalMessage(result.findings, UPLOAD_REJECTED_MESSAGE));
}

/**
 * For the routes that hold the bytes in one request. Nothing is stored yet, so
 * a refusal needs no purge, and the findings stay in the log rather than
 * telling the uploader which check to evade.
 */
export async function refuseUnsafeWholeUpload(
  head: UploadScanResult,
  data: Uint8Array,
  file: WholeUploadFile,
): Promise<UploadScanResult> {
  const result = await scanWholeUpload(head, data, file);
  refuse(result, { declaredMime: file.mimeType, filename: sanitizeFilename(file.fileName) });
  return result;
}

/**
 * The text an archive unpacks into, which is what the product stores and
 * reads; the archive's own bytes are compressed, so a scan of them reads none
 * of it. Each entry is read whole, as text, whatever its name.
 */
export async function refuseUnsafeArchiveEntries(
  entries: readonly { path: string; content: string }[],
): Promise<void> {
  for (const entry of entries) {
    const bytes = encoder.encode(entry.content);
    if (bytes.byteLength === 0) continue;
    const scanned = await scanCredentialRange({
      openRange: openBytesRange(bytes),
      key: entry.path,
      mimeType: ARCHIVE_ENTRY_TEXT_TYPE,
      byteCount: bytes.byteLength,
      ownedFrom: 0,
      ownedTo: bytes.byteLength,
    });
    if (scanned.kind === 'short') throw new RangeError('An archive entry in memory read short.');
    refuse(conclude(scanned.findings), { archiveEntry: sanitizeFilename(entry.path) });
  }
}

import 'server-only';

import { chatLargeFileKind, type ChatLargeFilePolicy } from '@/lib/chat-attachment-policy';
import { startsAsImage, type UploadScanFinding } from '@/lib/security/upload-scan';
import { PreparationRefusedError } from '@/lib/server/chat-file-preparation/progress-store';
import {
  decodeStrictUtf8,
  extractNotebookCellText,
} from '@/lib/server/chat-file-preparation/text-stream';
import { mergeInspectionFindings, openBytesRange, scanCredentialRange } from './full-inspection';

/**
 * How far the credential scan of a notebook's text has got. The file's own
 * bytes are scanned first, as a document's are: by the detectors that name a
 * format, because the base64 of a rendered picture reads as a random string to
 * the others. This pass reads everything the notebook says with every detector:
 * cells, outputs, tracebacks, metadata and fields nobody defined, with JSON
 * escapes decoded and the lines of a cell joined as preparation joins them for
 * the model. Only a picture is left out, and only when its bytes are one. It
 * holds an offset into that text and detector names only, and moves only
 * through the directive a step returns.
 */
export interface NotebookInspectionCursor {
  scan: 'notebook';
  etag: string;
  /** The first byte of the notebook's text, as UTF-8, whose detections the next step answers for. */
  ownedFrom: number;
  /** What the scans before this one found, then one finding per detector this one has found. */
  findings: UploadScanFinding[];
}

export type NotebookScanOutcome =
  | { kind: 'continue'; cursor: NotebookInspectionCursor }
  | { kind: 'finished'; findings: UploadScanFinding[] }
  | { kind: 'rejected'; findings: UploadScanFinding[] };

const CREDENTIAL_TEXT_TYPE = 'text/plain';
const encoder = new TextEncoder();

/** Whether preparation would read the sealed file's cells: it picks its reader by the same kind. */
export function notebookScanApplies(row: { fileName: string; mimeType: string }): boolean {
  return chatLargeFileKind(row.fileName, row.mimeType) === 'notebook';
}

export function firstNotebookCursor(
  etag: string,
  findings: readonly UploadScanFinding[],
): NotebookInspectionCursor {
  return { scan: 'notebook', etag, ownedFrom: 0, findings: [...findings] };
}

export function isNotebookCursor(cursor: { scan?: unknown }): cursor is NotebookInspectionCursor {
  return cursor.scan === 'notebook';
}

const OUTSIDE_BASE64 = /[^A-Za-z0-9+/=\s]/u;
const IMAGE_DATA_URI = /data:image\/[a-z0-9.+-]{1,40};base64,([A-Za-z0-9+/]+={0,2})/giu;
// eslint-disable-next-line no-control-regex
const TERMINAL_COLOUR = /\u001b\[[0-9;]*m/gu;
/** Enough base64 for every signature an image is known by. */
const SIGNATURE_CHARS = 64;

function encodesImage(value: string): boolean {
  const start = value.slice(0, SIGNATURE_CHARS * 2).replace(/\s/gu, '');
  return (
    startsAsImage(Buffer.from(start.slice(0, SIGNATURE_CHARS), 'base64')) &&
    !OUTSIDE_BASE64.test(value)
  );
}

/** A string of the notebook as the detectors read it: without pictures, or colours inside a word. */
function scannedString(value: string): string {
  if (encodesImage(value)) return '';
  return value
    .replace(IMAGE_DATA_URI, (uri: string, body: string) => (encodesImage(body) ? '' : uri))
    .replace(TERMINAL_COLOUR, '');
}

/** The fields whose list of strings is one text cut into lines: sources, outputs and MIME bodies. */
function holdsLines(name: string): boolean {
  return name === 'source' || name === 'text' || name === 'traceback' || name.includes('/');
}

interface OpenContainer {
  list: boolean;
  lines: string[] | null;
}

const JSON_SCALAR = /[^\s,:[\]{}"]+/uy;

/** The JSON string that opens at `at`. A loop, because a pattern overflows the stack on a long one. */
function stringLiteralAt(json: string, at: number): string {
  for (let end = at + 1; end < json.length; end += 1) {
    if (json[end] === '\\') end += 1;
    else if (json[end] === '"') return json.slice(at, end + 1);
  }
  throw new PreparationRefusedError('unreadable');
}

function matchAt(pattern: RegExp, text: string, at: number): string | null {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0] ?? null;
}

/**
 * Every name and value of a JSON text, one to a line, each value behind its
 * name. It reads the text and not the parsed object, in which the second of two
 * fields with one name hides the first.
 */
function notebookText(json: string): string {
  const parts: string[] = [];
  const open: OpenContainer[] = [];
  let name = '';
  for (let at = 0; at < json.length;) {
    const character = json[at]!;
    const container = open.at(-1);
    if (character === '"') {
      const literal = stringLiteralAt(json, at);
      at += literal.length;
      const value = JSON.parse(literal) as string;
      const colon = container?.list ? null : /\s*:/uy;
      const separator = colon && matchAt(colon, json, at);
      if (separator) {
        name = value;
        at += separator.length;
        parts.push(`${scannedString(name)}:`);
      } else if (container?.lines) {
        container.lines.push(value);
      } else {
        parts.push(`${scannedString(value)}\n`);
      }
      continue;
    }
    if (character === '[') open.push({ list: true, lines: holdsLines(name) ? [] : null });
    else if (character === '{') open.push({ list: false, lines: null });
    else if (character === ']' || character === '}') {
      open.pop();
      if (container?.lines) parts.push(`${scannedString(container.lines.join(''))}\n`);
    } else {
      const scalar = matchAt(JSON_SCALAR, json, at);
      if (scalar) {
        parts.push(`${scalar}\n`);
        at += scalar.length;
        continue;
      }
    }
    at += 1;
  }
  return parts.join('');
}

/**
 * What the notebook says. A file preparation refuses, as unreadable or as
 * holding more containers than its kind allows, says nothing as a notebook, so
 * its bytes are read as they are: a file only named as one is held to every
 * detector.
 */
function scannedBytes(data: Uint8Array, policy: ChatLargeFilePolicy): Uint8Array {
  try {
    extractNotebookCellText(data, policy.kinds.notebook);
    return encoder.encode(notebookText(decodeStrictUtf8(data).replace(/^\uFEFF/u, '')));
  } catch (error) {
    if (error instanceof PreparationRefusedError) return data;
    throw error;
  }
}

/**
 * One step over the notebook's text: at most a text step's bytes, read by every
 * detector, as a text file holding the same text would be.
 */
export async function scanNotebookStep(input: {
  data: Uint8Array;
  cursor: NotebookInspectionCursor;
  policy: ChatLargeFilePolicy;
}): Promise<NotebookScanOutcome> {
  const { cursor } = input;
  const bytes = scannedBytes(input.data, input.policy);
  if (cursor.ownedFrom >= bytes.byteLength) {
    return { kind: 'finished', findings: cursor.findings };
  }

  const ownedTo = Math.min(
    bytes.byteLength,
    cursor.ownedFrom + input.policy.kinds.text.bytesPerStep,
  );
  const scanned = await scanCredentialRange({
    openRange: openBytesRange(bytes),
    key: 'notebook-text',
    mimeType: CREDENTIAL_TEXT_TYPE,
    byteCount: bytes.byteLength,
    ownedFrom: cursor.ownedFrom,
    ownedTo,
  });
  if (scanned.kind === 'short') throw new RangeError('Notebook text in memory read short.');
  if (scanned.rejected) return { kind: 'rejected', findings: scanned.findings };

  const findings = mergeInspectionFindings(cursor.findings, scanned.findings);
  return ownedTo === bytes.byteLength
    ? { kind: 'finished', findings }
    : { kind: 'continue', cursor: { ...cursor, ownedFrom: ownedTo, findings } };
}

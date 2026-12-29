import 'server-only';

import type { ChatFileIntakeRefusalCode } from '@agiworkforce/cloud-contracts';
import type { ObjectStore } from '@agiworkforce/object-storage';

import {
  CHAT_LARGE_FILE_POLICY,
  chatLargeFileKind,
  type ChatLargeFilePolicy,
} from '@/lib/chat-attachment-policy';
import {
  credentialScanMimeType,
  mergeInspectionFindings,
  openBytesRange,
  scanCredentialRange,
} from '@/lib/server/chat-file-intake/full-inspection';
import {
  firstPackageCursor,
  packageScanApplies,
  scanPackageStep,
  type PackageInspectionCursor,
} from '@/lib/server/chat-file-intake/package-inspection';
import {
  firstPdfCursor,
  pdfScanApplies,
  scanPdfStep,
  type PdfInspectionCursor,
} from '@/lib/server/chat-file-intake/pdf-inspection';
import type { PreparationStorage } from '@/lib/server/chat-file-preparation/derived-keys';

import {
  CREDENTIAL_SCAN_GUARD_BYTES,
  UPLOAD_INSPECTION_BYTES,
  credentialFindingName,
  credentialScanReadsContent,
  uploadFindingRejects,
  type UploadScanFinding,
  type UploadScanResult,
} from './upload-scan';

/**
 * What `scanUploadBytes` leaves unread on a file the inline paths already hold
 * in memory: a chat attachment completed in one request and a project source.
 *
 * Its credential scan stops at the first `UPLOAD_INSPECTION_BYTES` and does not
 * run at all for a declared type off the textual list, and it reads nothing of
 * a PDF or an Office package, whose text sits in compressed streams and zipped
 * parts. The large-file intake reads all of those in steps that cross a
 * workflow boundary; this runs the same step functions to their end over the
 * bytes in memory, so the two paths cannot disagree about what is a credential.
 */

const INLINE_KEY = 'inline-upload';
/** A step that does not end this many steps in is not converging; the file is refused as over the limits. */
const MAX_STEPS = 10_000;

/**
 * The large-file intake spreads a scan over workflow steps and holds it to
 * `kinds.pdf.maxScanMs`, half an hour. Here the scan runs inside the request
 * that completes the upload, so it is held to a fifth of the lease one
 * inspection step has, and a file it cannot finish in that is refused as over
 * the limits rather than left to time the request out with its staged object
 * behind.
 */
const INLINE_SCAN_MS = CHAT_LARGE_FILE_POLICY.intake.leaseMs.inspecting / 5;
const INLINE_POLICY: ChatLargeFilePolicy = {
  ...CHAT_LARGE_FILE_POLICY,
  kinds: {
    ...CHAT_LARGE_FILE_POLICY.kinds,
    pdf: { ...CHAT_LARGE_FILE_POLICY.kinds.pdf, maxScanMs: INLINE_SCAN_MS },
  },
};

type Declared = { fileName: string; mimeType: string };

const REFUSAL_FINDING: Partial<Record<ChatFileIntakeRefusalCode, UploadScanFinding['code']>> = {
  encrypted: 'encrypted_content',
  limits_exceeded: 'limits_exceeded',
};

/**
 * A document that could not be read to its end is refused whatever the
 * workspace's policy, as the large-file intake refuses it: what a reader would
 * hand a model is then unscanned.
 */
function unreadableFinding(refusal: ChatFileIntakeRefusalCode, reason: string): UploadScanFinding {
  return {
    code: REFUSAL_FINDING[refusal] ?? 'type_confusion',
    detail: `The content could not be read to its end (${reason})`,
  };
}

/** The bytes as an object store that serves ranged reads, which is all pdf.js asks of one. */
function memoryStorage(data: Uint8Array): PreparationStorage {
  const store = {
    async getStream(_bucket: string, _key: string, range?: string) {
      const match = range === undefined ? null : /^bytes=(\d+)-(\d+)$/u.exec(range);
      if (range !== undefined && !match) throw new RangeError(`Unsupported range ${range}.`);
      const start = match ? Number(match[1]) : 0;
      const end = match ? Math.min(Number(match[2]) + 1, data.byteLength) : data.byteLength;
      const slice = data.subarray(start, end);
      return {
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(slice);
            controller.close();
          },
        }),
        contentType: undefined,
        contentLength: slice.byteLength,
        contentRange: undefined,
      };
    },
    async head() {
      return {
        contentLength: data.byteLength,
        contentType: undefined,
        etag: undefined,
        checksumSha256: undefined,
        encryption: undefined,
        metadata: undefined,
      };
    },
  };
  return { store: store as unknown as ObjectStore, bucket: INLINE_KEY };
}

type DocumentOutcome =
  | { kind: 'finished' | 'rejected'; findings: UploadScanFinding[] }
  | { kind: 'refused'; findings: UploadScanFinding[] };

async function scanPackage(data: Uint8Array, declared: Declared): Promise<DocumentOutcome> {
  let cursor: PackageInspectionCursor = firstPackageCursor('');
  const deadline = Date.now() + INLINE_SCAN_MS;
  for (let step = 0; step < MAX_STEPS && Date.now() < deadline; step += 1) {
    const scanned = await scanPackageStep({
      data,
      row: declared,
      cursor,
      policy: INLINE_POLICY,
      declaredAsText: false,
    });
    if (scanned.kind === 'continue') {
      cursor = scanned.cursor;
      continue;
    }
    if (scanned.kind === 'unreadable') {
      return { kind: 'refused', findings: [unreadableFinding(scanned.refusal, scanned.reason)] };
    }
    return scanned;
  }
  return { kind: 'refused', findings: [unreadableFinding('limits_exceeded', 'scan_time')] };
}

async function scanPdf(data: Uint8Array): Promise<DocumentOutcome> {
  const row = { stagingKey: INLINE_KEY, byteCount: data.byteLength };
  const storage = memoryStorage(data);
  let cursor: PdfInspectionCursor = firstPdfCursor('');
  const deadline = Date.now() + INLINE_SCAN_MS;
  for (let step = 0; step < MAX_STEPS && Date.now() < deadline; step += 1) {
    const scanned = await scanPdfStep({
      row,
      cursor,
      policy: INLINE_POLICY,
      openRange: openBytesRange(data),
      storage,
      declaredAsText: false,
      now: Date.now,
    });
    if (scanned.kind === 'continue') {
      cursor = scanned.cursor;
      continue;
    }
    if (scanned.kind === 'unreadable') {
      return { kind: 'refused', findings: [unreadableFinding(scanned.refusal, scanned.reason)] };
    }
    if (scanned.kind === 'short') {
      throw new RangeError('A file held in memory read short.');
    }
    return scanned;
  }
  return { kind: 'refused', findings: [unreadableFinding('limits_exceeded', 'scan_time')] };
}

function isNotebook(declared: Declared): boolean {
  return chatLargeFileKind(declared.fileName, declared.mimeType) === 'notebook';
}

/**
 * A notebook's bytes are read as a document's are, from the first one, so what
 * the head scan said of them as plain text is dropped: it reads the base64 of a
 * rendered picture as a credential.
 */
function withoutTextFindings(head: UploadScanResult): UploadScanResult {
  const findings = head.findings.filter((finding) => finding.code !== 'credential_material');
  return { ok: findings.every((finding) => !uploadFindingRejects(finding)), findings };
}

/**
 * The credential detections over the bytes the head scan did not read. A file
 * the product reads as text whatever type the client declared is read from its
 * first byte, since the head scan skipped it.
 */
async function scanText(
  data: Uint8Array,
  declared: Declared,
  seen: ReadonlySet<string>,
): Promise<DocumentOutcome | null> {
  const mimeType = credentialScanMimeType(declared);
  if (!credentialScanReadsContent(mimeType)) return null;
  const notebook = isNotebook(declared);
  const headRead = !notebook && credentialScanReadsContent(declared.mimeType);
  const ownedFrom = headRead ? UPLOAD_INSPECTION_BYTES - CREDENTIAL_SCAN_GUARD_BYTES : 0;
  if (headRead && data.byteLength <= UPLOAD_INSPECTION_BYTES) return null;
  if (data.byteLength <= ownedFrom) return null;
  const scanned = await scanCredentialRange({
    openRange: openBytesRange(data),
    key: INLINE_KEY,
    mimeType,
    byteCount: data.byteLength,
    ownedFrom,
    ownedTo: data.byteLength,
    readsDocument: notebook,
  });
  if (scanned.kind === 'short') throw new RangeError('A file held in memory read short.');
  const findings = scanned.findings.filter((finding) => !seen.has(credentialFindingName(finding)));
  return { kind: scanned.rejected ? 'rejected' : 'finished', findings };
}

/**
 * `head` is what `scanUploadBytes` found. The result holds its findings and the
 * ones found past the head and inside a PDF or an Office package, and refuses
 * the file when any of them rejects.
 */
export async function extendUploadScan(
  scannedHead: UploadScanResult,
  data: Uint8Array,
  declared: Declared,
): Promise<UploadScanResult> {
  const head = isNotebook(declared) ? withoutTextFindings(scannedHead) : scannedHead;
  if (!head.ok) return head;

  const seen = new Set(
    head.findings
      .filter((finding) => finding.code === 'credential_material')
      .map(credentialFindingName),
  );
  let found: UploadScanFinding[] = [];
  const conclude = (): UploadScanResult => {
    const findings = [...head.findings, ...found];
    return { ok: findings.every((finding) => !uploadFindingRejects(finding)), findings };
  };

  const text = await scanText(data, declared, seen);
  if (text) {
    found = mergeInspectionFindings(found, text.findings);
    if (text.kind === 'rejected') return conclude();
  }
  const documents: Array<() => Promise<DocumentOutcome>> = [];
  if (packageScanApplies(declared)) documents.push(() => scanPackage(data, declared));
  if (pdfScanApplies(declared)) documents.push(() => scanPdf(data));
  for (const read of documents) {
    const outcome = await read();
    found = [...found, ...outcome.findings];
    if (outcome.kind !== 'finished') return conclude();
  }
  return conclude();
}

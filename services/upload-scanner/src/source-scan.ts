import { createHash } from 'node:crypto';

import { scanStream, type ClamdAddress, type ScanVerdict, type SignatureStatus } from './clamd.ts';
import type { log } from './log.ts';
import {
  SourceReadError,
  describeFetchError,
  openSource,
  type FetchFailureDetail,
  type FetchSource,
} from './source-fetch.ts';

export type Logger = typeof log;

export type SourceScanOutcome = 'clean' | 'infected' | 'incomplete';

export type SourceScanReason =
  | 'encrypted'
  | 'limits_exceeded'
  | 'active_pdf'
  | 'size_mismatch'
  | 'deadline'
  | 'source_unavailable'
  | 'source_changed'
  | 'scan_failed';

export interface SourceScanVerdict {
  jobId: string;
  outcome: SourceScanOutcome;
  reason?: SourceScanReason;
  sha256: string;
  bytes: number;
  etag: string;
  ms: number;
}

export interface SourceScanJob {
  jobId: string;
  sourceUrl: URL;
  byteCount: number;
  etag: string;
  mimeType: string;
  deadlineMs: number;
}

export interface ProbedHealth {
  scanning: boolean;
  signatures: SignatureStatus | null;
}

export type LiveScanEnd = 'answered' | 'closed' | 'deadline';

export interface LiveSourceScan {
  end: (how: LiveScanEnd) => void;
}

export interface ProbeAsked {
  live: boolean;
  deadlines: number;
}

export interface SourceScanLiveness {
  begin: () => LiveSourceScan;
  ask: () => ProbeAsked;
  observe: (raw: ProbedHealth, asked?: ProbeAsked) => ProbedHealth;
  onStale: (listener: () => void) => void;
}

export interface SourceScanDependencies {
  clamd: ClamdAddress;
  fetchSource: FetchSource;
  liveness: SourceScanLiveness;
  log: Logger;
  now: () => number;
}

const ENCRYPTED_SIGNATURE_PREFIX = 'Heuristics.Encrypted.';
const LIMITS_SIGNATURE_PREFIX = 'Heuristics.Limits.Exceeded';
const PDF_MIME_TYPE = 'application/pdf';
const PDF_ACTIVE_TOKENS = ['/JavaScript', '/JS', '/Launch', '/EmbeddedFile'];
// A PDF name may spell any character as `#` and two hex digits, and a reader
// takes `/J#53` for `/JS`, so each letter of a token matches either way.
const PDF_ESCAPE_LENGTH = '#53'.length;
const PDF_TOKEN_ALTERNATION = PDF_ACTIVE_TOKENS.map(
  (token) => `\\/${Array.from(token.slice(1), pdfNameCharacter).join('')}`,
).join('|');
const PDF_ACTIVE_NAME = new RegExp(`^(?:${PDF_TOKEN_ALTERNATION})$`);
const PDF_TOKEN_MAX = Math.max(
  ...PDF_ACTIVE_TOKENS.map((token) => 1 + (token.length - 1) * PDF_ESCAPE_LENGTH),
);
const PDF_STREAM_KEYWORD = 'stream';
const PDF_STREAM_END = 'endstream';
const PDF_STREAM_GAP_MAX = 32;
const PDF_TOKEN = `(?:${PDF_TOKEN_ALTERNATION})(?=[^A-Za-z0-9_])`;
const PDF_STREAM_OPENER = `>>[\\0\\t\\n\\f\\r ]{0,${PDF_STREAM_GAP_MAX}}${PDF_STREAM_KEYWORD}[\\r\\n]`;
const PDF_OUTSIDE_TAIL = Math.max(
  PDF_TOKEN_MAX,
  '>>'.length + PDF_STREAM_GAP_MAX + PDF_STREAM_KEYWORD.length,
);
const PDF_TOKEN_AT_END = new RegExp(`(?:${PDF_TOKEN_ALTERNATION})$`);
// A stream whose dictionary names a filter is compressed, and random bytes hold
// `/JS` and a delimiter about once in 20 MB, so only an unfiltered body is read
// for the tokens. A filter counts only as a key of the stream's own dictionary,
// in key position at depth 1, whose value is a name or an array holding one:
// `/Filter []`, `/Filter null`, a nested `/Filter` and the value in
// `/Type /Filter` leave the body read. The lexer reads these marks only outside
// a string, comment or hex string, so a forged `(/Filter)` is not one.
const PDF_FILTER_NAME = '/Filter';
const PDF_REGULAR = '[^\\0\\t\\n\\f\\r ()<>\\[\\]{}/%]';
const PDF_REGULAR_CHAR = new RegExp(`^${PDF_REGULAR}$`);
const PDF_OBJECT_KEYWORD = '(?<![A-Za-z0-9_])(?:end)?obj(?=[^A-Za-z0-9_])';
const PDF_OBJECT_END = 'endobj';
// `>>` closes a dictionary only once the text after it cannot still become a
// stream opener in the next chunk.
const PDF_DICT_CLOSE = `>>(?![\\0\\t\\n\\f\\r ]{0,${PDF_STREAM_GAP_MAX}}(?:s(?:t(?:r(?:e(?:a(?:m)?)?)?)?)?)?$)`;
const PDF_STREAM_TOKENS = new RegExp(PDF_TOKEN);
// Readers cap a name at 127 bytes and numbers are shorter still, so a token of
// a dictionary longer than this is malformed. It is kept whole across a chunk
// edge up to this length, and past it the dictionary's filter is not credited
// however the file is chunked, so the verdict never depends on the chunking.
const PDF_DICT_TOKEN_MAX = 256;
// Before a `<<` opens a dictionary in a body, a token counts only where a PDF
// token can start (after white space or a bracket) and when no `/` follows, so
// a URL such as `example.com/JS/app.js` or `.../Launch<` is prose. A body is
// opened only after the object's own dictionary closes, so names in it before
// a `<<` belong to no dictionary a reader could take for an action.
const PDF_BODY_BARE_TOKEN = new RegExp(
  `(?<=[\\0\\t\\n\\f\\r <>\\[\\](){}])(?:${PDF_TOKEN_ALTERNATION})(?=[^A-Za-z0-9_/])`,
);
// One byte more than the longest mark, so a token kept across a chunk edge
// keeps the byte before it.
const PDF_INSIDE_TAIL =
  Math.max(PDF_STREAM_END.length - 1, PDF_OBJECT_END.length - 1, PDF_TOKEN_MAX) + 1;

type PdfLexState = 'normal' | 'comment' | 'string' | 'hex';
type PdfScanState = PdfLexState | 'stream';

const PDF_LEXER_EVENTS: Readonly<Record<PdfLexState, string>> = {
  normal: `${PDF_TOKEN}|${PDF_OBJECT_KEYWORD}|${PDF_STREAM_OPENER}|${PDF_DICT_CLOSE}|%|\\(|<<|<(?=[^<])|\\[|\\]|/${PDF_REGULAR}*|${PDF_REGULAR}+`,
  comment: `${PDF_TOKEN}|[\\r\\n]`,
  string: `${PDF_TOKEN}|\\\\[()\\\\]|[()]`,
  hex: `${PDF_TOKEN}|>`,
};

class SizeMismatch extends Error {}

function pdfNameCharacter(character: string): string {
  const hex = character.charCodeAt(0).toString(16);
  const digits = Array.from(hex, (digit) => `[${digit}${digit.toUpperCase()}]`).join('');
  return `(?:${character}|#${digits})`;
}

export function scanDeadlineMs(
  byteCount: number,
  rate: { baseMs: number; minBytesPerSec: number },
): number {
  return rate.baseMs + Math.ceil((byteCount * 1000) / rate.minBytesPerSec);
}

export function signatureReason(signature: string): 'encrypted' | 'limits_exceeded' | undefined {
  if (signature.startsWith(ENCRYPTED_SIGNATURE_PREFIX)) return 'encrypted';
  if (signature.startsWith(LIMITS_SIGNATURE_PREFIX)) return 'limits_exceeded';
  return undefined;
}

export function createPdfActiveContentDetector(): {
  push: (chunk: Uint8Array) => void;
  finish: () => boolean;
} {
  const events: Record<PdfLexState, RegExp> = {
    normal: new RegExp(PDF_LEXER_EVENTS.normal, 'g'),
    comment: new RegExp(PDF_LEXER_EVENTS.comment, 'g'),
    string: new RegExp(PDF_LEXER_EVENTS.string, 'g'),
    hex: new RegExp(PDF_LEXER_EVENTS.hex, 'g'),
  };
  let state: PdfScanState = 'normal';
  let depth = 0;
  let tail = '';
  let found = false;
  // The open dictionaries and arrays of the current object, outermost first.
  // How deep the lexer is in dictionaries and arrays, and the kinds of the
  // outer two: nothing deeper decides a filter, so memory stays constant.
  let nesting = 0;
  let outer: Array<'dict' | 'array'> = [];
  let expectKey = false;
  let filterValue: 'none' | 'pending' | 'array' = 'none';
  let filtered = false;
  // A `/Filter` key whose value names no filter withdraws the filter for the
  // whole dictionary: a reader that takes the first of two keys may read
  // `/Filter null /Filter /FlateDecode` as unfiltered, so the body is read.
  let filterWithdrawn = false;
  // A token longer than the kept tail crossed a chunk edge, so key and value
  // positions in this dictionary can no longer be told apart.
  let desynced = false;
  let streamFiltered = false;
  let bodyDictionary = false;
  let bodyStart = false;

  const atTop = () => nesting === 1 && outer[0] === 'dict';
  const open = (kind: 'dict' | 'array') => {
    nesting += 1;
    if (outer.length < 2) outer.push(kind);
  };
  const close = () => {
    if (nesting === 0) return;
    nesting -= 1;
    if (outer.length > nesting) outer.pop();
  };
  const resetObject = () => {
    nesting = 0;
    outer = [];
    expectKey = false;
    filterValue = 'none';
    filtered = false;
    filterWithdrawn = false;
    desynced = false;
  };
  const withdrawFilter = () => {
    filterWithdrawn = true;
    filtered = false;
  };
  // A value at depth 1 completes the pending key. A token where a key is due
  // is the rest of an indirect reference (`5 0 R`) and changes nothing.
  const topValue = (isName: boolean) => {
    if (expectKey) return;
    if (filterValue === 'pending') {
      if (isName && !desynced && !filterWithdrawn) filtered = true;
      else if (!isName) withdrawFilter();
    }
    filterValue = 'none';
    expectKey = true;
  };

  return {
    push: (chunk) => {
      if (found) return;
      const text =
        tail + Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString('latin1');
      let at = 0;
      for (;;) {
        if (state === 'stream') {
          const end = text.indexOf(PDF_STREAM_END, at);
          if (streamFiltered) {
            // A filtered object that ends before its stream does is no stream
            // the lexer can follow, so whatever it hides is not skipped. An
            // unfiltered body is read whole below, so prose naming `endobj`
            // in it is not refused.
            const objectEnd = text.indexOf(PDF_OBJECT_END, at);
            if (objectEnd !== -1 && (end === -1 || objectEnd < end)) {
              found = true;
              return;
            }
          } else {
            // An active object in a body is a dictionary, so a token counts
            // only after a `<<` in the same body: prose holding a URL path such
            // as `/JS/` or `/Launch<` is not one.
            const read = end === -1 ? text.slice(at) : `${text.slice(at, end)}\n`;
            // The body's first byte follows the stream keyword's line end, a
            // boundary the text no longer holds once the tail starts there.
            const body = bodyStart ? `\n${read}` : read;
            const dictionaryAt = bodyDictionary ? 0 : body.indexOf('<<');
            if (
              PDF_BODY_BARE_TOKEN.test(dictionaryAt === -1 ? body : body.slice(0, dictionaryAt + 1))
            ) {
              found = true;
              return;
            }
            if (dictionaryAt !== -1) {
              bodyDictionary = true;
              if (PDF_STREAM_TOKENS.test(body.slice(dictionaryAt))) {
                found = true;
                return;
              }
            }
          }
          if (end === -1) {
            const keep = Math.max(at, text.length - PDF_INSIDE_TAIL);
            if (keep > at) bodyStart = false;
            tail = text.slice(keep);
            return;
          }
          state = 'normal';
          resetObject();
          at = end + PDF_STREAM_END.length;
          continue;
        }
        const pattern = events[state];
        pattern.lastIndex = at;
        const match = pattern.exec(text);
        if (!match) {
          const keep = Math.max(at, text.length - PDF_OUTSIDE_TAIL);
          if (
            state === 'normal' &&
            keep > at &&
            PDF_REGULAR_CHAR.test(text.charAt(keep - 1)) &&
            PDF_REGULAR_CHAR.test(text.charAt(keep))
          ) {
            desynced = true;
          }
          tail = text.slice(keep);
          return;
        }
        const event = match[0];
        // A name or other regular token that runs to the end of the text may
        // go on in the next chunk, so it is read whole then. Matching it
        // without a trailing look-ahead keeps a long run linear.
        if (
          state === 'normal' &&
          pattern.lastIndex === text.length &&
          (event.startsWith('/') || PDF_REGULAR_CHAR.test(event.charAt(event.length - 1)))
        ) {
          // From `at`, not the token: a `>>` skipped before it may still open a
          // stream once the keyword after it arrives.
          let keep = Math.max(at, text.length - PDF_OUTSIDE_TAIL);
          if (keep > match.index) {
            if (text.length - match.index <= PDF_DICT_TOKEN_MAX) keep = match.index;
            else if (nesting > 0) desynced = true;
          }
          tail = text.slice(keep);
          return;
        }
        at = pattern.lastIndex;
        if (state === 'normal' && nesting > 0 && event.length > PDF_DICT_TOKEN_MAX) {
          desynced = true;
        }
        // Every lexer state tries the tokens first, so a name equal to one is one.
        if (PDF_ACTIVE_NAME.test(event)) {
          found = true;
          return;
        }
        if (state === 'normal') {
          if (event === 'obj' || event === PDF_OBJECT_END) resetObject();
          else if (event === '%') state = 'comment';
          else if (event === '(' || event === '<') {
            if (atTop()) topValue(false);
            if (event === '(') {
              state = 'string';
              depth = 1;
            } else state = 'hex';
          } else if (event === '<<') {
            if (nesting === 0) {
              resetObject();
              expectKey = true;
            }
            open('dict');
          } else if (event === '[') {
            if (atTop() && !expectKey && filterValue === 'pending') filterValue = 'array';
            open('array');
          } else if (event === ']' || event === '>>' || (event.startsWith('>>') && !atTop())) {
            // A stream follows only the object's own dictionary. After a
            // nested `>>` the keyword is a plain token and what follows is
            // read as the dictionary a lenient reader would continue.
            if (event !== ']' && event !== '>>') at = match.index + 2;
            close();
            if (atTop()) {
              if (filterValue === 'array') {
                filterValue = 'none';
                if (!filtered) withdrawFilter();
              }
              topValue(false);
            }
          } else if (event.startsWith('>>')) {
            close();
            streamFiltered = filtered && !desynced;
            bodyDictionary = false;
            bodyStart = true;
            state = 'stream';
          } else if (event.startsWith('/')) {
            if (atTop()) {
              if (expectKey) {
                expectKey = false;
                filterValue = 'none';
                // A repeated key replaces the earlier one, as a reader takes it.
                if (event === PDF_FILTER_NAME) {
                  filterValue = 'pending';
                  filtered = false;
                }
              } else topValue(true);
            } else if (
              nesting === 2 &&
              outer[0] === 'dict' &&
              outer[1] === 'array' &&
              filterValue === 'array' &&
              !desynced &&
              !filterWithdrawn
            ) {
              filtered = true;
            }
          } else if (atTop()) {
            topValue(false);
          }
        } else if (state === 'string') {
          if (event === '(') depth += 1;
          else if (event === ')') {
            depth -= 1;
            if (depth === 0) state = 'normal';
          }
        } else {
          state = 'normal';
        }
      }
    },
    finish: () => found || state === 'stream' || PDF_TOKEN_AT_END.test(tail),
  };
}

export function createSourceScanLiveness(): SourceScanLiveness {
  let live = 0;
  let deadlines = 0;
  let withheld = false;
  let lastGood: SignatureStatus | null = null;
  const staleListeners = new Set<() => void>();
  const ask = (): ProbeAsked => ({ live: live > 0, deadlines });
  return {
    begin: () => {
      live += 1;
      let ended = false;
      return {
        end: (how) => {
          if (ended) return;
          ended = true;
          live -= 1;
          if (how === 'deadline') {
            withheld = true;
            deadlines += 1;
          }
          if (live === 0 || how === 'deadline') {
            for (const listener of staleListeners) listener();
          }
        },
      };
    },
    ask,
    observe: (raw, asked = ask()) => {
      if (raw.signatures) lastGood = raw.signatures;
      if (raw.scanning && asked.deadlines === deadlines) withheld = false;
      if (withheld || (live === 0 && !asked.live)) return raw;
      return { scanning: true, signatures: raw.signatures ?? lastGood };
    },
    onStale: (listener) => {
      staleListeners.add(listener);
    },
  };
}

function isPdf(mimeType: string): boolean {
  return mimeType.split(';', 1)[0]?.trim().toLowerCase() === PDF_MIME_TYPE;
}

export async function runSourceScan(
  job: SourceScanJob,
  deps: SourceScanDependencies,
): Promise<SourceScanVerdict> {
  const started = deps.now();
  const host = job.sourceUrl.hostname;
  const hash = createHash('sha256');
  const pdf = isPdf(job.mimeType) ? createPdfActiveContentDetector() : null;
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), job.deadlineMs);
  let bytes = 0;
  let etag = '';
  const scan: { live: LiveSourceScan | null; over: boolean } = { live: null, over: false };

  const finish = (
    outcome: SourceScanOutcome,
    reason?: SourceScanReason,
    detail: Record<string, unknown> = {},
  ): SourceScanVerdict => {
    const verdict: SourceScanVerdict = {
      jobId: job.jobId,
      outcome,
      ...(reason ? { reason } : {}),
      sha256: hash.digest('hex'),
      bytes,
      etag,
      ms: deps.now() - started,
    };
    deps.log(outcome === 'clean' ? 'info' : 'warn', 'source_scan_finished', {
      jobId: job.jobId,
      host,
      byteCount: job.byteCount,
      bytes,
      outcome,
      ...(reason ? { reason } : {}),
      ms: verdict.ms,
      ...detail,
    });
    return verdict;
  };
  const fetchFailed = (reason: SourceScanReason, detail: FetchFailureDetail) => {
    deps.log('warn', 'source_fetch_failed', { jobId: job.jobId, host, ...detail });
    return finish('incomplete', reason);
  };

  try {
    const opening = await openSource(deps.fetchSource, job.sourceUrl, job.etag, deadline.signal);
    if (opening.kind === 'failed') {
      if (deadline.signal.aborted) return finish('incomplete', 'deadline');
      return fetchFailed(opening.reason, {
        status: opening.status,
        errorClass: opening.errorClass,
        errorCode: opening.errorCode,
      });
    }
    etag = opening.etag;

    async function* inspected(chunks: AsyncGenerator<Uint8Array>): AsyncGenerator<Uint8Array> {
      for await (const chunk of chunks) {
        if (scan.over) return;
        scan.live ??= deps.liveness.begin();
        bytes += chunk.byteLength;
        if (bytes > job.byteCount) throw new SizeMismatch();
        hash.update(chunk);
        pdf?.push(chunk);
        yield chunk;
      }
      if (bytes !== job.byteCount) throw new SizeMismatch();
    }

    let verdict: ScanVerdict;
    try {
      verdict = await scanStream(deps.clamd, inspected(opening.chunks), deadline.signal, true);
    } catch (error) {
      if (deadline.signal.aborted) {
        scan.live?.end('deadline');
        return finish('incomplete', 'deadline');
      }
      scan.live?.end('closed');
      if (error instanceof SizeMismatch) return finish('infected', 'size_mismatch');
      if (error instanceof SourceReadError) return fetchFailed('source_unavailable', error.detail);
      return finish('incomplete', 'scan_failed', describeFetchError(error));
    }
    scan.live?.end('answered');

    if (verdict.kind === 'clean') {
      return pdf?.finish() ? finish('infected', 'active_pdf') : finish('clean');
    }
    if (verdict.kind === 'infected') {
      return finish('infected', signatureReason(verdict.signature), {
        signature: verdict.signature,
      });
    }
    return finish('incomplete', 'scan_failed', { clamdReply: verdict.reason });
  } finally {
    scan.over = true;
    clearTimeout(timer);
    deadline.abort();
  }
}

/**
 * @file The evidence a turn emitted, collected from the wire it already sent.
 *
 * The client writes citations with `saveMessageToDb` after the stream ends, and
 * its failure handler only logs. A non-retryable failure there would leave an
 * answer whose text survives a reload while every source chip vanishes, which
 * is the part of an answer a reader most needs in order to trust it.
 *
 * The server already has the evidence: it emits the `x_search_results` frames
 * the client builds those chips from. Collecting them here costs one pass over
 * frames that are being produced anyway, and the result is written by the same
 * snapshot that already persists the text.
 *
 * This deliberately does NOT reimplement the client's derivation. The client
 * merges results into research state, upserts a tool timeline and tracks
 * per-tool status; none of that is reproduced. What is reproduced is the flat
 * list of cited pages, in the `SearchResult[]` shape the metadata field already
 * accepts, so a reload after a failed client save shows the sources rather than
 * nothing. The client's own write still lands on top when it succeeds.
 *
 * The same rule governs every class collected here. A code-execution result and
 * a generated-file list are both flat evidence the wire already carries whole:
 * they are copied into the shape their metadata key accepts and nothing else.
 * The steps and the reasoning blocks are not collected here, because the client
 * derives those by merging frames and tracking per-tool status, and a second
 * copy of that derivation would drift from the one that renders. A durable run
 * that finishes with nobody watching gets its steps and numbered sources from
 * `@agiworkforce/unified-chat/turn-evidence` instead: the fold the client runs
 * over the same journalled events, not a copy of it.
 */

import { parseGeneratedFilesDelta, type GeneratedFileWire } from '@agiworkforce/cloud-contracts';
import {
  createSearchSource,
  isSourceDelivery,
  searchCitationId,
  type SearchSourceProvenance,
  type SourceDelivery,
} from '@agiworkforce/types';

import {
  CitationOffsetRecorder,
  citedSourcesFirst,
  displaySourceSnippet,
  type CitationOffsets,
} from '@agiworkforce/unified-chat/message-sources';

export type { CitationOffsets };

export interface PersistedTurnSource {
  /** Stable across turns and providers, so the same page is one citation. */
  id: string;
  url: string;
  title: string;
  snippet: string;
  /** Moves when the cited text changes, so a re-verified source is comparable. */
  contentVersion: string;
  provenance: SearchSourceProvenance;
  /** The number the model was shown this page under, which its `[n]` names. */
  position?: number;
}

/**
 * One page the model cited, in the order it cited them, which is the order the
 * `[n]` markers in the answer count in.
 */
export interface PersistedTurnCitation {
  type: typeof URL_CITATION_TYPE;
  id: string;
  url: string;
  title: string;
  contentVersion: string;
  provenance: SearchSourceProvenance;
}

/** What a code-execution tool run printed, in the shape the panel renders. */
export interface PersistedTurnCodeExecution {
  stdout: string;
  stderr: string;
  returnCode: number;
}

/** One file a turn produced, in the camelCase shape the metadata key holds. */
export interface PersistedTurnGeneratedFile {
  id: string;
  fileName: string;
  mimeType: string;
  uri: string;
  byteCount: number;
  kind: string;
  checksumSha256?: string;
  renderIdentity?: string;
  surface: 'artifact' | 'file';
  previewable: boolean;
}

/** Enough to cite an answer, bounded so one turn cannot bloat a row. */
export const MAX_PERSISTED_TURN_SOURCES = 20;
/** Well past what a single turn attaches, and still a bound on the row. */
export const MAX_PERSISTED_TURN_GENERATED_FILES = 20;
/**
 * A sandbox can print megabytes. The client's own save carries the untruncated
 * copy and overwrites this key when it lands, so the floor only has to be long
 * enough to read.
 */
export const MAX_PERSISTED_CODE_OUTPUT_CHARS = 10_000;
const MAX_SNIPPET_CHARS = 500;
const WEB_SEARCH_RESULT_TYPE = 'web_search_result';
const URL_CITATION_TYPE = 'url_citation';
const CITATION_DELTA_KEY = 'x_citation';
const CODE_RESULT_DELTA_KEY = 'x_code_result';
const CODE_RESULT_ERROR_TYPE = 'code_execution_tool_result_error';
const GENERATED_FILES_DELTA_KEY = 'x_generated_files';
/** A provider-executed search does not name its backend on the wire. */
const NATIVE_SEARCH_PROVIDER_ID = 'provider_native_search';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

function readPosition(record: Record<string, unknown>): number | undefined {
  const value = record['position'];
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function readOptionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * A provider-executed search answers out of the provider's own index, so that
 * is the floor. Only a frame that says otherwise moves it, which is what stops
 * a cached result being persisted as a live one.
 */
function readDelivery(record: Record<string, unknown>): SourceDelivery {
  const declared = record['delivery'];
  return isSourceDelivery(declared) ? declared : 'indexed';
}

function readIdentity(
  record: Record<string, unknown>,
  input: { url: string; title: string; snippet: string },
  retrievedAt: string,
): { id: string; contentVersion: string; provenance: SearchSourceProvenance } {
  const source = createSearchSource({
    ...input,
    providerId: readOptionalString(record, 'provider_id') ?? NATIVE_SEARCH_PROVIDER_ID,
    delivery: readDelivery(record),
    retrievedAt,
    indexedAt: readOptionalString(record, 'last_updated') ?? readOptionalString(record, 'page_age'),
    publishedAt: readOptionalString(record, 'date') ?? readOptionalString(record, 'published_date'),
  });
  return { id: source.id, contentVersion: source.contentVersion, provenance: source.provenance };
}

/**
 * The `x_search_results` payload from one wire frame, if it carries one.
 *
 * Both shapes the assembler emits are accepted: a provider's
 * `web_search_tool_result` content array, and the flattened list it builds for
 * Google's grounding results. An error payload is an object rather than an
 * array and falls through to nothing, which is correct: a failed search cites
 * no pages.
 */
function readSearchResultContent(event: unknown): Record<string, unknown>[] {
  const envelope = asRecord(event);
  const choices = envelope?.['choices'];
  if (!Array.isArray(choices)) return [];
  const delta = asRecord(asRecord(choices[0])?.['delta']);
  const block = asRecord(delta?.['x_search_results']);
  const content = block?.['content'];
  if (!Array.isArray(content)) return [];
  return content.flatMap((entry) => {
    const record = asRecord(entry);
    return record ? [record] : [];
  });
}

/** Every `delta[key]` object carried by one wire frame, across its choices. */
function readDeltaBlocks(event: unknown, key: string): Record<string, unknown>[] {
  const envelope = asRecord(event);
  const choices = envelope?.['choices'];
  if (!Array.isArray(choices)) return [];
  const blocks: Record<string, unknown>[] = [];
  for (const choice of choices) {
    const block = asRecord(asRecord(asRecord(choice)?.['delta'])?.[key]);
    if (block) blocks.push(block);
  }
  return blocks;
}

/**
 * Accumulates the pages one turn cited, in the order they were first seen.
 *
 * Deduplicated by URL because a provider can ground several times over the same
 * page within a turn, and a citation list that repeats a source reads as
 * padding. A page keeps the number the turn's ledger gave it on the wire, which
 * is the number the model cited it by; the order frames arrive in is not.
 */
export class AssistantTurnSourceCollector {
  private readonly byId = new Map<string, PersistedTurnSource>();
  private readonly citationsById = new Map<string, PersistedTurnCitation>();
  private readonly filesById = new Map<string, PersistedTurnGeneratedFile>();
  private codeExecution: PersistedTurnCodeExecution | undefined;
  private readonly citationOffsets = new CitationOffsetRecorder();
  /** The answer text as the wire carried it, which the citation offsets count in. */
  private wireText = '';
  private readonly now: () => Date;

  constructor(options: { now?: () => Date } = {}) {
    this.now = options.now ?? (() => new Date());
  }

  ingestWireBytes(value: Uint8Array): void {
    for (const rawLine of new TextDecoder().decode(value).split('\n')) {
      const line = rawLine.trim();
      if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
      try {
        this.ingestWireEvent(JSON.parse(line.slice(6)));
      } catch {
        /* a non-JSON SSE line carries no sources */
      }
    }
  }

  ingestWireEvent(event: unknown): void {
    this.ingestCitationOffsets(event);
    this.ingestCitation(event);
    this.ingestCodeExecution(event);
    this.ingestGeneratedFiles(event);
    for (const result of readSearchResultContent(event)) {
      if (result['type'] !== WEB_SEARCH_RESULT_TYPE) continue;
      const url = readString(result, 'url');
      if (!url) continue;
      const id = searchCitationId({ url });
      const position = readPosition(result);
      const known = this.byId.get(id);
      if (known) {
        if (known.position === undefined && position !== undefined) {
          this.byId.set(id, { ...known, position });
        }
        continue;
      }
      // Numbered sources are bounded by the server's own ledger; only a
      // provider's unnumbered list needs this floor.
      if (position === undefined && this.byId.size >= MAX_PERSISTED_TURN_SOURCES) continue;
      const source = {
        url,
        title: readString(result, 'title') || url,
        snippet: displaySourceSnippet(result['encrypted_content']).slice(0, MAX_SNIPPET_CHARS),
      };
      this.byId.set(id, {
        ...source,
        ...readIdentity(result, source, this.now().toISOString()),
        ...(position !== undefined ? { position } : {}),
      });
    }
  }

  /**
   * Where each citation arrived in the answer. A provider sends a citation just
   * before the text it supports, so the text seen so far is where that text
   * starts, and a `[n]` the model writes after it can be resolved to this page
   * rather than to whatever sits n-th in a list.
   */
  private ingestCitationOffsets(event: unknown): void {
    const choices = asRecord(event)?.['choices'];
    if (!Array.isArray(choices)) return;
    for (const choice of choices) {
      const delta = asRecord(asRecord(choice)?.['delta']);
      if (!delta) continue;
      const citation = asRecord(delta[CITATION_DELTA_KEY]);
      const url = citation ? readString(citation, 'url') : '';
      if (url) this.citationOffsets.record(this.wireText.length, url);
      const content = delta['content'];
      if (typeof content === 'string') this.wireText += content;
    }
  }

  /**
   * The pages the model actually cited are a different list from the pages the
   * provider searched, and on a native-search turn they only partly overlap.
   * Both are collected so a reloaded answer's `[n]` markers point at outlets
   * the row recorded.
   */
  private ingestCitation(event: unknown): void {
    if (this.citationsById.size >= MAX_PERSISTED_TURN_SOURCES) return;
    const envelope = asRecord(event);
    const choices = envelope?.['choices'];
    if (!Array.isArray(choices)) return;
    for (const choice of choices) {
      const citation = asRecord(asRecord(choice)?.['delta'])?.[CITATION_DELTA_KEY];
      const record = asRecord(citation);
      if (!record) continue;
      const url = readString(record, 'url');
      const title = readString(record, 'title');
      if (!url || !title) continue;
      const id = searchCitationId({ url });
      if (this.citationsById.has(id)) continue;
      this.citationsById.set(id, {
        type: URL_CITATION_TYPE,
        url,
        title,
        ...readIdentity(record, { url, title, snippet: '' }, this.now().toISOString()),
      });
      if (this.citationsById.size >= MAX_PERSISTED_TURN_SOURCES) return;
    }
  }

  /**
   * What the sandbox printed. Last frame wins, which is the client's own rule:
   * a turn that runs code twice shows the second run's output.
   *
   * A frame whose content is the error type, or an array of output file
   * references rather than an output record, carries no stdout to render, and
   * recording an empty result for it would persist a blank result panel over a
   * turn that had none.
   */
  private ingestCodeExecution(event: unknown): void {
    for (const block of readDeltaBlocks(event, CODE_RESULT_DELTA_KEY)) {
      const content = asRecord(block['content']);
      if (!content || content['type'] === CODE_RESULT_ERROR_TYPE) continue;
      const stdout = readString(content, 'stdout');
      const stderr = readString(content, 'stderr');
      const returnCode = content['return_code'];
      if (!stdout && !stderr && typeof returnCode !== 'number') continue;
      this.codeExecution = {
        stdout: stdout.slice(0, MAX_PERSISTED_CODE_OUTPUT_CHARS),
        stderr: stderr.slice(0, MAX_PERSISTED_CODE_OUTPUT_CHARS),
        returnCode: typeof returnCode === 'number' ? returnCode : 0,
      };
    }
  }

  /**
   * Replayed descriptors update the same resource ID. Distinct resources may
   * share a filename, so names cannot identify a saved output.
   */
  private ingestGeneratedFiles(event: unknown): void {
    for (const block of readDeltaBlocks(event, GENERATED_FILES_DELTA_KEY)) {
      this.ingestGeneratedFileWires(parseGeneratedFilesDelta(block));
    }
  }

  ingestGeneratedFileWires(files: readonly GeneratedFileWire[]): void {
    for (const file of files) {
      if (
        !this.filesById.has(file.id) &&
        this.filesById.size >= MAX_PERSISTED_TURN_GENERATED_FILES
      ) {
        continue;
      }
      this.filesById.set(file.id, {
        id: file.id,
        fileName: file.file_name,
        mimeType: file.mime_type,
        uri: file.uri,
        byteCount: file.byte_count,
        kind: file.kind,
        ...(file.checksum_sha256 ? { checksumSha256: file.checksum_sha256 } : {}),
        ...(file.render_identity ? { renderIdentity: file.render_identity } : {}),
        surface: file.surface,
        previewable: file.previewable,
      });
    }
  }

  /**
   * The collected sources, or undefined when the turn cited none. Given the
   * answer, the sources it cites come first, so the stored bound cuts the
   * uncited ones; without it they are kept in number order.
   */
  snapshot(answerText = ''): readonly PersistedTurnSource[] | undefined {
    if (this.byId.size === 0) return undefined;
    return citedSourcesFirst(answerText, [...this.byId.values()]).slice(
      0,
      MAX_PERSISTED_TURN_SOURCES,
    );
  }

  /**
   * The citation offsets bound to `answerText`, or undefined when the turn cited
   * nothing or the answer stored is not the text the wire carried (a continued
   * answer, say), since offsets into other text would name the wrong claims.
   */
  citationOffsetSnapshot(answerText: string): CitationOffsets | undefined {
    return answerText === this.wireText ? this.citationOffsets.snapshot(answerText) : undefined;
  }

  /** The cited pages in marker order, or undefined when the turn cited none. */
  citationSnapshot(): readonly PersistedTurnCitation[] | undefined {
    return this.citationsById.size > 0 ? [...this.citationsById.values()] : undefined;
  }

  /** The last code-execution output, or undefined when the turn ran none. */
  codeExecutionSnapshot(): PersistedTurnCodeExecution | undefined {
    return this.codeExecution;
  }

  /** The files the turn attached, or undefined when it attached none. */
  generatedFilesSnapshot(): readonly PersistedTurnGeneratedFile[] | undefined {
    return this.filesById.size > 0 ? [...this.filesById.values()] : undefined;
  }
}

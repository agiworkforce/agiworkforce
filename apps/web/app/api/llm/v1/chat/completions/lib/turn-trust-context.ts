// The turn's trust state, for the injection check: whether outside content or
// an event is in the run, and which addresses the person showed it. This module
// is its one owner; request processing, the tool loop and the checkpoint read
// and write it here. Pure apart from the write-through noted on `createTurnTrust`.

import { z } from 'zod';
import {
  DOM_SUMMARY_HEADING,
  isBrowserDomObservationText,
} from '@agiworkforce/client-runtime/observation-history';
import { DEVICE_SCREENSHOT_MESSAGE_PREFIX } from '@agiworkforce/cloud-contracts';
import { carriesReplayedOutsideContent } from '@agiworkforce/unified-chat/tool-history-replay';
import type { ProcessedRequest } from './request-processor';
import { messageCarriesSummarizedUntrustedHistory } from './summarized-history';
import {
  collectContextUrls,
  normalizeContextUrl,
  toolResultCarriesUntrustedContent,
  untrustedToolContentInContext,
} from './tool-call-gate';
import { toolFetchesUrl } from './tool-metadata';

/**
 * The fields read here, which the processed message and the request's own wire
 * message both carry, so request processing can ask before it builds the turn.
 */
interface TurnMessage {
  role?: string;
  content?: unknown;
  multimodal_content?: unknown[] | undefined;
  tool_calls?: unknown;
}

/** Names of the calls already in the transcript; a call without an id or name never ran. */
export function priorToolCallNames(messages: readonly TurnMessage[]): string[] {
  const names: string[] = [];
  for (const message of messages) {
    if (!Array.isArray(message.tool_calls)) continue;
    for (const call of message.tool_calls as unknown[]) {
      if (!call || typeof call !== 'object') continue;
      const { id, function: fn } = call as { id?: unknown; function?: unknown };
      if (typeof id !== 'string' || id === '' || !fn || typeof fn !== 'object') continue;
      const name = (fn as { name?: unknown }).name;
      if (typeof name === 'string' && name !== '') names.push(name);
    }
  }
  return names;
}

/**
 * An attachment reaches the loop in `multimodal_content`, never in `content`.
 *
 * The original check looked only at `content`, which `buildLlmRequest` has
 * already normalised: array content is MOVED into `multimodal_content` and
 * `content` is left a string. So the leg that was supposed to notice
 * attachments could not fire, and an uploaded document, image or file did not
 * count as private context for the trifecta gate. Both shapes are read here,
 * because the wire type still permits either.
 */
export function hasNonTextPart(message: TurnMessage): boolean {
  const parts: unknown[] = Array.isArray(message.content)
    ? (message.content as unknown[])
    : (message.multimodal_content ?? []);
  return parts.some((part) => (part as { type?: string })?.type !== 'text');
}

export function hasUntrustedContext(
  processed: Pick<ProcessedRequest, 'untrustedContextPresent'>,
  messages: readonly TurnMessage[],
): boolean {
  return (
    processed.untrustedContextPresent === true ||
    messages.some(
      (message) =>
        hasNonTextPart(message) ||
        messageCarriesSummarizedUntrustedHistory(message.content) ||
        carriesReplayedOutsideContent(message.content) ||
        carriesReplayedOutsideContent(message.multimodal_content),
    ) ||
    untrustedToolContentInContext(priorToolCallNames(messages))
  );
}

const MAX_SHOWN_URLS = 512;
const MAX_SHOWN_URL_CHARS = 4_096;

const SnapshotUrlsSchema = z.array(z.string().min(1).max(MAX_SHOWN_URL_CHARS)).max(MAX_SHOWN_URLS);

/**
 * What a paused turn hands its resume: the only carrier of the turn's trust
 * state. `shownUrls` are the addresses the person wrote or approved, which
 * clear their whole site; `searchUrls` are search-result links, which clear
 * only themselves. A snapshot that loses `searchUrls` on the way only asks more.
 */
const MAX_SKILL_ATTEMPT_CONNECTORS = 64;
const SkillAttemptsSchema = z
  .record(
    z.string().min(1).max(200),
    z.object({ load: z.number().int().min(0), read: z.number().int().min(0) }),
  )
  .refine((value) => Object.keys(value).length <= MAX_SKILL_ATTEMPT_CONNECTORS);

/**
 * Where the one page repair of a turn stands. It decides who pays for a step, so it is state and
 * never read from the thread: a person can type the words the repair is asked for with. `joined`
 * is a repair that also answers what a person or a tool added: how it ends is how the turn ends.
 */
const PageRepairStageSchema = z.enum(['due', 'running', 'joined', 'answered']);
export type PageRepairStage = z.infer<typeof PageRepairStageSchema>;

/** Skill loads and reads attempted on each connector this turn. */
export type ServerSkillAttempts = Record<string, { load: number; read: number }>;

export const TurnTrustSnapshotSchema = z.object({
  untrusted: z.boolean(),
  shownUrls: SnapshotUrlsSchema,
  searchUrls: SnapshotUrlsSchema.optional(),
  /**
   * `TurnTrust.untrustedBeyondPages`, saved by a turn whose page fetch stands
   * in for the provider's. Missing on an untrusted snapshot, it reads as true.
   */
  untrustedBeyondPages: z.boolean().optional(),
  /**
   * Carried here because context compaction can drop a turn's earlier steps
   * before a steer message, and a count read from the transcript would fall.
   */
  serverSkillAttempts: SkillAttemptsSchema.optional(),
  pageRepair: PageRepairStageSchema.optional(),
});

export type TurnTrustSnapshot = z.infer<typeof TurnTrustSnapshotSchema>;

function normalizedUrls(urls: readonly string[]): string[] {
  return urls.flatMap((url) => {
    const normalized = normalizeContextUrl(url);
    return normalized ? [normalized] : [];
  });
}

/** A saved snapshot, or null when it is missing or malformed, which a resume reads as no shown URLs. */
export function parseTurnTrustSnapshot(raw: unknown): TurnTrustSnapshot | null {
  const parsed = TurnTrustSnapshotSchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    untrusted: parsed.data.untrusted,
    shownUrls: normalizedUrls(parsed.data.shownUrls),
    ...(parsed.data.searchUrls ? { searchUrls: normalizedUrls(parsed.data.searchUrls) } : {}),
    ...(parsed.data.untrustedBeyondPages === undefined
      ? {}
      : { untrustedBeyondPages: parsed.data.untrustedBeyondPages }),
    ...(parsed.data.serverSkillAttempts
      ? { serverSkillAttempts: parsed.data.serverSkillAttempts }
      : {}),
    ...(parsed.data.pageRepair ? { pageRepair: parsed.data.pageRepair } : {}),
  };
}

/**
 * Where a processed request carries the snapshot. Typed structurally so the
 * reader and writer below work whether or not `ProcessedRequest` declares the
 * field yet; `untrustedContextPresent` keeps the shape from being a weak type.
 */
export interface TurnTrustCarrier {
  turnTrust?: TurnTrustSnapshot | undefined;
  untrustedContextPresent?: boolean | undefined;
  untrustedEventPresent?: boolean | undefined;
}

export function readTurnTrust(processed: TurnTrustCarrier): TurnTrustSnapshot | undefined {
  return processed.turnTrust;
}

export function storeTurnTrust(processed: TurnTrustCarrier, snapshot: TurnTrustSnapshot): void {
  processed.turnTrust = snapshot;
  if (snapshot.untrusted) processed.untrustedContextPresent = true;
}

const TRIGGERING_EVENT_BLOCK = /<triggering_event>[\s\S]*?(?:<\/triggering_event>|$)/gi;
// What `fenceUntrustedContent` writes: an opening tag, its sentinel comment
// line, the fenced text and the closing tag.
const FENCED_BLOCK = /<([a-z][\w-]*)>\n<!--[^\n]*-->\n[\s\S]*?(?:<\/\1>|$)/gi;

function messageTexts(message: TurnMessage): string[] {
  const texts: string[] = [];
  if (typeof message.content === 'string') texts.push(message.content);
  const parts: unknown[] = Array.isArray(message.content)
    ? (message.content as unknown[])
    : (message.multimodal_content ?? []);
  for (const part of parts) {
    const { type, text } = part as { type?: string; text?: unknown };
    if (type === 'text' && typeof text === 'string') texts.push(text);
  }
  return texts;
}

// A site the person names without a scheme ("open example.com"). Read only
// from the person's own text, as `https://<host>/` and, where they wrote a path
// or query after it, as that address too. `collectContextUrls` trims its end.
const BARE_ADDRESS =
  /(?<![\p{L}\p{N}_@./:-])((?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63})(?![\p{L}\p{N}_-]|\.[\p{L}\p{N}])([/?][^\s<>"'`]*)?/gu;

function bareAddressUrls(text: string): string[] {
  return [...text.matchAll(BARE_ADDRESS)].flatMap(([, host, rest]) => {
    const site = `https://${host!.toLowerCase()}`;
    return rest ? [`${site}/`, `${site}${rest}`] : [`${site}/`];
  });
}

function isCallerObservation(text: string): boolean {
  return (
    text.startsWith(DEVICE_SCREENSHOT_MESSAGE_PREFIX) ||
    (text.includes(DOM_SUMMARY_HEADING) && isBrowserDomObservationText(text))
  );
}

/**
 * The addresses the person wrote in their own messages. Tool results, the
 * assistant's text, a trigger's event block, fenced outside text and a
 * caller's page or screen observations are never read, because a URL any of
 * those carry was written by someone else.
 */
export function capturePersonShownUrls(messages: readonly TurnMessage[]): string[] {
  const texts: string[] = [];
  for (const message of messages) {
    if (message.role !== 'user') continue;
    for (const text of messageTexts(message)) {
      if (isCallerObservation(text)) continue;
      const own = text.replace(TRIGGERING_EVENT_BLOCK, ' ').replace(FENCED_BLOCK, ' ');
      texts.push(own, ...bareAddressUrls(own));
    }
  }
  return [...collectContextUrls(texts)].slice(0, MAX_SHOWN_URLS);
}

/** The snapshot a fresh turn starts from, captured from the request as the person sent it. */
export function captureTurnTrust(input: {
  messages: readonly TurnMessage[];
  untrustedContextPresent?: boolean | undefined;
}): TurnTrustSnapshot {
  return {
    untrusted:
      input.untrustedContextPresent === true ||
      hasUntrustedContext({ untrustedContextPresent: false }, input.messages),
    shownUrls: capturePersonShownUrls(input.messages),
  };
}

/** The parts of a provider stream line that report a hosted search or page fetch. */
export interface ProviderTrustLine {
  searchActivity?: boolean | undefined;
  serverToolStart?: unknown;
  serverToolResults?: readonly { sources: readonly { url: string }[] }[] | undefined;
  serverFetchSources?: readonly { url: string }[] | undefined;
}

/** A provider-run search or fetch: its result is in the model's context before any of our gates see it. */
export function providerLineCarriesOutsideContent(line: ProviderTrustLine): boolean {
  return (
    line.searchActivity === true ||
    line.serverToolStart !== undefined ||
    (line.serverToolResults?.length ?? 0) > 0 ||
    (line.serverFetchSources?.length ?? 0) > 0
  );
}

export interface TurnTrust {
  /** Outside content is in the run: the U leg. */
  readonly untrusted: boolean;
  /**
   * Some of it is more than pages this run opened and what a provider-run
   * search or fetch returned: a connector, a file, an earlier turn.
   */
  readonly untrustedBeyondPages: boolean;
  /** An outside system's event started the run. */
  readonly event: boolean;
  /** What the person wrote or approved: the gate's `siteClearingUrls`. */
  readonly shownUrls: ReadonlySet<string>;
  /** Those and the search-result links: the gate's `knownUrls`, matched exactly. */
  readonly knownUrls: ReadonlySet<string>;
  noteToolResult(
    qualifiedName: string,
    result: { isError: boolean; untrustedContent?: boolean },
  ): void;
  /** A provider-run search or fetch: its result is in the model's context before any of our gates see it. */
  noteProviderLine(line: ProviderTrustLine): void;
  /** A provider step read back from a journal said it ran a search or fetch; its lines were not kept. */
  noteJournaledProviderContent(): void;
  noteCallerObservation(): void;
  /** Links from a structured search result list, never from result text. */
  noteSearchSources(sources: Iterable<{ url: string }>): void;
  /** An address the person approved the run to open. */
  noteApprovedAddress(url: unknown): void;
  /** The skill attempts this turn has made on each connector, restored ones included. */
  serverSkillAttempts(): ServerSkillAttempts;
  noteServerSkillAttempts(connectorId: string, counts: { load: number; read: number }): void;
  /** The turn's page repair; undefined while none was asked for. */
  readonly pageRepair: PageRepairStage | undefined;
  notePageRepair(stage: PageRepairStage): void;
  snapshot(): TurnTrustSnapshot;
}

/**
 * The live trust state of one run of the tool loop. A snapshot on the request
 * (a resume restored it) wins; a resumed turn without one shows no URLs, so
 * every unshown address asks; a fresh turn captures the person's own messages.
 * Outside content noted during the run also sets
 * `processed.untrustedContextPresent`, which every checkpoint writer already
 * saves: a provider-run search leaves no tool call a resume could read it from.
 */
export function createTurnTrust(
  processed: TurnTrustCarrier & Pick<ProcessedRequest, 'chatRequest'>,
  messages: readonly TurnMessage[],
  options: { continuesTurn: boolean; replacesProviderFetch?: boolean },
): TurnTrust {
  const restored = readTurnTrust(processed);
  let untrusted = restored?.untrusted === true || hasUntrustedContext(processed, messages);
  let untrustedBeyondPages = untrusted && restored?.untrustedBeyondPages !== false;
  const shownUrls = new Set<string>(
    restored
      ? restored.shownUrls
      : options.continuesTurn
        ? []
        : capturePersonShownUrls(processed.chatRequest?.messages ?? messages),
  );
  const searchUrls = new Set<string>(restored?.searchUrls ?? []);
  const skillAttempts: ServerSkillAttempts = { ...(restored?.serverSkillAttempts ?? {}) };
  const knownUrls = new Set<string>([...shownUrls, ...searchUrls]);
  const event = processed.untrustedEventPresent === true;
  let pageRepair = restored?.pageRepair;

  function markUntrusted(): void {
    untrusted = true;
    processed.untrustedContextPresent = true;
  }

  function addUrl(into: Set<string>, raw: unknown): void {
    if (into.size >= MAX_SHOWN_URLS) return;
    const normalized = normalizeContextUrl(raw);
    if (!normalized || normalized.length > MAX_SHOWN_URL_CHARS) return;
    into.add(normalized);
    knownUrls.add(normalized);
  }

  return {
    get untrusted() {
      return untrusted;
    },
    get untrustedBeyondPages() {
      return untrustedBeyondPages;
    },
    event,
    shownUrls,
    knownUrls,
    noteToolResult(qualifiedName, result) {
      if (!toolResultCarriesUntrustedContent(qualifiedName, result)) return;
      markUntrusted();
      if (!toolFetchesUrl(qualifiedName)) untrustedBeyondPages = true;
    },
    noteProviderLine(line) {
      if (providerLineCarriesOutsideContent(line)) markUntrusted();
      for (const result of line.serverToolResults ?? []) {
        for (const source of result.sources) addUrl(searchUrls, source.url);
      }
    },
    noteJournaledProviderContent() {
      markUntrusted();
    },
    noteCallerObservation() {
      markUntrusted();
      untrustedBeyondPages = true;
    },
    noteSearchSources(sources) {
      for (const source of sources) addUrl(searchUrls, source.url);
    },
    noteApprovedAddress(url) {
      addUrl(shownUrls, url);
    },
    serverSkillAttempts() {
      return { ...skillAttempts };
    },
    noteServerSkillAttempts(connectorId, counts) {
      if (
        !(connectorId in skillAttempts) &&
        Object.keys(skillAttempts).length >= MAX_SKILL_ATTEMPT_CONNECTORS
      ) {
        return;
      }
      skillAttempts[connectorId] = { load: counts.load, read: counts.read };
    },
    get pageRepair() {
      return pageRepair;
    },
    notePageRepair(stage) {
      pageRepair = stage;
    },
    snapshot() {
      return {
        untrusted,
        shownUrls: [...shownUrls],
        ...(searchUrls.size > 0 ? { searchUrls: [...searchUrls] } : {}),
        ...(options.replacesProviderFetch ? { untrustedBeyondPages } : {}),
        ...(Object.keys(skillAttempts).length > 0
          ? { serverSkillAttempts: { ...skillAttempts } }
          : {}),
        ...(pageRepair ? { pageRepair } : {}),
      };
    },
  };
}

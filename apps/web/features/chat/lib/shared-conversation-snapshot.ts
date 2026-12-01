import {
  computeDerivedArtifactId,
  extractCodeBlocks,
  legacyArtifactIdAdoptions,
} from '@agiworkforce/artifacts';
import { readPersistedInteractiveCards } from '@agiworkforce/cloud-contracts';
import {
  INTERACTIVE_CARDS_METADATA_KEY,
  type InteractiveCard,
  type KnownInteractiveCardKind,
} from '@agiworkforce/types';
import type { ArtifactData } from '@features/chat/components/artifacts/ArtifactPreview';
import { splitToolStepNotes } from '@features/chat/utils/tool-step-notes';

type SnapshotArtifactType = ArtifactData['type'];

const SNAPSHOT_ARTIFACT_TYPES: Record<SnapshotArtifactType, true> = {
  html: true,
  react: true,
  svg: true,
  mermaid: true,
  code: true,
  document: true,
  spreadsheet: true,
  table: true,
  csv: true,
  presentation: true,
  email: true,
  chart: true,
  image: true,
};

function isSnapshotArtifactType(value: unknown): value is SnapshotArtifactType {
  return typeof value === 'string' && Object.hasOwn(SNAPSHOT_ARTIFACT_TYPES, value);
}

export interface SnapshotAttachment {
  name: string;
  type?: string;
  mimeType?: string;
}

export interface SnapshotArtifact {
  ordinal: number | null;
  title: string;
  type: SnapshotArtifactType;
  language: string;
  content: string;
}

export interface SnapshotMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments: SnapshotAttachment[];
  artifactDerivation: string | null;
  artifacts: SnapshotArtifact[];
}

export interface SnapshotArtifactSource {
  id: string;
  title: string;
  type: SnapshotArtifactType;
  language: string;
  content: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function snapshotArtifacts(
  conversationId: string,
  messageId: string,
  content: string,
  artifacts: readonly SnapshotArtifactSource[],
): SnapshotArtifact[] {
  const blocks = extractCodeBlocks(content);
  const blockWithId = (id: string) =>
    blocks.find(
      (candidate) => computeDerivedArtifactId(conversationId, messageId, candidate.ordinal) === id,
    );
  let adoptedIds: Map<string, string> | undefined;
  const savedIds = new Set(artifacts.map((artifact) => artifact.id));
  return artifacts.flatMap((artifact) => {
    if (artifact.content.trim().startsWith('/api/files/')) return [];
    let block = blockWithId(artifact.id);
    if (!block) {
      adoptedIds ??= new Map(
        legacyArtifactIdAdoptions(content, { conversationId, messageId }).map(
          ({ id, legacyId }) => [legacyId, id],
        ),
      );
      const adoptedId = adoptedIds.get(artifact.id);
      if (adoptedId && savedIds.has(adoptedId)) return [];
      if (adoptedId) block = blockWithId(adoptedId);
    }
    if (block && block.content === artifact.content.trim()) return [];
    return [
      {
        ordinal: block ? block.ordinal : null,
        title: artifact.title,
        type: artifact.type,
        language: artifact.language,
        content: artifact.content,
      },
    ];
  });
}

function readAttachments(value: unknown): SnapshotAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry['name'] !== 'string' || !entry['name'].trim()) return [];
    return [
      {
        name: entry['name'].trim(),
        ...(typeof entry['type'] === 'string' ? { type: entry['type'] } : {}),
        ...(typeof entry['mimeType'] === 'string' ? { mimeType: entry['mimeType'] } : {}),
      },
    ];
  });
}

function readArtifacts(value: unknown): SnapshotArtifact[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const { content, title, type, language, ordinal } = entry;
    if (typeof content !== 'string' || typeof title !== 'string' || !isSnapshotArtifactType(type)) {
      return [];
    }
    return [
      {
        ordinal:
          typeof ordinal === 'number' && Number.isInteger(ordinal) && ordinal >= 0 ? ordinal : null,
        title,
        type,
        language: typeof language === 'string' ? language : type,
        content,
      },
    ];
  });
}

export function withoutSystemMessages<T extends { role?: unknown }>(messages: readonly T[]): T[] {
  return messages.filter((message) => message.role !== 'system');
}

export function readSnapshotMessages(raw: unknown, maxContentChars: number): SnapshotMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!isRecord(item)) return [];
    const { role, content } = item;
    if (role !== 'user' && role !== 'assistant') return [];
    if (typeof content !== 'string') return [];
    const trimmed = content.trim().slice(0, maxContentChars);
    if (!trimmed) return [];
    const derivation = item['artifact_derivation'];
    return [
      {
        role,
        content: trimmed,
        attachments: readAttachments(item['attachments']),
        artifactDerivation: typeof derivation === 'string' ? derivation : null,
        artifacts: role === 'assistant' ? readArtifacts(item['artifacts']) : [],
      },
    ];
  });
}

/** Snapshot field holding the cards a share page draws with the chat's own components. */
export const SHARED_CARDS_FIELD = 'interactive_cards';
/** Snapshot field holding the headline and text of every other card. */
export const SHARED_CARD_SUMMARIES_FIELD = 'card_summaries';

/**
 * Kinds a share page draws with the chat's own card. Each one renders from its
 * stored body alone: no request needs the owner's session and no control acts
 * on the viewer's behalf (an answer-ui send stays disabled without the chat's
 * runtime). The rest need the owner's session for photos, tiles, charts or
 * files, carry buy links, or hold a reply the owner gave, so a share shows only
 * the card's own headline and text.
 */
const SHARE_RENDERED_CARD_KINDS: ReadonlySet<string> = new Set<KnownInteractiveCardKind>([
  'answer-ui.v1',
  'quiz.v1',
  'translation.v1',
  'web-images.v1',
]);

/** A connector app's card shows the owner's connected account, so it is never shared. */
const SHARE_WITHHELD_CARD_KINDS: ReadonlySet<string> = new Set<KnownInteractiveCardKind>([
  'mcp-app.v1',
]);

/**
 * A card that points at a private file would publish the file's id, and the
 * link would not open for anyone else, so it is shared as its summary.
 */
const PRIVATE_FILE_PATH = '/api/files/';

function referencesPrivateFile(card: InteractiveCard): boolean {
  return JSON.stringify(card.recognized ? card.body : null).includes(PRIVATE_FILE_PATH);
}

export interface SharedCardSummary {
  cardId: string;
  kind: string;
  headline: string;
  text: string;
}

export interface SharedMessageCards {
  cards: InteractiveCard[];
  summaries: SharedCardSummary[];
}

function sharedCardsFrom(cards: readonly InteractiveCard[]): SharedMessageCards {
  const rendered: InteractiveCard[] = [];
  const summaries: SharedCardSummary[] = [];
  for (const card of cards) {
    if (SHARE_WITHHELD_CARD_KINDS.has(card.kind)) continue;
    if (
      card.recognized &&
      SHARE_RENDERED_CARD_KINDS.has(card.kind) &&
      !referencesPrivateFile(card)
    ) {
      const { interaction: _interaction, ...shared } = card;
      rendered.push(shared as InteractiveCard);
      continue;
    }
    const headline = card.fallback.headline.trim();
    const text = card.fallback.text.trim();
    if (headline || text) summaries.push({ cardId: card.cardId, kind: card.kind, headline, text });
  }
  return { cards: rendered, summaries };
}

/**
 * The cards a stored message carries, as a share snapshot publishes them. Read
 * from the stored row, never from what the client submitted, so a share can
 * show only cards the chat itself produced and re-validated.
 */
export function snapshotInteractiveCards(storedMetadata: unknown): Record<string, unknown> {
  const { cards, summaries } = sharedCardsFrom(readPersistedInteractiveCards(storedMetadata));
  return {
    ...(cards.length > 0 ? { [SHARED_CARDS_FIELD]: cards } : {}),
    ...(summaries.length > 0 ? { [SHARED_CARD_SUMMARIES_FIELD]: summaries } : {}),
  };
}

/**
 * A summary of a Places or itinerary card published before Places content was limited to the
 * place ID carries Google's names and addresses in its text, which a public page may not show.
 */
const PLACE_CARD_KINDS: ReadonlySet<string> = new Set<KnownInteractiveCardKind>([
  'places.v1',
  'itinerary.v1',
]);
export const SHARED_PLACES_NOTICE =
  'Place details from Google Maps are not shown on a shared chat.';

function readCardSummaries(value: unknown): SharedCardSummary[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const { cardId, kind, headline, text } = entry;
    if (
      typeof cardId !== 'string' ||
      typeof kind !== 'string' ||
      typeof headline !== 'string' ||
      typeof text !== 'string' ||
      SHARE_WITHHELD_CARD_KINDS.has(kind)
    ) {
      return [];
    }
    return [
      { cardId, kind, headline, text: PLACE_CARD_KINDS.has(kind) ? SHARED_PLACES_NOTICE : text },
    ];
  });
}

/** The cards a published snapshot message carries, re-validated for the share page. */
export function readSharedMessageCards(message: unknown): SharedMessageCards {
  if (!isRecord(message)) return { cards: [], summaries: [] };
  const rendered = sharedCardsFrom(
    readPersistedInteractiveCards({
      [INTERACTIVE_CARDS_METADATA_KEY]: message[SHARED_CARDS_FIELD],
    }),
  );
  return {
    cards: rendered.cards,
    summaries: [...rendered.summaries, ...readCardSummaries(message[SHARED_CARD_SUMMARIES_FIELD])],
  };
}

function readToolTextOffsets(
  metadata: unknown,
  key: 'toolTextOffsets' | 'providerToolTextOffsets' = 'toolTextOffsets',
): number[] | undefined {
  const raw = isRecord(metadata) ? metadata[key] : undefined;
  if (!Array.isArray(raw)) return undefined;
  const offsets = raw.filter((value): value is number => Number.isInteger(value));
  return offsets.length > 0 ? offsets : undefined;
}

/**
 * The answer a stored turn shows in the chat. What the model wrote before a
 * tool step ("I'll check the forecast…") is folded under the turn's activity
 * there, so a share leaves it out by the same rule rather than presenting it
 * as the answer. Null when the turn has no such note.
 */
export function snapshotAnswerContent(
  storedContent: string,
  storedMetadata: unknown,
): string | null {
  const { notes, answer } = splitToolStepNotes(
    storedContent,
    readToolTextOffsets(storedMetadata),
    readToolTextOffsets(storedMetadata, 'providerToolTextOffsets'),
  );
  return notes.length > 0 && answer.trim() ? answer : null;
}

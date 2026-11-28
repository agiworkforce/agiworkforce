import type { AnswerUiBlock, AnswerUiCardBody } from './answer-ui';

export const TRANSLATION_CARD_KIND = 'translation.v1' as const;
export const TRANSLATION_TOOL_NAME = 'show_translation';

export const TRANSLATION_CARD_LIMITS = {
  languageLength: 60,
  registerLength: 40,
  textLength: 1_500,
  maxTranslations: 8,
} as const;

export interface TranslationCardRow {
  language: string;
  text: string;
  pronunciation?: string;
  register?: string;
}

export interface TranslationCardBody {
  sourceLanguage: string;
  translations: TranslationCardRow[];
}

const LEGACY_SOURCE_RE = /^\*\*([^*\n]+)\*\*\n\n> /;
const LEGACY_PRONUNCIATION_PREFIX = '*Pronunciation:* ';

function legacyRow(blocks: readonly AnswerUiBlock[]): TranslationCardRow | null {
  const copy = blocks.find((block) => block.type === 'copy' && block.id === 'translation');
  if (!copy || copy.type !== 'copy' || !copy.title) return null;
  const pronunciation = blocks.find(
    (block) => block.type === 'text' && block.id === 'pronunciation',
  );
  const pronunciationText =
    pronunciation?.type === 'text' && pronunciation.markdown.startsWith(LEGACY_PRONUNCIATION_PREFIX)
      ? pronunciation.markdown.slice(LEGACY_PRONUNCIATION_PREFIX.length).trim()
      : undefined;
  if (pronunciation && !pronunciationText) return null;
  return {
    language: copy.title,
    text: copy.text,
    ...(pronunciationText ? { pronunciation: pronunciationText } : {}),
    ...(copy.badge ? { register: copy.badge } : {}),
  };
}

/**
 * Translation cards stored before translation.v1 are answer-ui.v1 cards with a
 * fixed block layout; reading them back as rows lets old messages render in
 * the compact layout. Anything that does not match that layout exactly stays
 * an answer UI card.
 */
export function legacyTranslationCardBody(card: {
  kind: string;
  producedBy: { toolName: string };
  body: AnswerUiCardBody;
}): TranslationCardBody | null {
  if (card.kind !== 'answer-ui.v1' || card.producedBy.toolName !== TRANSLATION_TOOL_NAME) {
    return null;
  }
  const { blocks } = card.body;
  const source = blocks.find((block) => block.type === 'text' && block.id === 'source');
  if (source?.type !== 'text') return null;
  const sourceLanguage = LEGACY_SOURCE_RE.exec(source.markdown)?.[1]?.trim();
  if (!sourceLanguage) return null;
  const known = new Set(['source', 'translation', 'pronunciation']);
  if (blocks.some((block) => !known.has(block.id))) return null;
  const row = legacyRow(blocks);
  return row ? { sourceLanguage, translations: [row] } : null;
}

export function translationCardFallbackText(body: TranslationCardBody): string {
  return body.translations
    .map((row) =>
      [`${row.language}: ${row.text}`, ...(row.pronunciation ? [row.pronunciation] : [])].join(
        '\n',
      ),
    )
    .join('\n\n');
}

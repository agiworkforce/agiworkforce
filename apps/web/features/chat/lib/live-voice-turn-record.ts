import type { LiveVoiceSource } from '@agiworkforce/cloud-contracts';
import type { MessageMetadata, MessageToolEntry } from '@shared/stores/web-chat-store';

/**
 * What a spoken turn did besides talking: the backend's written answer, the
 * pages it read and the steps it ran. GPT-Live speaks a paraphrase; the
 * transcript keeps this, as a chat turn keeps its formatted reply.
 */
export interface LiveVoiceTurnWork {
  answer: string | null;
  sources: readonly LiveVoiceSource[];
  searches: number;
  tools: readonly string[];
}

export const LIVE_VOICE_WEB_SEARCH_STEP = 'web_search';

/**
 * session.commentary.append takes at most 500 tokens; at about four characters
 * a token this keeps the note well under it with room for the framing.
 */
const COMMENTARY_ANSWER_MAX_CHARS = 1_400;
const FENCED_CODE = /```[\s\S]*?```/g;
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\([^)]*\)/g;
const CITATION_MARKER = /\s?\[\d{1,3}\]/g;
const MARKDOWN_MARKS = /(^|\s)#{1,6}\s|[*_`>|]/g;
const SENTENCE_END = /[.!?](?=\s|$)/g;

function spokenText(markdown: string): string {
  return markdown
    .replace(FENCED_CODE, ' (the code is on screen) ')
    .replace(MARKDOWN_IMAGE, ' ')
    .replace(MARKDOWN_LINK, '$1')
    .replace(CITATION_MARKER, '')
    .replace(MARKDOWN_MARKS, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function clipAtSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  let cut = -1;
  for (const match of head.matchAll(SENTENCE_END)) cut = (match.index ?? -1) + 1;
  return cut > 0
    ? `${head.slice(0, cut)} The rest is on screen.`
    : `${head}... The rest is on screen.`;
}

/**
 * The note that has GPT-Live say a typed turn's answer aloud. The typed turn
 * ran as an ordinary chat turn, so its written answer is already verified and
 * on screen; the live model paraphrases this rather than answering again.
 */
export function typedReplyCommentary(question: string, answer: string): string | null {
  const spoken = clipAtSentence(spokenText(answer), COMMENTARY_ANSWER_MAX_CHARS);
  if (!spoken) return null;
  const asked = clipAtSentence(spokenText(question), 200);
  return `The user typed: "${asked}". The answer is written on screen. Say it briefly in your own words: ${spoken}`;
}

/** The compact record a voice answer keeps: where it looked and what it ran. */
export function liveVoiceTurnMetadata(
  work: LiveVoiceTurnWork,
  spoken: string,
): Pick<MessageMetadata, 'voiceCaption' | 'citations' | 'tools'> {
  const steps: MessageToolEntry[] = [
    ...(work.searches > 0 || work.sources.length > 0
      ? [
          {
            id: LIVE_VOICE_WEB_SEARCH_STEP,
            name: LIVE_VOICE_WEB_SEARCH_STEP,
            status: 'completed' as const,
          },
        ]
      : []),
    ...work.tools.map((name, index) => ({
      id: `${name}-${index}`,
      name,
      status: 'completed' as const,
    })),
  ];
  return {
    ...(work.answer ? { voiceCaption: spoken } : {}),
    ...(work.sources.length > 0
      ? { citations: work.sources.map((source) => ({ url: source.url, title: source.title })) }
      : {}),
    ...(steps.length > 0 ? { tools: steps } : {}),
  };
}

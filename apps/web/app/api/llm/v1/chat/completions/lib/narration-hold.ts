import type { CollectedProviderLine } from './tool-loop';

export const NARRATION_HOLD_MAX_CHARS = 160;

const PARAGRAPH_BREAK = /\n\s*\n/u;
const BLOCK_START = /^(?:#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>|\||```|~~~|\*\*|__|~~)/u;
const ENDS_AT_WORD_BOUNDARY = /[\s.!?:;,)]$/u;
const LAST_WORD = /\S+$/u;
const SSE_DATA_PREFIX = 'data:';

export interface NarrationDecision {
  readonly emit: readonly CollectedProviderLine[];
  readonly narration?: string;
  readonly live?: string;
  readonly withdrawn?: boolean;
}

export interface NarrationHold {
  accept(entry: CollectedProviderLine): NarrationDecision;
  finish(endsInToolCall: boolean): NarrationDecision;
  release(): NarrationDecision;
  readonly narrated: boolean;
}

interface ParsedLine {
  choices?: Array<{ delta?: Record<string, unknown> } | null>;
}

function parseLine(line: string): ParsedLine | null {
  if (!line.startsWith(SSE_DATA_PREFIX)) return null;
  const data = line.slice(SSE_DATA_PREFIX.length).trim();
  if (!data || data === '[DONE]') return null;
  try {
    const parsed: unknown = JSON.parse(data);
    return parsed && typeof parsed === 'object' ? (parsed as ParsedLine) : null;
  } catch {
    return null;
  }
}

function rawContent(line: string): string {
  const content = parseLine(line)?.choices?.[0]?.delta?.['content'];
  return typeof content === 'string' ? content : '';
}

function withoutContent(entry: CollectedProviderLine): CollectedProviderLine {
  const parsed = parseLine(entry.line);
  const { publicTextDelta: _dropped, ...rest } = entry;
  if (!parsed || !Array.isArray(parsed.choices)) return rest;
  for (const choice of parsed.choices) {
    if (choice?.delta && 'content' in choice.delta) delete choice.delta['content'];
  }
  return { ...rest, line: `${SSE_DATA_PREFIX} ${JSON.stringify(parsed)}\n\n` };
}

function readsAsAnswer(text: string): boolean {
  const lead = text.trimStart();
  return (
    lead.length > NARRATION_HOLD_MAX_CHARS || PARAGRAPH_BREAK.test(lead) || BLOCK_START.test(lead)
  );
}

function completeWords(text: string): string {
  const trimmed = text.trim();
  return ENDS_AT_WORD_BOUNDARY.test(text) ? trimmed : trimmed.replace(LAST_WORD, '').trimEnd();
}

/**
 * A tool the provider runs itself (Anthropic's web fetch) starts with a status
 * line and no search signal, so without this the hold kept the text written
 * before it and let the status line out first, and the text reached the reply
 * as answer once the next paragraph released it.
 */
function startsProviderTool(line: string): boolean {
  const status = parseLine(line)?.choices?.[0]?.delta?.['x_tool_status'];
  return (
    typeof status === 'object' &&
    status !== null &&
    (status as { type?: unknown }).type === 'server_tool_use'
  );
}

function startsTool(entry: CollectedProviderLine): boolean {
  return Boolean(entry.toolCallDelta || entry.serverToolStart) || startsProviderTool(entry.line);
}

export function createNarrationHold(enabled: boolean): NarrationHold {
  let state: 'holding' | 'released' | 'narrated' = enabled ? 'holding' : 'released';
  let held: CollectedProviderLine[] = [];
  let text = '';
  let shownLive = false;

  const releaseHeld = (): NarrationDecision => {
    const emit = held;
    const withdrawn = shownLive;
    held = [];
    text = '';
    shownLive = false;
    state = 'released';
    return withdrawn ? { emit, withdrawn } : { emit };
  };

  const narrate = (extra: readonly CollectedProviderLine[]): NarrationDecision => {
    const narration = text.trim();
    held = [];
    text = '';
    state = 'narrated';
    return narration ? { emit: extra, narration } : { emit: extra };
  };

  return {
    accept(entry) {
      if (state !== 'holding') return { emit: [entry] };
      if (startsTool(entry)) {
        text += entry.publicTextDelta ?? '';
        return narrate([rawContent(entry.line) ? withoutContent(entry) : entry]);
      }
      if (!entry.publicTextDelta && (held.length === 0 || !rawContent(entry.line))) {
        return { emit: [entry] };
      }
      held.push(entry);
      text += entry.publicTextDelta ?? '';
      if (readsAsAnswer(text)) return releaseHeld();
      const live = completeWords(text);
      if (!live) return { emit: [] };
      shownLive = true;
      return { emit: [], live };
    },
    finish(endsInToolCall) {
      if (state !== 'holding') return { emit: [] };
      return endsInToolCall ? narrate([]) : releaseHeld();
    },
    release() {
      return state === 'holding' ? releaseHeld() : { emit: [] };
    },
    get narrated() {
      return state === 'narrated';
    },
  };
}

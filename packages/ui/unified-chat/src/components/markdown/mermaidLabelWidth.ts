import type { MermaidConfig } from 'mermaid';

import { MERMAID_CONFIG, MERMAID_LABEL_FONT_SIZE } from './mermaid-render';

/**
 * Mermaid wraps a label at spaces and, when one word is wider than the wrapping width, cuts that
 * word at a character ("Auto-acknowledgme" / "nt"). The width is one number for the whole
 * diagram, so it has to be at least as wide as the longest word the source can put in a label.
 * Boxes size to their text, so a wider limit only lets multi-word labels run longer; it never
 * pads a box.
 */

/** What mermaid itself treats as a word in a label: anything between spaces and diagram syntax. */
const LABEL_TOKEN = /[^\s[\](){}|"<>]+/gu;
/** Marks and arrows that the source writes between labels, never a label. */
const SYNTAX_ONLY = /^(?:[-=.~]+[xo]?|[*:;,&%]+)$/;
/** Scripts written without spaces break between any two characters, so a long run is not a word. */
const WRAPS_ANYWHERE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
/** Lines that style or link the diagram carry no label text. */
const NON_LABEL_LINE = /^\s*(?:%%|click\b|style\b|linkStyle\b|classDef\b|class\b)/;
/** A token directly before an opening bracket is a node id, which is only drawn if it has no label. */
const OPENS_LABEL = /^[[({>]/;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** An average advance wider than most sans-serif faces draw, for where text cannot be measured. */
const GLYPH_EM = 0.62;
const SLACK_PX = 8;
const MAX_WRAP_PX = 320;

const LABEL_FONT_PX = Number.parseFloat(MERMAID_LABEL_FONT_SIZE);

export type WordMeasure = (word: string) => number;

function estimateWordPx(word: string): number {
  return Math.ceil([...word].length * GLYPH_EM * LABEL_FONT_PX);
}

/**
 * Runs `run` with a measure that sizes a word as the page draws it, in the face and size the
 * diagram uses, by laying it out in an SVG inside `owner`, which inherits the diagram's font. The
 * measure is null where nothing can be laid out, such as a renderer with no layout, and the
 * caller estimates instead. The SVG is removed when `run` returns.
 */
export function withMeasureIn<T>(owner: Element, run: (measure: WordMeasure | null) => T): T {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  const text = document.createElementNS(SVG_NAMESPACE, 'text');
  text.setAttribute('font-size', MERMAID_LABEL_FONT_SIZE);
  svg.append(text);
  svg.setAttribute('aria-hidden', 'true');
  owner.append(svg);
  try {
    const probe = text as unknown as { getComputedTextLength?: () => number };
    if (typeof probe.getComputedTextLength !== 'function') return run(null);
    return run((word) => {
      text.textContent = word;
      const length = probe.getComputedTextLength?.() ?? 0;
      return Number.isFinite(length) && length > 0 ? length : estimateWordPx(word);
    });
  } finally {
    svg.remove();
  }
}

/** Every distinct word the source draws in a label, in the order written. */
export function labelWords(source: string): string[] {
  const lines = source.split('\n').filter((line) => !NON_LABEL_LINE.test(line));
  const withLabel = new Set<string>();
  const words = new Set<string>();
  for (const line of lines) {
    for (const match of line.matchAll(LABEL_TOKEN)) {
      if (OPENS_LABEL.test(line.slice(match.index + match[0].length))) withLabel.add(match[0]);
    }
  }
  for (const line of lines) {
    for (const match of line.matchAll(LABEL_TOKEN)) {
      const word = match[0];
      if (SYNTAX_ONLY.test(word) || withLabel.has(word) || WRAPS_ANYWHERE.test(word)) continue;
      words.add(word);
    }
  }
  return [...words];
}

/** The width of the widest word a label can hold, measured when a measure is given. */
export function longestLabelWordPx(source: string, measure?: WordMeasure | null): number {
  let longest = 0;
  for (const word of labelWords(source)) {
    longest = Math.max(longest, measure ? measure(word) : estimateWordPx(word));
  }
  return Math.ceil(longest);
}

export function labelWrapWidth(
  source: string,
  baseWidth: number,
  measure?: WordMeasure | null,
): number {
  const needed = longestLabelWordPx(source, measure) + SLACK_PX;
  return Math.min(MAX_WRAP_PX, Math.max(baseWidth, needed));
}

/** The shared diagram config with its wrapping widths lifted, if the source needs it, to fit its longest word. */
export function mermaidConfigFor(source: string, measure?: WordMeasure | null): MermaidConfig {
  const flowchartWidth = MERMAID_CONFIG.flowchart?.wrappingWidth ?? 140;
  const mindmapWidth = MERMAID_CONFIG.mindmap?.maxNodeWidth ?? 104;
  return {
    ...MERMAID_CONFIG,
    flowchart: {
      ...MERMAID_CONFIG.flowchart,
      wrappingWidth: labelWrapWidth(source, flowchartWidth, measure),
    },
    mindmap: {
      ...MERMAID_CONFIG.mindmap,
      maxNodeWidth: labelWrapWidth(source, mindmapWidth, measure),
    },
  };
}

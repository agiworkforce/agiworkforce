import { createContext, useContext } from 'react';
import { listEditableAssistantFences } from './assistantFenceEdits';
import { WRITING_KIND_LANGUAGES } from './richBlocks';

export interface WritingLineage {
  versions: readonly string[];
  index: number;
}

export type WritingLineageMap = ReadonlyMap<string, WritingLineage>;

export interface WritingChange {
  changedParagraphs: number;
  totalParagraphs: number;
  wordsBefore: number;
  wordsAfter: number;
}

export interface WritingTurn {
  role: string;
  content: string;
}

interface WritingFence {
  language: string;
  source: string;
}

interface WritingChain {
  versions: string[];
  language: string;
  assistantTurn: number;
}

const REVISION_MIN_SIMILARITY = 0.4;
const REVISION_REQUEST =
  /\b(?:shorten|shorter|longer|punchier|tighter|simpler|rewrite|rephrase|reword|revise|redo|edit|change|tweak|tighten|trim|condense|expand|improve|polish|update|make\s+(?:it|that|this|them|these|those))\b/i;
const FENCE_CACHE_LIMIT = 256;
const WORD_PATTERN = /[\p{L}\p{N}']+/gu;
const PARAGRAPH_BREAK = /\n[^\S\n]*\n+/;

const fenceCache = new Map<string, readonly WritingFence[]>();

export const WritingLineageContext = createContext<WritingLineageMap | null>(null);

export function writingSourceKey(source: string): string {
  return source.trim();
}

function words(text: string): string[] {
  return text.toLowerCase().match(WORD_PATTERN) ?? [];
}

function similarity(a: string, b: string): number {
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

export function isWritingRevisionRequest(message: string): boolean {
  return REVISION_REQUEST.test(message);
}

function writingFences(content: string): readonly WritingFence[] {
  const cached = fenceCache.get(content);
  if (cached) return cached;
  const fences = listEditableAssistantFences(content)
    .filter((fence) => WRITING_KIND_LANGUAGES.has(fence.language))
    .map((fence) => ({ language: fence.language, source: writingSourceKey(fence.source) }))
    .filter((fence) => fence.source !== '');
  if (fenceCache.size >= FENCE_CACHE_LIMIT) {
    const oldest = fenceCache.keys().next().value;
    if (oldest !== undefined) fenceCache.delete(oldest);
  }
  fenceCache.set(content, fences);
  return fences;
}

export function buildWritingLineageFromTurns(turns: readonly WritingTurn[]): WritingLineageMap {
  const chains: WritingChain[] = [];
  let assistantTurn = -1;
  let revisionAsked = false;
  turns.forEach((turn) => {
    if (turn.role === 'user') {
      revisionAsked = isWritingRevisionRequest(turn.content);
      return;
    }
    if (turn.role !== 'assistant') return;
    assistantTurn += 1;
    const asked = revisionAsked;
    revisionAsked = false;
    const claimed = new Set<WritingChain>();
    for (const { language, source } of writingFences(turn.content)) {
      let best: WritingChain | null = null;
      let bestScore = REVISION_MIN_SIMILARITY;
      let directFollow = false;
      for (const chain of chains) {
        if (claimed.has(chain)) continue;
        const score = similarity(chain.versions[chain.versions.length - 1] ?? '', source);
        const follows =
          asked && chain.language === language && chain.assistantTurn === assistantTurn - 1;
        if (follows && (!directFollow || score > bestScore)) {
          best = chain;
          bestScore = score;
          directFollow = true;
        } else if (!directFollow && score >= bestScore) {
          best = chain;
          bestScore = score;
        }
      }
      if (best) {
        claimed.add(best);
        if (best.versions[best.versions.length - 1] !== source) best.versions.push(source);
        best.language = language;
        best.assistantTurn = assistantTurn;
      } else {
        const chain = { versions: [source], language, assistantTurn };
        claimed.add(chain);
        chains.push(chain);
      }
    }
  });
  const lineage = new Map<string, WritingLineage>();
  for (const { versions } of chains) {
    if (versions.length < 2) continue;
    versions.forEach((version, index) => lineage.set(version, { versions, index }));
  }
  return lineage;
}

export function buildWritingLineage(contents: readonly string[]): WritingLineageMap {
  return buildWritingLineageFromTurns(contents.map((content) => ({ role: 'assistant', content })));
}

export function useWritingLineage(source: string): WritingLineage | null {
  const lineage = useContext(WritingLineageContext);
  return lineage?.get(writingSourceKey(source)) ?? null;
}

function paragraphs(text: string): string[] {
  return text
    .split(PARAGRAPH_BREAK)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}

export function summarizeWritingChange(previous: string, next: string): WritingChange {
  const before = new Set(paragraphs(previous));
  const after = paragraphs(next);
  return {
    changedParagraphs: after.filter((paragraph) => !before.has(paragraph)).length,
    totalParagraphs: after.length,
    wordsBefore: words(previous).length,
    wordsAfter: words(next).length,
  };
}

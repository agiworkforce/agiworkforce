import React, { useMemo, useRef } from 'react';

import { StreamAnnouncer } from './StreamAnnouncer';
import { MarkdownContent } from './MarkdownContent';
import { completeInlineTokens } from './completeInlineTokens';
import { holdIncompleteGfmTable } from './streamingTableHold';
import { preprocessMath } from './preprocessMath';
import type { StreamRevealChunk } from './rehypeStreamReveal';
import { revealClock, useStreamReveal } from './useStreamReveal';
import type { MarkdownCitation } from './CitationChip';
import {
  createMarkdownBlockSplitter,
  type MarkdownBlockSplitter,
  type SettledMarkdownBlock,
} from './splitMarkdownBlocks';

const NO_SETTLED_BLOCKS: readonly SettledMarkdownBlock[] = Object.freeze([]);
const NO_REVEAL_CHUNKS: readonly StreamRevealChunk[] = Object.freeze([]);

// mdast-util-to-hast separates root children with a newline text node. Rendering
// a block on its own loses the one that followed it, so each unit boundary has
// to put it back or the streamed DOM stops matching a single full parse.
const UNIT_SEPARATOR = '\n';

// A reference link `[text][label]` or footnote `[^label]` resolves against a
// definition that can stream in anywhere in the document, so a settled block
// that used one before its definition arrived can never resolve it once
// rendered on its own. This reads the labels still waiting, unsettled, in the
// tail so the caller can check whether any already-settled block named one -
// most settled prose never does, so it does not need to be reconsidered.
const DEFINITION_LABEL_PATTERN = /^ {0,3}\[(\^?[^\]\n]+)\]:/gm;

function referenceDefinitionTokens(tail: string): readonly string[] {
  const tokens: string[] = [];
  for (const match of tail.matchAll(DEFINITION_LABEL_PATTERN)) {
    const label = match[1];
    if (label) tokens.push(`[${label}]`);
  }
  return tokens;
}

function settledBlockUsesAnyToken(
  settled: readonly SettledMarkdownBlock[],
  tokens: readonly string[],
): boolean {
  return settled.some((block) => {
    const lower = block.source.toLowerCase();
    return tokens.some((token) => lower.includes(token.toLowerCase()));
  });
}

interface StreamingView {
  readonly source: string;
  readonly settled: readonly SettledMarkdownBlock[];
  readonly tail: string;
}

interface RevealLog {
  readonly source: string;
  readonly chunks: readonly StreamRevealChunk[];
}

export interface StreamingMarkdownContentProps {
  content: string;
  isStreaming?: boolean;
  citations?: readonly MarkdownCitation[];
  linkifyNumericCitations?: boolean;
  trustedImageUrls?: readonly string[];
  announce?: boolean;
  onFollowUp?: (text: string) => void;
  footnoteScope?: string;
  literalHtml?: boolean;
}

function StreamingMarkdownContentImpl({
  content,
  isStreaming = true,
  citations,
  linkifyNumericCitations = true,
  trustedImageUrls,
  announce = true,
  onFollowUp,
  footnoteScope,
  literalHtml,
}: StreamingMarkdownContentProps) {
  const splitterRef = useRef<MarkdownBlockSplitter | null>(null);
  const singleUnitFromRef = useRef<string | null>(null);
  const revealLogRef = useRef<RevealLog | null>(null);
  const revealed = useStreamReveal(content, isStreaming);

  const view = useMemo<StreamingView>(() => {
    const source = preprocessMath(revealed);

    const singleUnitFrom = singleUnitFromRef.current;
    if (singleUnitFrom !== null && source.startsWith(singleUnitFrom)) {
      return { source, settled: NO_SETTLED_BLOCKS, tail: source };
    }
    singleUnitFromRef.current = null;

    splitterRef.current ??= createMarkdownBlockSplitter();
    const split = splitterRef.current.update(source);
    if (!split.hasReferenceDefinition) {
      return { source, settled: split.settled, tail: split.tail };
    }

    const tokens = referenceDefinitionTokens(split.tail);
    if (tokens.length > 0 && !settledBlockUsesAnyToken(split.settled, tokens)) {
      // The unresolved definition's own block still holds back the tail, but
      // nothing already settled names its label, so none of it needs
      // reconsidering - splitting stays bounded to the unresolved remainder.
      return { source, settled: split.settled, tail: split.tail };
    }

    // An already-settled block names a label this definition could resolve
    // (or the label could not be read back out of the tail at all), so
    // nothing settled so far can be trusted on its own. Fold the whole
    // message into one unit until the content stops being an append of it.
    splitterRef.current.reset();
    singleUnitFromRef.current = source;
    return { source, settled: NO_SETTLED_BLOCKS, tail: source };
  }, [revealed]);

  const tailStart = view.source.length - view.tail.length;
  const tailRevealChunks = useMemo(() => {
    const log = revealLogRef.current;
    const source = view.source;
    if (!isStreaming || log === null || !source.startsWith(log.source)) {
      revealLogRef.current = { source, chunks: NO_REVEAL_CHUNKS };
      return NO_REVEAL_CHUNKS;
    }
    const chunks =
      source.length > log.source.length
        ? [...log.chunks, { offset: log.source.length, at: revealClock() }]
        : log.chunks;
    const live = chunks.filter((chunk) => chunk.offset >= tailStart);
    revealLogRef.current = { source, chunks: live };
    return live.length === 0
      ? NO_REVEAL_CHUNKS
      : live.map((chunk) => ({ offset: chunk.offset - tailStart, at: chunk.at }));
  }, [view.source, tailStart, isStreaming]);

  const tail = isStreaming ? completeInlineTokens(holdIncompleteGfmTable(view.tail)) : view.tail;

  const body = (
    <>
      {view.settled.map((block) => (
        <React.Fragment key={block.key}>
          <MarkdownContent
            content={block.source}
            skipPreprocess
            citations={citations}
            trustedImageUrls={trustedImageUrls}
            linkifyNumericCitations={linkifyNumericCitations}
            onFollowUp={onFollowUp}
            footnoteScope={footnoteScope}
            literalHtml={literalHtml}
          />
          {UNIT_SEPARATOR}
        </React.Fragment>
      ))}
      <MarkdownContent
        content={tail}
        isStreaming={isStreaming}
        revealChunks={isStreaming ? tailRevealChunks : undefined}
        skipPreprocess
        citations={citations}
        trustedImageUrls={trustedImageUrls}
        linkifyNumericCitations={linkifyNumericCitations}
        onFollowUp={onFollowUp}
        footnoteScope={footnoteScope}
        literalHtml={literalHtml}
      />
    </>
  );

  return announce ? (
    <StreamAnnouncer text={content} isStreaming={isStreaming}>
      {body}
    </StreamAnnouncer>
  ) : (
    body
  );
}

export const StreamingMarkdownContent = React.memo(StreamingMarkdownContentImpl);
StreamingMarkdownContent.displayName = 'StreamingMarkdownContent';

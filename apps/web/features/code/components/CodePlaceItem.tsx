'use client';

import type { ComponentPropsWithRef } from 'react';
import type { Icon } from '@agiworkforce/icons';
import {
  BOX_ROW_GLYPH_CLASS,
  BOX_ROW_ITEM_CLASS,
} from '@features/chat/components/Composer/message-box';
import { cn } from '@shared/lib/utils';

const WORD_CLASS = 'max-w-44 truncate';
const WIDE_WORD_CLASS = `${WORD_CLASS} @max-[32.5rem]:sr-only`;

export interface CodePlaceItemProps extends ComponentPropsWithRef<'button'> {
  icon: Icon;
  word: string;
  /** The word stays beside the icon on a phone too. */
  wordStays?: boolean;
}

/** One fact about where Code works, left under the message box, that a person can change. */
export function CodePlaceItem({
  icon: Glyph,
  word,
  wordStays = false,
  className,
  ...props
}: CodePlaceItemProps) {
  return (
    <button
      type="button"
      title={word}
      {...props}
      className={cn(BOX_ROW_ITEM_CLASS, 'min-w-0 shrink', className)}
    >
      <Glyph className={BOX_ROW_GLYPH_CLASS} aria-hidden="true" />
      <span className={wordStays ? WORD_CLASS : WIDE_WORD_CLASS}>{word}</span>
    </button>
  );
}

/** The same fact once the chat has started and it cannot change any more. */
export function CodePlaceFact({ icon: Glyph, word }: { icon: Icon; word: string }) {
  return (
    <span
      title={word}
      className="flex h-7 min-w-0 shrink items-center gap-1.5 px-[var(--chat-composer-control-pad-x)] text-[13px] leading-5 text-muted-foreground"
    >
      <Glyph className={BOX_ROW_GLYPH_CLASS} aria-hidden="true" />
      <span className={WIDE_WORD_CLASS}>{word}</span>
    </span>
  );
}

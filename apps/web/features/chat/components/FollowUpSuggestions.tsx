'use client';

import { useMemo, useState } from 'react';
import { CornerDownRight, X } from 'lucide-react';
import {
  deriveFollowUps,
  followUpAsksForWebSearch,
  type FollowUpType,
} from '@agiworkforce/unified-chat/follow-ups';
import { markdownLineText } from '@agiworkforce/unified-chat/markdown-document';
import { cn } from '@shared/lib/utils';

export interface FollowUpSuggestionsProps {
  lastAssistantContent: string;
  lastUserContent?: string;
  onSelect: (prompt: string) => void;
  isGenerating?: boolean;
  isUserTyping?: boolean;
  messageCount?: number;
  /**
   * Questions a model wrote from this answer and its sources. They replace the
   * keyword matcher when present; the matcher stands in when the chat is
   * temporary or the generation failed.
   */
  suggestions?: readonly string[];
  /**
   * Whether the keyword matcher may stand in when no model-written question
   * arrived. Off, a turn with none shows none rather than a canned guess.
   */
  keywordFallback?: boolean;
  /** The turn already searched the web. */
  searched?: boolean;
  searchUnavailable?: boolean;
  className?: string;
}

const ROW_CLASS =
  '-ms-2 flex min-h-8 w-fit max-w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11';

export function FollowUpSuggestions({
  lastAssistantContent,
  lastUserContent,
  onSelect,
  isGenerating = false,
  isUserTyping = false,
  messageCount = 0,
  suggestions,
  keywordFallback = true,
  searched = false,
  searchUnavailable = false,
  className,
}: FollowUpSuggestionsProps) {
  const followUps = useMemo(() => {
    const candidates =
      suggestions && suggestions.length > 0
        ? suggestions.slice(0, 3).map((text, index) => ({
            id: `followup-generated-${index}`,
            text,
            type: 'deeper' as FollowUpType,
          }))
        : keywordFallback
          ? deriveFollowUps(lastAssistantContent, messageCount, lastUserContent, { searched })
          : [];
    const seen = new Set<string>();
    return candidates.flatMap((candidate) => {
      const text = markdownLineText(candidate.text);
      if (!text || seen.has(text)) return [];
      if (searchUnavailable && followUpAsksForWebSearch(text)) return [];
      seen.add(text);
      return [{ ...candidate, text }];
    });
  }, [
    suggestions,
    keywordFallback,
    searched,
    lastAssistantContent,
    messageCount,
    lastUserContent,
    searchUnavailable,
  ]);
  const [dismissed, setDismissed] = useState(false);

  if (isGenerating || followUps.length === 0 || dismissed) {
    return null;
  }

  return (
    <div
      className={cn(
        'flex flex-col pt-2 pb-1',
        'animate-in fade-in duration-moved ease-reveal motion-reduce:animate-none',
        isUserTyping && 'pointer-events-none opacity-0',
        className,
      )}
      role="group"
      aria-label="Follow-up suggestions"
    >
      {followUps.map((fu) => (
        <button key={fu.id} type="button" onClick={() => onSelect(fu.text)} className={ROW_CLASS}>
          <CornerDownRight className="h-4 w-4 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
          <span className="min-w-0 break-words">{fu.text}</span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className={ROW_CLASS}
        aria-label="Hide suggestions"
      >
        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Hide</span>
      </button>
    </div>
  );
}

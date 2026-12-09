'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Compass, GitFork, Play, X } from 'lucide-react';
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

const TYPE_ICONS: Record<FollowUpType, typeof ChevronDown> = {
  deeper: ChevronDown,
  alternative: GitFork,
  apply: Play,
  discover: Compass,
};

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
        'flex flex-wrap items-center gap-2 pt-2 pb-1',
        'animate-in fade-in duration-moved ease-reveal motion-reduce:animate-none',
        isUserTyping && 'pointer-events-none opacity-0',
        className,
      )}
      role="group"
      aria-label="Follow-up suggestions"
    >
      {followUps.map((fu) => {
        const Icon = TYPE_ICONS[fu.type];
        return (
          <button
            key={fu.id}
            type="button"
            onClick={() => onSelect(fu.text)}
            className={cn(
              'group/pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5',
              'pointer-coarse:min-h-11',
              'border border-border/40 bg-card/50',
              'text-sm font-medium text-muted-foreground',
              'transition-[background-color,border-color,color,box-shadow,transform] duration-quick',
              'hover:border-primary/30 hover:bg-primary/5 hover:text-foreground hover:shadow-e1',
              'active:scale-[0.97]',
            )}
          >
            <Icon className="h-3 w-3 shrink-0 opacity-60" />
            <span>{fu.text}</span>
            <ArrowRight className="h-3 w-3 opacity-0 transition-opacity duration-quick group-hover/pill:opacity-100" />
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-2.5 py-1.5',
          'pointer-coarse:min-h-11',
          'text-sm text-muted-foreground',
          'transition-colors duration-quick',
          'hover:text-muted-foreground hover:bg-muted/50',
        )}
        aria-label="Hide suggestions"
      >
        <X className="h-3 w-3" />
        <span>Hide</span>
      </button>
    </div>
  );
}

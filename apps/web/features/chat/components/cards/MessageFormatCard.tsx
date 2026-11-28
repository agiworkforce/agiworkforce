'use client';

import { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { cn } from '@shared/lib/utils';
import type { CardType } from '@agiworkforce/unified-chat/message-format';
import { MessageCardRenderer } from './index';

interface MessageFormatCardProps {
  content: string;
  cardType: Exclude<CardType, null>;
  children: React.ReactNode;
  messageId?: string;
}

const LABELS: Record<Exclude<CardType, null>, string> = {
  recipe: 'recipe',
  comparison: 'comparison',
  steps: 'steps',
  calculation: 'calculation',
};

const VIEW_BUTTON =
  'inline-flex h-7 items-center rounded-md px-3 text-sm transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-11';

/**
 * A recipe is shown as its card, with the answer's own text one click away in
 * the same place. Every other kind is chosen by a looser text heuristic, so its
 * card stays an addition offered under the answer, never a replacement.
 */
function RecipeViews({ content, children }: { content: string; children: React.ReactNode }) {
  const [view, setView] = useState<'card' | 'text'>('card');
  return (
    <div data-testid="message-format-card" data-card-type="recipe" data-view={view}>
      <div
        role="group"
        aria-label="Show the answer as"
        className="mb-3 inline-flex rounded-lg bg-[var(--chat-surface-hover)] p-0.5"
      >
        {(
          [
            ['card', 'Recipe'],
            ['text', 'Text'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={cn(
              VIEW_BUTTON,
              view === id
                ? 'bg-[var(--chat-bg)] text-[var(--chat-text-primary)]'
                : 'text-[var(--chat-text-secondary)] hover:text-[var(--chat-text-primary)]',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'card' ? <MessageCardRenderer content={content} cardType="recipe" /> : children}
    </div>
  );
}

export function MessageFormatCard({
  content,
  cardType,
  children,
  messageId,
}: MessageFormatCardProps) {
  const [showCard, setShowCard] = useState(false);

  if (cardType === 'recipe') {
    return <RecipeViews content={content}>{children}</RecipeViews>;
  }

  return (
    <div data-testid="message-format-card" data-card-type={cardType}>
      {children}

      <div className="mt-2">
        <button
          type="button"
          onClick={() => setShowCard((v) => !v)}
          aria-expanded={showCard}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-colors',
            'text-muted-foreground hover:text-foreground',
          )}
        >
          <LayoutGrid className="size-3.5" aria-hidden="true" />
          {showCard ? `Hide ${LABELS[cardType]} view` : `View as ${LABELS[cardType]}`}
        </button>
      </div>

      {showCard ? (
        <div className="mt-2">
          <MessageCardRenderer
            content={content}
            cardType={cardType}
            {...(messageId ? { messageId } : {})}
          />
        </div>
      ) : null}
    </div>
  );
}

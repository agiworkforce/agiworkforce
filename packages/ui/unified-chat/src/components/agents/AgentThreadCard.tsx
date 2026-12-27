import type { MouseEvent } from 'react';
import type { AgentThreadCard as AgentThreadCardData } from '@agiworkforce/cloud-contracts';
import { inAppPath } from '@agiworkforce/types';
import { useUiTranslation } from '@agiworkforce/ui';
import { cn } from '../../lib/utils';
import { AgentStatusPill } from './AgentStatusPill';

export interface AgentThreadCardProps {
  card: AgentThreadCardData;
  /** The card's age in the host's words, such as "2 hours ago". */
  ageLabel?: string;
  /**
   * Opens the card's in-app path. Without it the card is a plain link; with
   * it a plain click goes to the host's router and a modified click still
   * opens a new tab.
   */
  onOpen?: (link: string) => void;
  className?: string;
}

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function AgentThreadCard({ card, ageLabel, onOpen, className }: AgentThreadCardProps) {
  const { t } = useUiTranslation('chat');
  const kind = {
    result: t('agent.card.result', 'Result'),
    update: t('agent.card.update', 'Update'),
    question: t('agent.card.question', 'Question'),
    delegated: t('agent.card.delegated', 'Delegated task'),
  }[card.kind];
  const link = inAppPath(card.link);

  return (
    <article
      aria-label={`${kind}: ${card.title}`}
      data-kind={card.kind}
      className={cn('flex flex-col gap-2 rounded-xl border bg-card p-4 text-foreground', className)}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span className="font-medium">{kind}</span>
        <AgentStatusPill status={card.status} />
        {ageLabel ? <span>{ageLabel}</span> : null}
      </div>
      <h3 className="break-words text-base font-medium">{card.title}</h3>
      {card.summary ? (
        <p className="line-clamp-4 break-words text-sm text-muted-foreground">{card.summary}</p>
      ) : null}
      {link ? (
        <a
          href={link}
          aria-label={`${t('agent.card.view', 'View details')}: ${card.title}`}
          onClick={(event) => {
            if (!onOpen || !isPlainClick(event)) return;
            event.preventDefault();
            onOpen(link);
          }}
          className={cn(
            'inline-flex h-9 w-fit items-center rounded-md px-1 text-sm font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-4',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            'pointer-coarse:min-h-11',
          )}
        >
          {t('agent.card.view', 'View details')}
        </a>
      ) : null}
    </article>
  );
}

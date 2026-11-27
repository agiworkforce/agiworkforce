'use client';

import { Telescope } from 'lucide-react';
import { RESEARCH_FILLED_PILL_CLASS } from './ResearchAskingCard';
import { useResearchRunControls } from './research-run-controls';

const OFFER_TEXT = 'This could use a deeper look across many sources.';
const OFFER_ACTION = 'Run Deep Research';

export function ResearchOfferCard({ messageId }: { messageId: string }) {
  const runOffered = useResearchRunControls()?.runOffered;
  if (!runOffered) return null;
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-3 text-sm text-[var(--chat-text-secondary)]"
      data-testid="research-offer"
    >
      <span>{OFFER_TEXT}</span>
      <button
        type="button"
        onClick={() => void runOffered(messageId)}
        className={RESEARCH_FILLED_PILL_CLASS}
      >
        <Telescope className="h-4 w-4" aria-hidden="true" />
        {OFFER_ACTION}
      </button>
    </div>
  );
}

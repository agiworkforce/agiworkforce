'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Circle, LoaderCircle, MessageSquare } from 'lucide-react';
import type { ResearchStep } from '@agiworkforce/types';
import type { MessageResearchState } from '@shared/stores/web-chat-store';
import { cn } from '@shared/lib/utils';
import { sourceFaviconPathFor } from '@agiworkforce/unified-chat/message-sources';
import { GUIDANCE_STEP_LABEL, isResearchGuidanceStep } from '../../utils/research-plan';

const TOP_DOMAINS = 4;

type GatheredSource = NonNullable<MessageResearchState['sourcesForRetry']>[number];

export function sourceDomain(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function faviconFor(domain: string): string {
  return sourceFaviconPathFor(domain);
}

export function topDomains(
  sources: readonly GatheredSource[],
  limit = TOP_DOMAINS,
): { domains: Array<{ domain: string; count: number }>; others: number } {
  const counts = new Map<string, number>();
  for (const source of sources) {
    const domain = sourceDomain(source.url);
    if (domain) counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }
  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([domain, count]) => ({ domain, count }));
  const domains = ranked.slice(0, limit);
  const shown = domains.reduce((sum, entry) => sum + entry.count, 0);
  return { domains, others: sources.length - shown };
}

export function formatResearchElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

export function useResearchElapsed(research: MessageResearchState, live: boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [live]);
  const anchor = research.elapsedMs ?? 0;
  const started = research.startedAt ? Date.parse(research.startedAt) : NaN;
  return live && Number.isFinite(started) ? Math.max(anchor, nowMs - started) : anchor;
}

function StepMark({ step }: { step: ResearchStep }) {
  if (isResearchGuidanceStep(step)) {
    return <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />;
  }
  const { status } = step;
  if (status === 'completed') {
    return <Check className="h-4 w-4 text-[var(--chat-text-primary)]" aria-hidden="true" />;
  }
  if (status === 'running') {
    return (
      <LoaderCircle
        className="h-4 w-4 animate-spin text-[var(--chat-text-secondary)] motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }
  return <Circle className="h-4 w-4 text-[var(--chat-text-secondary)]" aria-hidden="true" />;
}

function noteOf(step: ResearchStep): string | undefined {
  if (isResearchGuidanceStep(step)) return GUIDANCE_STEP_LABEL;
  return step.status === 'pending' || step.status === 'running' ? undefined : step.note;
}

export function ResearchActivityView({
  research,
  live,
}: {
  research: MessageResearchState;
  live: boolean;
}) {
  const sources = useMemo(() => research.sourcesForRetry ?? [], [research.sourcesForRetry]);
  const { domains, others } = useMemo(() => topDomains(sources), [sources]);
  const elapsed = useResearchElapsed(research, live);
  const steps = research.steps ?? [];
  const count = sources.length;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 [scrollbar-width:thin]"
      data-testid="research-activity-view"
    >
      <p className="text-sm text-[var(--chat-text-secondary)]" aria-live="polite">
        {live
          ? `${count} ${count === 1 ? 'source' : 'sources'} and counting, ${formatResearchElapsed(elapsed)}`
          : `${count} ${count === 1 ? 'source' : 'sources'}, ${formatResearchElapsed(elapsed)}`}
      </p>

      {steps.length > 0 ? (
        <ol className="flex flex-col gap-3" aria-label="Research steps">
          {steps.map((step) => (
            <li
              key={step.id}
              className="flex items-start gap-3"
              data-testid="research-activity-step"
              data-status={step.status}
            >
              <span className="mt-1 shrink-0">
                <StepMark step={step} />
              </span>
              <span
                className={cn(
                  'text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)]',
                  step.status === 'pending' || step.status === 'dropped'
                    ? 'text-[var(--chat-text-secondary)]'
                    : 'text-[var(--chat-text-primary)]',
                )}
              >
                {step.description}
                {noteOf(step) ? (
                  <span className="block text-sm text-[var(--chat-text-secondary)]">
                    {noteOf(step)}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      {domains.length > 0 ? (
        <ul
          className="flex flex-col gap-2 rounded-[var(--chat-radius-2xl)] border border-[var(--chat-border-subtle)] p-3"
          aria-label="Where the sources come from"
        >
          {domains.map(({ domain, count: domainCount }) => (
            <li key={domain} className="flex items-center gap-3 text-sm">
              <img
                src={faviconFor(domain)}
                alt=""
                width={16}
                height={16}
                className="h-4 w-4 shrink-0 rounded-sm"
              />
              <span className="min-w-0 flex-1 truncate text-[var(--chat-text-primary)]">
                {domain}
              </span>
              <span className="shrink-0 tabular-nums text-[var(--chat-text-secondary)]">
                {domainCount} {domainCount === 1 ? 'source' : 'sources'}
              </span>
            </li>
          ))}
          {others > 0 ? (
            <li className="text-sm text-[var(--chat-text-secondary)]">
              {others} other {others === 1 ? 'source' : 'sources'}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

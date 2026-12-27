'use client';

import type { CouncilCheck, CouncilDisagreement, CouncilRun } from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';
import { safeExternalHref } from '@agiworkforce/unified-chat';
import { CircleCheck, CircleDashed, CircleX } from 'lucide-react';

import { inPhrase } from '@shared/utils/format';
import { cn } from '@shared/lib/utils';

import { CHECK_METHOD_NAME, CHECK_RESULT_NAME, say, type Copy } from '../lib/council-copy';
import { CouncilPlanOutline } from './CouncilHoldActions';
import { CouncilSection } from './CouncilSection';

const BASIS_NAME: Readonly<Record<NonNullable<CouncilDisagreement['basis']>, Copy>> = {
  evidence: ['council.disagreement.evidence', 'Settled by evidence'],
  reasoning: ['council.disagreement.reasoning', 'Settled by argument'],
  unresolved: ['council.disagreement.unresolved', 'Still open'],
};

const CHECK_ICON = { passed: CircleCheck, failed: CircleX, not_checked: CircleDashed } as const;

/** Answers are known by their letter; the model behind one is named beside it. */
function answerName(run: CouncilRun, label: string): string {
  const author = run.agents.find((agent) => agent.answerLabel === label);
  return author ? `${label}, ${author.modelName}` : label;
}

function Disagreement({ run, item }: { run: CouncilRun; item: CouncilDisagreement }) {
  const { t } = useUiTranslation('chat');
  return (
    <li className="space-y-1.5 text-sm">
      <p dir="auto" className="font-medium text-[var(--chat-text-primary)]">
        {item.topic}
      </p>
      <ul className="space-y-1">
        {item.positions.map((position, index) => (
          <li key={`${position.label}-${index}`} className="text-[var(--chat-text-secondary)]">
            <span className="text-[var(--chat-text-primary)]">
              {answerName(run, position.label)}
            </span>
            {`: ${position.position}`}
          </li>
        ))}
      </ul>
      {item.resolution ? (
        <p
          dir="auto"
          className="border-s-2 border-[var(--chat-border-strong)] ps-3 text-[var(--chat-text-primary)]"
        >
          {item.resolution}
        </p>
      ) : null}
      {item.basis || item.minority ? (
        <p className="text-xs text-[var(--chat-text-secondary)]">
          {[
            item.basis ? say(t, BASIS_NAME[item.basis]) : null,
            item.minority
              ? t('council.disagreement.minority', 'Fewer answers held this view, and it won')
              : null,
          ]
            .filter(Boolean)
            .join('. ')}
        </p>
      ) : null}
    </li>
  );
}

function Check({ check }: { check: CouncilCheck }) {
  const { t } = useUiTranslation('chat');
  const Icon = CHECK_ICON[check.result];
  return (
    <li className="flex gap-2.5 text-sm">
      <Icon
        className={cn(
          'mt-0.5 h-4 w-4 shrink-0',
          check.result === 'passed'
            ? 'text-success-text'
            : check.result === 'failed'
              ? 'text-danger-text'
              : 'text-[var(--chat-text-muted)]',
        )}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p dir="auto" className="text-[var(--chat-text-primary)]">
          {check.claim}
        </p>
        <p className="text-xs text-[var(--chat-text-secondary)]">
          {check.result === 'not_checked'
            ? say(t, CHECK_RESULT_NAME[check.result])
            : `${say(t, CHECK_RESULT_NAME[check.result])}, ${inPhrase(say(t, CHECK_METHOD_NAME[check.method]))}`}
        </p>
        {check.detail ? (
          <p className="text-xs text-[var(--chat-text-secondary)]">{check.detail}</p>
        ) : null}
      </div>
    </li>
  );
}

/** What the council found: its plan, where it disagreed, what was tested and what it could not do. */
export function CouncilFindingsView({ run }: { run: CouncilRun }) {
  const { t } = useUiTranslation('chat');
  const { plan, disagreements, checks, limitations, sources } = run;
  if (
    !plan &&
    disagreements.length === 0 &&
    checks.length === 0 &&
    limitations.length === 0 &&
    sources.length === 0
  ) {
    return (
      <p className="text-sm text-[var(--chat-text-secondary)]">
        {run.outcome === null
          ? t('council.findings.waiting', 'The plan, disagreements and checks appear here.')
          : t('council.findings.none', 'This council ended before it found anything.')}
      </p>
    );
  }
  return (
    <div className="space-y-6">
      {limitations.length > 0 ? (
        <CouncilSection title={t('council.findings.limitations', 'Limits of this answer')}>
          <ul className="space-y-1 text-sm text-[var(--chat-text-primary)]">
            {limitations.map((limitation, index) => (
              <li key={index}>{limitation}</li>
            ))}
          </ul>
        </CouncilSection>
      ) : null}
      {disagreements.length > 0 ? (
        <CouncilSection title={t('council.findings.disagreements', 'Where answers differed')}>
          <ul className="space-y-4">
            {disagreements.map((item, index) => (
              <Disagreement key={index} run={run} item={item} />
            ))}
          </ul>
        </CouncilSection>
      ) : null}
      {checks.length > 0 ? (
        <CouncilSection title={t('council.findings.checks', 'Checks')}>
          <ul className="space-y-3">
            {checks.map((check, index) => (
              <Check key={index} check={check} />
            ))}
          </ul>
        </CouncilSection>
      ) : null}
      {sources.length > 0 ? (
        <CouncilSection title={t('council.findings.sources', 'Sources')}>
          <ol className="space-y-1.5 text-sm">
            {sources.map((source) => {
              const href = safeExternalHref(source.url);
              const title = source.title || source.url;
              return (
                <li key={source.url} className="min-w-0 truncate">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-sm text-[var(--chat-text-primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
                    >
                      {title}
                    </a>
                  ) : (
                    title
                  )}
                </li>
              );
            })}
          </ol>
        </CouncilSection>
      ) : null}
      {plan ? (
        <CouncilSection title={t('council.findings.plan', 'Plan')}>
          <CouncilPlanOutline plan={plan} />
        </CouncilSection>
      ) : null}
    </div>
  );
}

'use client';

import type { ReactNode } from 'react';
import type { CouncilRun } from '@agiworkforce/cloud-contracts';
import { Progress, useUiTranslation } from '@agiworkforce/ui';

import { useCouncilIsHere } from '../hooks/use-council-run';
import { memberName } from '../lib/council-copy';
import { formatAmount, formatPercent, formatShare, formatTokens } from '../lib/council-format';
import { CouncilModelMark } from './CouncilModelMark';
import { CouncilRaiseLimit } from './CouncilRaiseLimit';
import { CouncilSection } from './CouncilSection';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-[var(--chat-text-secondary)]">{label}</dt>
      <dd className="text-end tabular-nums text-[var(--chat-text-primary)]">{children}</dd>
    </div>
  );
}

function ShareRow({
  model,
  name,
  detail,
  share,
}: {
  model: string;
  name: string;
  detail: string;
  share: number;
}) {
  const { t } = useUiTranslation('chat');
  return (
    <li className="flex items-center gap-2.5 py-1.5 text-sm">
      <CouncilModelMark model={model} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[var(--chat-text-primary)]">{name}</span>
        <span className="block truncate text-xs text-[var(--chat-text-secondary)]">{detail}</span>
      </span>
      <span className="shrink-0 tabular-nums text-[var(--chat-text-primary)]">
        {formatShare(t, share)}
      </span>
    </li>
  );
}

/** What the council has used, against its limit, and who used it. */
export function CouncilUsageView({ run }: { run: CouncilRun }) {
  const copy = useUiTranslation('chat');
  const { t, plural } = copy;
  const here = useCouncilIsHere(run);
  const used = formatAmount(copy, run.spent);
  const limit = formatAmount(copy, run.limit);
  const agents = run.agents
    .filter((agent) => agent.sharePercent > 0)
    .sort((left, right) => right.sharePercent - left.sharePercent);
  const models = [...run.models].sort((left, right) => right.sharePercent - left.sharePercent);
  const usedOfLimit = t('council.usage.ofLimit', '{{percent}} of its limit used', {
    percent: formatPercent(Math.round(run.limitUsedPercent)),
  });

  return (
    <div className="space-y-6">
      <div className="space-y-3 text-sm">
        <dl className="space-y-1">
          {used ? <Fact label={t('council.usage.used', 'Used')}>{used}</Fact> : null}
          {limit ? <Fact label={t('council.usage.limit', 'Stops at')}>{limit}</Fact> : null}
        </dl>
        <div>
          <Progress
            value={run.limitUsedPercent}
            aria-label={usedOfLimit}
            className="h-1.5"
            indicatorClassName="bg-[var(--chat-text-primary)]"
          />
          <p className="mt-1.5 text-xs text-[var(--chat-text-secondary)]">{usedOfLimit}</p>
        </div>
        {run.outcome === null && here ? <CouncilRaiseLimit run={run} quiet /> : null}
      </div>
      <CouncilSection title={t('council.usage.tokens', 'Tokens')}>
        <dl className="space-y-1 text-sm">
          <Fact label={t('council.usage.input', 'Input')}>{formatTokens(run.tokens.input)}</Fact>
          <Fact label={t('council.usage.cached', 'Input from cache')}>
            {formatTokens(run.tokens.cachedInput)}
          </Fact>
          <Fact label={t('council.usage.output', 'Output')}>{formatTokens(run.tokens.output)}</Fact>
        </dl>
      </CouncilSection>
      {agents.length > 0 ? (
        <CouncilSection title={t('council.usage.byAgent', 'By agent')}>
          <ul>
            {agents.map((agent) => (
              <ShareRow
                key={agent.id}
                model={agent.model}
                name={memberName(t, agent)}
                detail={agent.modelName}
                share={agent.sharePercent}
              />
            ))}
          </ul>
        </CouncilSection>
      ) : null}
      {models.length > 0 ? (
        <CouncilSection title={t('council.usage.byModel', 'By model')}>
          <ul>
            {models.map((entry) => (
              <ShareRow
                key={entry.model}
                model={entry.model}
                name={entry.modelName}
                detail={[
                  plural('council.usage.calls', entry.calls, {
                    one: '{{count}} call',
                    other: '{{count}} calls',
                  }),
                  t('council.usage.tokenCount', '{{tokens}} tokens', {
                    tokens: formatTokens(entry.tokens.input + entry.tokens.output),
                  }),
                ].join(' · ')}
                share={entry.sharePercent}
              />
            ))}
          </ul>
        </CouncilSection>
      ) : null}
    </div>
  );
}

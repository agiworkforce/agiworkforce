'use client';

import { useEffect, useId, useState } from 'react';
import type {
  CouncilConfig,
  CouncilEstimate,
  CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import { Input, useUiTranslation } from '@agiworkforce/ui';

import { cn } from '@shared/lib/utils';

import {
  limitRange,
  setLimit,
  type CouncilBounds,
  type CouncilLimitField,
} from '../lib/council-config';
import type { Copy } from '../lib/council-copy';

interface NumberFieldProps {
  label: string;
  hint?: string;
  value: number | null;
  min: number;
  max: number;
  /** Shown in an empty field, which is then a choice of its own. */
  placeholder?: string;
  suffix?: string;
  onCommit: (value: number | null) => void;
}

/** Takes what is typed as it is typed, and settles it into its range once the field is left. */
export function CouncilNumberField({
  label,
  hint,
  value,
  min,
  max,
  placeholder,
  suffix,
  onCommit,
}: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);

  const settle = () => {
    const typed = Number(text);
    if (text.trim() === '' || !Number.isFinite(typed)) {
      if (placeholder !== undefined) onCommit(null);
      else setText(value === null ? '' : String(value));
      return;
    }
    const held = Math.min(Math.max(typed, min), max);
    setText(String(held));
    onCommit(held);
  };

  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <label htmlFor={id} className="min-w-0 text-sm text-foreground">
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </label>
      <span className="relative shrink-0">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={text}
          placeholder={placeholder}
          onChange={(event) => {
            setText(event.target.value);
            const typed = Number(event.target.value);
            if (event.target.value.trim() !== '' && typed >= min && typed <= max) onCommit(typed);
          }}
          onBlur={settle}
          onKeyDown={(event) => {
            if (event.key === 'Enter') settle();
          }}
          className={cn(
            'h-9 w-28 text-end tabular-nums [appearance:textfield] pointer-coarse:min-h-11 [&::-webkit-inner-spin-button]:appearance-none',
            suffix && 'pe-8',
          )}
        />
        {suffix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-muted-foreground"
          >
            {suffix}
          </span>
        ) : null}
      </span>
    </div>
  );
}

const FIELDS: readonly { field: CouncilLimitField; label: Copy; hint: Copy; percent?: true }[] = [
  {
    field: 'reviewRounds',
    label: ['council.limits.rounds', 'Revision rounds'],
    hint: ['council.limits.roundsHint', 'How often answers may be improved after a review.'],
  },
  {
    field: 'maxAgents',
    label: ['council.limits.agents', 'Maximum agents'],
    hint: ['council.limits.agentsHint', 'Specialists the council adds count too.'],
  },
  {
    field: 'maxParallel',
    label: ['council.limits.parallel', 'Agents at the same time'],
    hint: ['council.limits.parallelHint', 'More of them finish sooner.'],
  },
  {
    field: 'maxMinutes',
    label: ['council.limits.minutes', 'Maximum minutes'],
    hint: ['council.limits.minutesHint', 'Time spent paused does not count.'],
  },
  {
    field: 'maxInputTokens',
    label: ['council.limits.input', 'Maximum input tokens'],
    hint: ['council.limits.inputHint', 'Everything the agents read together.'],
  },
  {
    field: 'maxOutputTokens',
    label: ['council.limits.output', 'Maximum output tokens'],
    hint: ['council.limits.outputHint', 'Everything the agents write together.'],
  },
  {
    field: 'agentSharePercent',
    label: ['council.limits.share', 'Maximum share per agent'],
    hint: ['council.limits.shareHint', 'A share of the council’s own limit.'],
    percent: true,
  },
];

const PLAN_SPEND_RANGE = { min: 1, max: 100 };
const CREDIT_SPEND_RANGE = { min: 1, max: 1_000_000 };

/** The limits the council stops at, each held to what this account may set. */
export function CouncilLimitFields({
  config,
  bounds,
  estimate,
  onChange,
}: {
  config: CouncilConfig;
  bounds: CouncilBounds;
  estimate: CouncilEstimate | null;
  onChange: (config: CouncilConfig) => void;
}) {
  const { t } = useUiTranslation('chat');
  const none = t('council.limits.none', 'None');
  const unit: CouncilSpendLimit['unit'] =
    config.limits.spend?.unit ?? (estimate?.funding === 'credits' ? 'credits' : 'plan_percent');
  const range = unit === 'credits' ? CREDIT_SPEND_RANGE : PLAN_SPEND_RANGE;
  const minimum =
    estimate?.minimumLimit?.unit === unit ? Math.ceil(estimate.minimumLimit.value) : range.min;
  const suggested = estimate?.suggestedLimit?.unit === unit ? estimate.suggestedLimit.value : null;

  return (
    <div className="px-2">
      <CouncilNumberField
        label={t('council.limits.spend', 'Maximum usage')}
        hint={
          unit === 'credits'
            ? t(
                'council.limits.spendCreditsHint',
                'In credits. Empty uses the estimate’s upper figure.',
              )
            : t(
                'council.limits.spendPlanHint',
                'As a share of your week. Empty uses the estimate’s upper figure.',
              )
        }
        value={config.limits.spend?.value ?? null}
        min={Math.min(minimum, range.max)}
        max={range.max}
        placeholder={suggested === null ? '' : String(Math.ceil(suggested))}
        {...(unit === 'credits' ? {} : { suffix: '%' })}
        onCommit={(value) =>
          onChange({
            ...config,
            limits: { ...config.limits, spend: value === null ? null : { unit, value } },
          })
        }
      />
      {FIELDS.map(({ field, label, hint, percent }) => {
        const { min, max, optional } = limitRange(field, config, bounds);
        return (
          <CouncilNumberField
            key={field}
            label={t(label[0], label[1])}
            hint={t(hint[0], hint[1])}
            value={config.limits[field]}
            min={min}
            max={max}
            {...(optional ? { placeholder: none } : {})}
            {...(percent ? { suffix: '%' } : {})}
            onCommit={(value) => onChange(setLimit(config, field, value, bounds))}
          />
        );
      })}
    </div>
  );
}

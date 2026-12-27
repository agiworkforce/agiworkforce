'use client';

import { useId, useState } from 'react';
import type { CouncilRun, CouncilSpendLimit } from '@agiworkforce/cloud-contracts';
import { Button, Input, useUiTranslation } from '@agiworkforce/ui';

import { useCouncilActions } from '../hooks/use-council-actions';

const RAISE_FACTOR = 1.5;
const MAX_PLAN_PERCENT = 100;

function currentLimit(run: CouncilRun): { unit: CouncilSpendLimit['unit']; value: number } | null {
  if (run.limit.credits !== null) return { unit: 'credits', value: run.limit.credits };
  if (run.limit.planPercent !== null) return { unit: 'plan_percent', value: run.limit.planPercent };
  return null;
}

/** Lets a council use more than it was given, in the unit its limit is stated in. */
export function CouncilRaiseLimit({
  run,
  quiet = false,
}: {
  run: CouncilRun;
  /** Set where raising the limit is one choice among others, not what the council waits for. */
  quiet?: boolean;
}) {
  const { t } = useUiTranslation('chat');
  const { busy, act } = useCouncilActions(run.id);
  const id = useId();
  const limit = currentLimit(run);
  const maximum = limit?.unit === 'plan_percent' ? MAX_PLAN_PERCENT : Number.MAX_SAFE_INTEGER;
  const [text, setText] = useState(() =>
    limit ? String(Math.min(maximum, Math.ceil(limit.value * RAISE_FACTOR) || 1)) : '',
  );
  if (!limit || limit.value >= maximum) return null;
  const value = Number(text);
  const valid = Number.isFinite(value) && value > limit.value && value <= maximum;

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) void act({ action: 'set_limit', spend: { unit: limit.unit, value } });
      }}
    >
      <label htmlFor={id} className="text-sm text-[var(--chat-text-secondary)]">
        {limit.unit === 'credits'
          ? t('council.limit.newCredits', 'New limit in credits')
          : t('council.limit.newPlan', 'New limit, % of your week')}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={Math.floor(limit.value) + 1}
        max={maximum}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="h-9 w-24 text-end tabular-nums pointer-coarse:min-h-11"
      />
      <Button
        type="submit"
        size="sm"
        variant={quiet ? 'outline' : 'default'}
        disabled={!valid || busy !== null}
        className="pointer-coarse:min-h-11"
      >
        {busy === 'set_limit'
          ? t('council.limit.raising', 'Raising…')
          : t('council.limit.raise', 'Raise limit')}
      </Button>
    </form>
  );
}

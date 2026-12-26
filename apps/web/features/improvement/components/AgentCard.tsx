'use client';

import { useState } from 'react';
import type {
  ImprovementAgentChange,
  ImprovementAgentView,
} from '@agiworkforce/cloud-contracts/improvement';
import { Button, Switch } from '@agiworkforce/ui';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

import { IMPROVEMENT_AGENTS, isImprovementAgentKey } from '@/lib/improvement/agents/catalog';

import { changeAgent } from '../lib/api';
import { count, formatSpend, parseSpend } from '../lib/format';
import { TIER_LABEL } from '../lib/labels';
import type { ConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import { FIELD_CLASS, Facts, LabelledField, Mark } from './ConsoleParts';

/** The most one employee may be given for a day. The route refuses more. */
const DAILY_BUDGET_MAX_USD = 1_000;
const INSTRUCTIONS_MAX = 4_000;

function OwnWords({ label, lines }: { label: string; lines: readonly string[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs text-muted-foreground">{label}</h3>
      <ul className="mt-1 list-disc pl-5 text-sm">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

type Draft = Omit<ImprovementAgentChange, 'expectedVersion'>;

/** Only what differs from the stored values is sent, so a change is what the person made. */
function SettingsForm({
  agent,
  budgetEditable,
  action,
  onSave,
}: {
  agent: ImprovementAgentView;
  budgetEditable: boolean;
  action: ConsoleAction;
  onSave: (draft: Draft) => void;
}) {
  const [tier, setTier] = useState(agent.modelTier);
  const [budget, setBudget] = useState(String(agent.dailyBudgetMicrousd / MICROUSD_PER_USD));
  const [instructions, setInstructions] = useState(agent.instructions);
  const spend = parseSpend(budget);
  const budgetValid = spend !== null && spend <= DAILY_BUDGET_MAX_USD * MICROUSD_PER_USD;
  const choosesTier = agent.modelTiers.length > 1;

  const draft: Draft = {
    ...(choosesTier && tier !== agent.modelTier ? { modelTier: tier } : {}),
    ...(budgetEditable && spend !== null && spend !== agent.dailyBudgetMicrousd
      ? { dailyBudgetMicrousd: spend }
      : {}),
    ...(agent.instructionsEditable && instructions.trim() !== agent.instructions
      ? { instructions: instructions.trim() }
      : {}),
  };
  const ready = Object.keys(draft).length > 0 && (!budgetEditable || budgetValid);

  return (
    <form
      className="flex flex-col gap-3 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSave(draft);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {choosesTier ? (
          <LabelledField label="Model strength">
            {(id) => (
              <select
                id={id}
                value={tier}
                onChange={(event) => setTier(event.target.value)}
                className={FIELD_CLASS}
              >
                {agent.modelTiers.map((value) => (
                  <option key={value} value={value}>
                    {TIER_LABEL[value] ?? value}
                  </option>
                ))}
              </select>
            )}
          </LabelledField>
        ) : null}
        {budgetEditable ? (
          <LabelledField
            label="Most it may spend a day, in dollars"
            hint={
              budgetValid
                ? '0 stops it from starting anything new.'
                : `An amount from 0 to ${DAILY_BUDGET_MAX_USD.toLocaleString()}.`
            }
          >
            {(id) => (
              <input
                id={id}
                inputMode="decimal"
                value={budget}
                aria-invalid={!budgetValid}
                onChange={(event) => setBudget(event.target.value)}
                className={FIELD_CLASS}
              />
            )}
          </LabelledField>
        ) : null}
      </div>
      {agent.instructionsEditable ? (
        <LabelledField
          label="Your instructions"
          hint="They add to its own rules and never lift what it can never do."
        >
          {(id) => (
            <textarea
              id={id}
              rows={4}
              value={instructions}
              maxLength={INSTRUCTIONS_MAX}
              onChange={(event) => setInstructions(event.target.value)}
              className={FIELD_CLASS}
            />
          )}
        </LabelledField>
      ) : null}
      <div>
        <Button
          type="submit"
          size="sm"
          disabled={!ready || action.busy !== null}
          isLoading={action.busy === `${agent.key}:settings`}
        >
          Save
        </Button>
      </div>
    </form>
  );
}

/** One AI employee: what it does and can never do, what it costs, and what the CEO may set. */
export function AgentCard({
  agent,
  viewer,
  action,
}: {
  agent: ImprovementAgentView;
  viewer: ImprovementViewer;
  action: ConsoleAction;
}) {
  const editable = isImprovementAgentKey(agent.key) ? IMPROVEMENT_AGENTS[agent.key].editable : null;
  const settable =
    agent.modelTiers.length > 1 || agent.instructionsEditable || editable?.dailyBudget === true;

  const save = (label: string, done: string, draft: Draft) =>
    action.run(`${agent.key}:${label}`, done, (withStepUp) =>
      changeAgent(withStepUp, agent.key, { expectedVersion: agent.version, ...draft }),
    );
  const flip = (enabled: boolean) =>
    action.confirm({
      title: `Switch the ${agent.name.toLowerCase()} ${enabled ? 'on' : 'off'}?`,
      description: enabled
        ? 'It starts taking work again, within its daily limit. You are asked to confirm it is you.'
        : 'It takes no new work. Whatever waits for it stays in line. You are asked to confirm it is you.',
      confirmLabel: enabled ? 'Switch on' : 'Switch off',
      destructive: !enabled,
      onConfirm: () =>
        save('enabled', `The ${agent.name.toLowerCase()} is ${enabled ? 'on' : 'off'}.`, {
          enabled,
        }),
    });
  const saveSettings = (draft: Draft) =>
    action.confirm({
      title: `Change the ${agent.name.toLowerCase()}?`,
      description:
        'It works with the new values from its next task on. You are asked to confirm it is you.',
      confirmLabel: 'Save',
      onConfirm: () => save('settings', `The ${agent.name.toLowerCase()} is changed.`, draft),
    });

  return (
    <article
      aria-label={agent.name}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-h4">{agent.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{agent.role}</p>
        </div>
        {viewer.mayConfigure && editable?.enabled ? (
          <Switch
            aria-label={`${agent.name} on`}
            checked={agent.enabled}
            disabled={action.busy !== null}
            onCheckedChange={flip}
          />
        ) : (
          <Mark tone={agent.enabled ? 'good' : 'plain'}>{agent.enabled ? 'On' : 'Off'}</Mark>
        )}
      </div>
      <Facts
        facts={[
          { label: 'Working on now', value: agent.running },
          {
            label: 'Last 30 days',
            value: `${count(agent.completed30d, 'done', 'done')}, ${agent.failed30d.toLocaleString()} failed`,
          },
          {
            label: 'Spent today',
            value:
              agent.dailyBudgetMicrousd > 0
                ? `${formatSpend(agent.spentTodayMicrousd)} of ${formatSpend(agent.dailyBudgetMicrousd)}`
                : formatSpend(agent.spentTodayMicrousd),
          },
          { label: 'Cost of one task', value: formatSpend(agent.costPerTaskMicrousd) },
          { label: 'Model strength', value: TIER_LABEL[agent.modelTier] ?? agent.modelTier },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <OwnWords label="What it may do" lines={agent.tools} />
        <OwnWords label="What it can never do" lines={agent.limits} />
      </div>
      {viewer.mayConfigure && settable ? (
        <SettingsForm
          key={agent.version}
          agent={agent}
          budgetEditable={editable?.dailyBudget === true}
          action={action}
          onSave={saveSettings}
        />
      ) : null}
    </article>
  );
}

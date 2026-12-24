'use client';

import { useId, useMemo, useState } from 'react';

import { DataTable } from '@/features/marketing/components/system/DataTable';
import { monthlyApiCost, type ApiWorkload } from '@/lib/models/api-cost';
import type { PublicModel } from '@/lib/models/public-models';

export type CalculatorModel = Pick<
  PublicModel,
  'id' | 'name' | 'developer' | 'price' | 'longPromptTiers' | 'contextWindow'
>;

const PERCENT = 100;
const SMALLEST_SHOWN_USD = 0.01;

interface Field {
  readonly key: keyof ApiWorkload;
  readonly label: string;
  readonly hint: string;
  readonly max: number;
  readonly scale: number;
}

const FIELDS: readonly Field[] = [
  {
    key: 'inputTokens',
    label: 'Input tokens per request',
    hint: 'Your prompt, the earlier messages and any files. A page of English is about 700 tokens.',
    max: 2_000_000,
    scale: 1,
  },
  {
    key: 'outputTokens',
    label: 'Output tokens per request',
    hint: 'The reply, plus hidden reasoning on models that think before they answer.',
    max: 1_000_000,
    scale: 1,
  },
  {
    key: 'requestsPerMonth',
    label: 'Requests per month',
    hint: 'One message you send is one request. An agent task can make dozens.',
    max: 100_000_000,
    scale: 1,
  },
  {
    key: 'cachedShare',
    label: 'Input served from cache, percent',
    hint: 'Repeated text, such as a long system prompt, is often billed at a lower cached rate.',
    max: PERCENT,
    scale: PERCENT,
  },
];

const EXAMPLES: readonly { label: string; workload: ApiWorkload }[] = [
  {
    label: 'Daily chat',
    workload: { inputTokens: 3_000, outputTokens: 600, requestsPerMonth: 600, cachedShare: 0 },
  },
  {
    label: 'Coding agent',
    workload: {
      inputTokens: 60_000,
      outputTokens: 1_500,
      requestsPerMonth: 3_000,
      cachedShare: 0.8,
    },
  },
  {
    label: 'Document summaries',
    workload: {
      inputTokens: 20_000,
      outputTokens: 800,
      requestsPerMonth: 1_000,
      cachedShare: 0,
    },
  },
];

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function money(amount: number): string {
  if (amount > 0 && amount < SMALLEST_SHOWN_USD) return `Under ${USD.format(SMALLEST_SHOWN_USD)}`;
  return USD.format(amount);
}

const firstExample = EXAMPLES[0]!.workload;

function draftOf(workload: ApiWorkload): Record<keyof ApiWorkload, string> {
  return {
    inputTokens: String(workload.inputTokens),
    outputTokens: String(workload.outputTokens),
    requestsPerMonth: String(workload.requestsPerMonth),
    cachedShare: String(workload.cachedShare * PERCENT),
  };
}

function parseField(field: Field, draft: string): number {
  const value = Number(draft.replace(/[,\s]/gu, ''));
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, field.max) / field.scale;
}

export function CostCalculator({ models }: { models: readonly CalculatorModel[] }) {
  const baseId = useId();
  const [draft, setDraft] = useState(() => draftOf(firstExample));

  const rows = useMemo(() => {
    const workload = Object.fromEntries(
      FIELDS.map((field) => [field.key, parseField(field, draft[field.key])]),
    ) as unknown as ApiWorkload;
    const promptAndReply = workload.inputTokens + workload.outputTokens;
    return models
      .map((model) => ({
        model,
        cost: monthlyApiCost(model, workload),
        fits: promptAndReply <= model.contextWindow,
      }))
      .sort((a, b) => Number(b.fits) - Number(a.fits) || a.cost - b.cost);
  }, [draft, models]);

  return (
    <div className="agi-ds-calculator" data-wide="">
      <div className="agi-ds-calculator-inputs">
        <div className="agi-ds-btn-row" role="group" aria-label="Start from an example">
          {EXAMPLES.map((example) => (
            <button
              type="button"
              key={example.label}
              className="agi-ds-btn"
              data-variant="secondary"
              onClick={() => setDraft(draftOf(example.workload))}
            >
              {example.label}
            </button>
          ))}
        </div>
        {FIELDS.map((field) => {
          const id = `${baseId}-${field.key}`;
          return (
            <div key={field.key} className="agi-ds-field">
              <label htmlFor={id} className="agi-ds-field-label">
                {field.label}
              </label>
              <input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                className="agi-ds-input"
                value={draft[field.key]}
                aria-describedby={`${id}-hint`}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                }
              />
              <p id={`${id}-hint`} className="agi-ds-hint">
                {field.hint}
              </p>
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        <DataTable
          caption="Estimated monthly API cost by model, lowest first"
          rowHeading="Model"
          columns={[
            { key: 'developer', label: 'Developer' },
            { key: 'cost', label: 'Cost per month', numeric: true },
          ]}
          rows={rows.map(({ model, cost, fits }) => ({
            id: model.id,
            heading: model.name,
            cells: {
              developer: model.developer,
              cost: fits ? money(cost) : 'Prompt is too long for this model',
            },
          }))}
        />
      </div>
    </div>
  );
}

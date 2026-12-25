'use client';

import { useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import { monthlyApiCost, type ApiWorkload } from '@/lib/models/api-cost';
import type { PublicModel } from '@/lib/models/public-models';
import styles from './cost-calculator.module.css';
import { useRowTravel } from './useRowTravel';

export type CalculatorModel = Pick<
  PublicModel,
  'id' | 'name' | 'developer' | 'developerId' | 'price' | 'longPromptTiers' | 'contextWindow'
>;

/** A plan's fixed monthly price, set in the ranking as a line to read costs against. */
export interface PlanLine {
  readonly label: string;
  readonly monthlyUsd: number;
}

const PLAN_ROW = 'plan';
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

const COUNT = new Intl.NumberFormat('en-US');
const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function money(amount: number): string {
  if (amount > 0 && amount < SMALLEST_SHOWN_USD) return `Under ${USD.format(SMALLEST_SHOWN_USD)}`;
  return USD.format(amount);
}

const firstExample = EXAMPLES[0]!.workload;

function draftOf(workload: ApiWorkload): Record<keyof ApiWorkload, string> {
  return {
    inputTokens: COUNT.format(workload.inputTokens),
    outputTokens: COUNT.format(workload.outputTokens),
    requestsPerMonth: COUNT.format(workload.requestsPerMonth),
    cachedShare: String(workload.cachedShare * PERCENT),
  };
}

function parseField(field: Field, draft: string): number {
  const value = Number(draft.replace(/[,\s]/gu, ''));
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, field.max) / field.scale;
}

/** What the field counts as, in the way the examples are written. */
function readBack(field: Field, draft: string): string {
  const value = parseField(field, draft) * field.scale;
  return field.scale === PERCENT ? String(Math.round(value)) : COUNT.format(value);
}

export function CostCalculator({
  models,
  plan,
}: {
  models: readonly CalculatorModel[];
  plan: PlanLine;
}) {
  const baseId = useId();
  const [draft, setDraft] = useState(() => draftOf(firstExample));
  const body = useRef<HTMLTableSectionElement>(null);

  const { ranked, tooLong, under } = useMemo(() => {
    const workload = Object.fromEntries(
      FIELDS.map((field) => [field.key, parseField(field, draft[field.key])]),
    ) as unknown as ApiWorkload;
    const promptAndReply = workload.inputTokens + workload.outputTokens;
    const costed = models
      .map((model) => ({ model, cost: monthlyApiCost(model, workload) }))
      .sort((a, b) => a.cost - b.cost);
    const fitting = costed.filter(({ model }) => promptAndReply <= model.contextWindow);
    return {
      ranked: fitting,
      tooLong: costed.filter(({ model }) => promptAndReply > model.contextWindow),
      under: fitting.filter(({ cost }) => cost < plan.monthlyUsd).length,
    };
  }, [draft, models, plan.monthlyUsd]);

  const highest = Math.max(plan.monthlyUsd, ...ranked.map(({ cost }) => cost));
  const lowest = ranked[0];
  const order = [
    ...ranked.slice(0, under).map(({ model }) => model.id),
    PLAN_ROW,
    ...ranked.slice(under).map(({ model }) => model.id),
  ].join(' ');
  useRowTravel(body, order);

  const modelRow = ({ model, cost }: { model: CalculatorModel; cost: number }) => (
    <tr
      key={model.id}
      data-row={model.id}
      data-lowest={model === lowest?.model || undefined}
      style={{ '--share': highest > 0 ? cost / highest : 0 } as CSSProperties}
    >
      <th scope="row">
        <CompanyMark company={model.developerId} size={18} className={styles['mark']} />
        <span>
          {model.name} <span className={styles['developer']}>{model.developer}</span>
        </span>
      </th>
      <td className={styles['bar']} aria-hidden="true" />
      <td className={styles['cost']}>{money(cost)}</td>
    </tr>
  );

  const example = EXAMPLES.find(({ workload }) =>
    FIELDS.every(({ key }) => draftOf(workload)[key] === draft[key]),
  );

  return (
    <div className={styles['calculator']}>
      <form className={styles['inputs']} onSubmit={(event) => event.preventDefault()}>
        <div
          className={`s-seg ${styles['examples']}`}
          role="group"
          aria-label="Start from an example"
        >
          {EXAMPLES.map((entry) => (
            <button
              type="button"
              key={entry.label}
              className="s-seg-item"
              aria-pressed={entry === example}
              onClick={() => setDraft(draftOf(entry.workload))}
            >
              {entry.label}
            </button>
          ))}
        </div>
        {FIELDS.map((field) => {
          const id = `${baseId}-${field.key}`;
          return (
            <div key={field.key} className={styles['field']}>
              <label htmlFor={id}>{field.label}</label>
              <input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                className="s-input"
                value={draft[field.key]}
                aria-describedby={`${id}-hint`}
                onFocus={(event) => event.target.select()}
                onBlur={() =>
                  setDraft((current) => ({
                    ...current,
                    [field.key]: readBack(field, current[field.key]),
                  }))
                }
                onChange={(event) =>
                  setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                }
              />
              <p id={`${id}-hint`}>{field.hint}</p>
            </div>
          );
        })}
      </form>

      <div className={styles['result']}>
        <p className={styles['answer']} aria-live="polite">
          {lowest ? (
            <>
              <span className={styles['answerCost']}>{money(lowest.cost)}</span>
              <span>a month at the lowest, with {lowest.model.name}</span>
            </>
          ) : (
            <span>No model here takes a prompt that long.</span>
          )}
        </p>
        <table className={styles['table']}>
          <caption className="sr-only">Estimated monthly API cost by model, lowest first</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Model</th>
              <td />
              <th scope="col">Cost per month</th>
            </tr>
          </thead>
          <tbody ref={body}>
            {ranked.slice(0, under).map(modelRow)}
            <tr
              key={PLAN_ROW}
              data-row={PLAN_ROW}
              className={styles['plan']}
              style={{ '--share': plan.monthlyUsd / highest } as CSSProperties}
            >
              <th scope="row">
                <span>
                  {plan.label} plan <span className={styles['developer']}>fixed price</span>
                </span>
              </th>
              <td className={styles['bar']} aria-hidden="true" />
              <td className={styles['cost']}>{money(plan.monthlyUsd)}</td>
            </tr>
            {ranked.slice(under).map(modelRow)}
            {tooLong.map(({ model }) => (
              <tr key={model.id} data-row={model.id} data-too-long="">
                <th scope="row">
                  <CompanyMark company={model.developerId} size={18} className={styles['mark']} />
                  <span>
                    {model.name} <span className={styles['developer']}>{model.developer}</span>
                  </span>
                </th>
                <td colSpan={2} className={styles['cost']}>
                  Prompt is too long for this model
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

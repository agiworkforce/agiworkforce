'use client';

import { useId, useState, type CSSProperties } from 'react';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './model-table.module.css';

export interface ListedModel {
  id: string;
  name: string;
  developer: string;
  developerId: string;
  openWeight: boolean;
  context: string;
  reads: string;
  input: number;
  output: number;
}

export interface ListedGroup {
  id: string;
  label: string;
  summary: string;
  plans: string;
  models: readonly ListedModel[];
}

const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 3,
});
const TIMES = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 });

function Price({ value, against }: { value: number; against: number | undefined }) {
  return (
    <span className={styles['price']}>
      {against ? (
        <span className={styles['times']} key={against}>
          {TIMES.format(value / against)}x
        </span>
      ) : null}
      {USD.format(value)}
    </span>
  );
}

/**
 * Every model in its plan's group, each row ruled to the length of its output price. Choosing a model makes it the
 * measure: each other price also reads as a multiple of that model's.
 */
export function ModelTable({ groups }: { groups: readonly ListedGroup[] }) {
  const id = useId();
  const [measure, setMeasure] = useState<string | null>(null);
  const models = groups.flatMap((group) => group.models);
  const against = models.find((model) => model.id === measure);
  const highest = Math.max(...models.map((model) => model.output));

  return (
    <div className={styles['index']} data-measuring={against ? '' : undefined}>
      <div className={styles['bar']}>
        <p className={styles['status']} aria-live="polite" id={`${id}-how`}>
          {against ? (
            <>
              Prices against <strong>{against.name}</strong>
            </>
          ) : (
            'Choose a model to measure the others against its price.'
          )}
          {against ? (
            <button type="button" onClick={() => setMeasure(null)}>
              Clear
            </button>
          ) : null}
        </p>
        <div className={styles['columns']} aria-hidden="true">
          <span>Model</span>
          <span>Context window</span>
          <span>Reads</span>
          <span>Input per 1M tokens</span>
          <span>Output per 1M tokens</span>
        </div>
      </div>

      {groups.map((group) => (
        <section
          key={group.id}
          id={group.id}
          className={styles['group']}
          aria-labelledby={`models-${group.id}`}
        >
          <div className={styles['tier']}>
            <h2 className="s-h3" id={`models-${group.id}`}>
              {group.label}
            </h2>
            <p>{group.summary}</p>
            <p className={styles['plans']}>{group.plans}</p>
          </div>
          <table className={styles['table']}>
            <caption className="sr-only">
              {group.label}: developer, context window, inputs and API price
            </caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Context window</th>
                <th scope="col">Reads</th>
                <th scope="col">Input per 1M tokens</th>
                <th scope="col">Output per 1M tokens</th>
              </tr>
            </thead>
            <tbody>
              {group.models.map((model) => (
                <tr
                  key={model.id}
                  data-measure={model.id === measure || undefined}
                  style={{ '--share': model.output / highest } as CSSProperties}
                >
                  <th scope="row">
                    <CompanyMark company={model.developerId} size={20} className={styles['mark']} />
                    <span>
                      <button
                        type="button"
                        aria-pressed={model.id === measure}
                        aria-describedby={`${id}-how`}
                        onClick={() => setMeasure(model.id === measure ? null : model.id)}
                      >
                        {model.name}
                      </button>
                      <span className={styles['developer']}>
                        {model.developer}
                        {model.openWeight ? ', open weights' : ''}
                      </span>
                    </span>
                  </th>
                  <td className={styles['context']}>
                    <span className={styles['unit']}>Context </span>
                    {model.context}
                  </td>
                  <td className={styles['reads']}>{model.reads}</td>
                  <td className={styles['money']}>
                    <span className={styles['unit']}>Input </span>
                    <Price value={model.input} against={against?.input} />
                  </td>
                  <td className={styles['money']}>
                    <span className={styles['unit']}>Output </span>
                    <Price value={model.output} against={against?.output} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

'use client';

import { useId, useState, type CSSProperties } from 'react';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './model-index.module.css';

export interface IndexedModel {
  id: string;
  name: string;
  developer: string;
  developerId: string;
  context: string;
  contextShare: number;
  input: string;
  output: string;
  reads: string;
  plans: string;
}

/** Every model, set as one running line of names. Pointing at a name or choosing it states its facts. */
export function ModelIndex({
  models,
  initial,
}: {
  models: readonly IndexedModel[];
  initial: string;
}) {
  const name = useId();
  const [chosen, setChosen] = useState(initial);
  const [near, setNear] = useState<string | null>(null);
  const model = models.find((entry) => entry.id === (near ?? chosen)) ?? models[0];
  if (!model) return null;

  return (
    <div className={styles['index']} style={{ '--share': model.contextShare } as CSSProperties}>
      <div
        className={styles['names']}
        role="radiogroup"
        aria-label="Choose a model to see its limits and prices"
        onPointerLeave={() => setNear(null)}
      >
        {models.map((entry) => (
          <label
            key={entry.id}
            className={styles['name']}
            data-on={entry.id === model.id || undefined}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setNear(entry.id);
            }}
          >
            <input
              type="radio"
              name={name}
              value={entry.id}
              checked={entry.id === chosen}
              onChange={() => {
                setChosen(entry.id);
                setNear(null);
              }}
            />
            <CompanyMark company={entry.developerId} className={styles['mark']} />
            {entry.name}
          </label>
        ))}
      </div>
      <dl className={styles['facts']} aria-live="polite">
        <div className={styles['who']}>
          <dt>{model.developer}</dt>
          <dd key={model.id}>{model.name}</dd>
        </div>
        <div>
          <dt>Context window</dt>
          <dd key={`${model.id}-c`}>{model.context}</dd>
          <span className={styles['meter']} aria-hidden="true" />
        </div>
        <div>
          <dt>Per 1M tokens in, out</dt>
          <dd key={`${model.id}-p`}>
            {model.input} <span>/</span> {model.output}
          </dd>
        </div>
        <div>
          <dt>Reads {model.reads}</dt>
          <dd className={styles['plans']} key={`${model.id}-l`}>
            {model.plans}
          </dd>
        </div>
      </dl>
    </div>
  );
}

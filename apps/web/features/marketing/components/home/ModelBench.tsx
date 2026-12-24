'use client';

import { useId, useState, type CSSProperties } from 'react';

export interface BenchModel {
  readonly id: string;
  readonly name: string;
  readonly developer: string;
  readonly contextWindow: number;
  readonly inputCost: number;
  readonly outputCost: number;
  readonly reads: string;
  readonly plans: string;
}

export interface BenchGroup {
  readonly id: string;
  readonly label: string;
  readonly models: readonly BenchModel[];
}

type Measure = 'contextWindow' | 'inputCost' | 'outputCost';

const TOKENS = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 3,
});

/** Where a value sits between the lowest and highest in the list, on a logarithmic scale. */
function position(models: readonly BenchModel[], measure: Measure, value: number): number {
  const logs = models.map((model) => Math.log(model[measure]));
  const low = Math.min(...logs);
  const high = Math.max(...logs);
  return high === low ? 0 : (Math.log(value) - low) / (high - low);
}

/**
 * Pick a model and read what the catalog knows about it. It shows facts and
 * never a sample answer, because an invented answer would say something about a
 * model that nobody checked.
 */
export function ModelBench({
  groups,
  initialId,
}: {
  groups: readonly BenchGroup[];
  initialId: string;
}) {
  const name = useId();
  const models = groups.flatMap((group) => group.models);
  const [selectedId, setSelectedId] = useState(initialId);
  const selected = models.find((model) => model.id === selectedId) ?? models[0];
  if (!selected) return null;

  const readings: readonly { label: string; value: string; measure: Measure }[] = [
    {
      label: 'Context window',
      value: `${TOKENS.format(selected.contextWindow)} tokens`,
      measure: 'contextWindow',
    },
    {
      label: 'Input, per 1M tokens',
      value: USD.format(selected.inputCost),
      measure: 'inputCost',
    },
    {
      label: 'Output, per 1M tokens',
      value: USD.format(selected.outputCost),
      measure: 'outputCost',
    },
  ];

  return (
    <div className="agi-bench">
      <div className="agi-bench-readout" aria-live="polite">
        <p className="agi-bench-name">{selected.name}</p>
        <p className="agi-bench-by">
          {selected.developer}. Reads {selected.reads}.
        </p>
        <dl className="agi-bench-readings">
          {readings.map((reading) => (
            <div key={reading.measure}>
              <dt>{reading.label}</dt>
              <dd>{reading.value}</dd>
              <span
                className="agi-bench-scale"
                style={
                  {
                    '--at': position(models, reading.measure, selected[reading.measure]),
                  } as CSSProperties
                }
                aria-hidden="true"
              />
            </div>
          ))}
        </dl>
        <p className="agi-bench-plans">Included in: {selected.plans}</p>
      </div>
      <fieldset className="agi-bench-list">
        <legend className="sr-only">Choose a model to see its limits and price</legend>
        {groups.map((group) => (
          <div className="agi-bench-group" key={group.id}>
            <p className="agi-bench-group-label" id={`${name}-${group.id}`}>
              {group.label}
            </p>
            {group.models.map((model) => (
              <label className="agi-bench-option" key={model.id}>
                <input
                  type="radio"
                  name={name}
                  value={model.id}
                  checked={model.id === selected.id}
                  onChange={() => setSelectedId(model.id)}
                />
                <span>{model.name}</span>
              </label>
            ))}
          </div>
        ))}
      </fieldset>
    </div>
  );
}

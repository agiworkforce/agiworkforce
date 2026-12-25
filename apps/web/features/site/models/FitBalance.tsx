'use client';

import { useId, useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './versus.module.css';

export interface FitSide {
  id: string;
  name: string;
  company: string;
  reasons: readonly string[];
}

/**
 * The reasons to pick each app, as statements to tick. The mark on the line between the two moves
 * toward the side the reader's own ticks describe; it never starts anywhere but the middle.
 */
export function FitBalance({ sides }: { sides: readonly [FitSide, FitSide] }) {
  const name = useId();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const count = (side: FitSide) =>
    side.reasons.filter((reason) => ticked.has(`${side.id} ${reason}`)).length;
  const [left, right] = [count(sides[0]), count(sides[1])];
  const most = Math.max(...sides.map((side) => side.reasons.length));

  const toggle = (key: string) =>
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <div className={styles['balance']} style={{ '--lean': (right - left) / most } as CSSProperties}>
      {sides.map((side) => (
        <fieldset key={side.id} className={styles['side']}>
          <legend>
            <CompanyMark company={side.company} size={20} />
            <h3 className="s-h3">Pick {side.name} when</h3>
          </legend>
          {side.reasons.map((reason) => {
            const key = `${side.id} ${reason}`;
            return (
              <label key={reason} className={styles['reason']}>
                <input
                  type="checkbox"
                  name={name}
                  checked={ticked.has(key)}
                  onChange={() => toggle(key)}
                />
                <span className={styles['box']} aria-hidden="true">
                  <Check strokeWidth={3} />
                </span>
                {reason}
              </label>
            );
          })}
        </fieldset>
      ))}
      <p className={styles['verdict']} aria-live="polite">
        {ticked.size === 0
          ? 'Tick what is true for you.'
          : `You ticked ${left} of ${sides[0].reasons.length} for ${sides[0].name} and ${right} of ${sides[1].reasons.length} for ${sides[1].name}.`}
      </p>
      <span className={styles['beam']} aria-hidden="true" />
    </div>
  );
}

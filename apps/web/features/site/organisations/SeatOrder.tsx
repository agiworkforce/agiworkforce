'use client';

import { useId, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Action } from '@/features/site/components/Action';
import styles from './seats.module.css';

export interface SeatKind {
  id: string;
  name: string;
  price: number;
  includes: string;
}

function Digits({ value }: { value: string }) {
  return (
    <span className={styles['digits']}>
      {[...value].map((digit, index) => (
        <span key={`${value.length - index}${digit}`}>{digit}</span>
      ))}
    </span>
  );
}

/** Seats of two kinds, what they come to a month, and the way to the plan with that count in it. */
export function SeatOrder({
  caption,
  kinds,
  min,
  max,
  plansPath,
  plansAnchor,
  children,
}: {
  caption: string;
  kinds: readonly SeatKind[];
  min: number;
  max: number;
  plansPath: string;
  plansAnchor: string;
  children: ReactNode;
}) {
  const [counts, setCounts] = useState<readonly number[]>(() =>
    kinds.map((_, index) => (index === 0 ? min : 0)),
  );
  const field = useId();
  const seats = counts.reduce((sum, count) => sum + count, 0);
  const total = counts.reduce((sum, count, index) => sum + count * (kinds[index]?.price ?? 0), 0);

  const set = (index: number, next: number) =>
    setCounts((current) => {
      const others = current.reduce((sum, count, at) => (at === index ? sum : sum + count), 0);
      const lowest = Math.max(0, min - others);
      const wanted = Number.isFinite(next) ? Math.trunc(next) : lowest;
      return current.with(index, Math.min(Math.max(wanted, lowest), max - others));
    });

  return (
    <section className={styles['order']} aria-label={caption}>
      {kinds.map((kind, index) => {
        const count = counts[index] ?? 0;
        const others = seats - count;
        return (
          <div className={styles['kind']} key={kind.id}>
            <div>
              <h2 className={styles['kindName']}>
                <label htmlFor={`${field}${kind.id}`}>{kind.name} seat</label>
              </h2>
              <p>{kind.includes}</p>
              <p className={styles['price']}>${kind.price} per seat, per month</p>
            </div>
            <div className={styles['stepper']}>
              <button
                type="button"
                aria-label={`One ${kind.name} seat fewer`}
                disabled={count <= Math.max(0, min - others)}
                onClick={() => set(index, count - 1)}
              >
                <Minus size={18} aria-hidden="true" />
              </button>
              <input
                id={`${field}${kind.id}`}
                type="number"
                inputMode="numeric"
                min={Math.max(0, min - others)}
                max={max - others}
                value={count}
                onChange={(event) => set(index, event.target.valueAsNumber)}
              />
              <button
                type="button"
                aria-label={`One ${kind.name} seat more`}
                disabled={seats >= max}
                onClick={() => set(index, count + 1)}
              >
                <Plus size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
      <output className={styles['total']} htmlFor={kinds.map((kind) => field + kind.id).join(' ')}>
        <span>{seats} seats a month</span>
        <strong>
          <span className={styles['spoken']}>${total.toLocaleString('en-US')}</span>
          <span aria-hidden="true">
            <Digits value={`$${total.toLocaleString('en-US')}`} />
          </span>
        </strong>
      </output>
      <div className="s-actions">
        <Action href={`${plansPath}${seats === min ? '' : `?seats=${seats}`}#${plansAnchor}`} arrow>
          Choose Team seats
        </Action>
        {children}
      </div>
    </section>
  );
}

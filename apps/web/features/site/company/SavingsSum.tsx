'use client';

import { useId, useState } from 'react';
import styles from './savings-sum.module.css';

const MONTHS = 12;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const FIELDS = [
  { key: 'count', label: 'Subscriptions you can cancel', money: false },
  { key: 'price', label: 'Each costs a month', money: true },
  { key: 'replacement', label: 'The plan that replaces them', money: true },
  { key: 'extra', label: 'Extra usage and storage', money: true },
] as const;

type Key = (typeof FIELDS)[number]['key'];

const amount = (text: string) => {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

/** The article's sum, with the reader's own numbers. It starts from the inputs the article assumes. */
export function SavingsSum({
  count,
  price,
  replacement,
}: {
  count: number;
  price: number;
  replacement: number;
}) {
  const id = useId();
  const [typed, setTyped] = useState<Record<Key, string>>({
    count: String(count),
    price: String(price),
    replacement: String(replacement),
    extra: '0',
  });
  const difference =
    amount(typed.count) * amount(typed.price) - amount(typed.replacement) - amount(typed.extra);

  return (
    <form
      className={styles['sum']}
      aria-labelledby={`${id}-title`}
      onSubmit={(event) => event.preventDefault()}
    >
      <p id={`${id}-title`} className={styles['title']}>
        Your own numbers
      </p>
      <div className={styles['fields']}>
        {FIELDS.map((field) => (
          <label key={field.key} data-money={field.money || undefined}>
            <span>{field.label}</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={field.money ? 'any' : 1}
              value={typed[field.key]}
              onChange={(event) => setTyped((now) => ({ ...now, [field.key]: event.target.value }))}
            />
          </label>
        ))}
      </div>
      <output className={styles['result']}>
        <strong>{usd.format(Math.abs(difference))}</strong>
        <span>
          {difference < 0 ? 'more' : 'less'} a month, or {usd.format(Math.abs(difference) * MONTHS)}{' '}
          over twelve months, before tax.
        </span>
      </output>
    </form>
  );
}

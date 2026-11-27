'use client';

import { useId, useState } from 'react';
import {
  CURRENCY_TABLE_AMOUNT_COLUMN,
  CURRENCY_TABLE_NAME_COLUMN,
  convertCurrencyField,
  groupedNumberText,
  plainNumberInput,
  type CurrencyConverterView,
  type CurrencyTableView,
} from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';

type Side = 'from' | 'to';

export function currencyFieldLabel(code: string): string {
  return `Amount in ${code}`;
}

function AmountField({
  id,
  code,
  value,
  digits,
  editing,
  onEdit,
  onChange,
}: {
  id: string;
  code: string;
  value: string;
  digits: number;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className={cn(
        'flex h-11 min-w-0 items-center gap-2 rounded-xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-base)] px-3',
        'focus-within:ring-2 focus-within:ring-[var(--chat-focus-ring)]',
      )}
    >
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={currencyFieldLabel(code)}
        value={editing ? value : groupedNumberText(value, digits)}
        onFocus={() => onEdit(true)}
        onBlur={() => onEdit(false)}
        onChange={(event) => onChange(plainNumberInput(event.target.value))}
        className="min-w-0 flex-1 bg-transparent text-base tabular-nums text-[color:var(--chat-text-primary)] outline-none"
      />
      <label htmlFor={id} className="shrink-0 text-base text-[color:var(--chat-text-secondary)]">
        {code}
      </label>
    </div>
  );
}

function Converter({ converter }: { converter: CurrencyConverterView }) {
  const baseId = useId().replace(/:/g, '');
  const [values, setValues] = useState({ from: converter.fromValue, to: converter.toValue });
  const [editing, setEditing] = useState<Side | null>(null);
  const edit = (side: Side) => (next: boolean) =>
    setEditing((current) => (next ? side : current === side ? null : current));

  return (
    <div data-testid="currency-converter" className="grid min-w-0 grid-cols-2 gap-3">
      <AmountField
        id={`${baseId}-from`}
        code={converter.from}
        value={values.from}
        digits={converter.fromDigits}
        editing={editing === 'from'}
        onEdit={edit('from')}
        onChange={(from) =>
          setValues({ from, to: convertCurrencyField(from, converter.rate, converter.toDigits) })
        }
      />
      <AmountField
        id={`${baseId}-to`}
        code={converter.to}
        value={values.to}
        digits={converter.toDigits}
        editing={editing === 'to'}
        onEdit={edit('to')}
        onChange={(to) =>
          setValues({
            to,
            from: convertCurrencyField(to, 1 / converter.rate, converter.fromDigits),
          })
        }
      />
    </div>
  );
}

export function CurrencyCard({ view }: { view: CurrencyTableView }) {
  return (
    <section
      aria-label={view.label}
      data-testid="currency-card"
      className="my-3 flex min-w-0 flex-col gap-3 text-base leading-[26px] text-[color:var(--chat-text-primary)]"
    >
      <p>{view.lead}</p>
      <div className="min-w-0 overflow-x-auto">
        <table data-testid="currency-table" className="w-full border-collapse text-start">
          <thead>
            <tr className="border-b border-[var(--chat-border-strong)]">
              <th scope="col" className="py-2 pe-4 text-start font-semibold">
                {CURRENCY_TABLE_NAME_COLUMN}
              </th>
              <th scope="col" className="py-2 pe-4 text-end font-semibold">
                {CURRENCY_TABLE_AMOUNT_COLUMN}
              </th>
              <th scope="col" className="py-2 text-end font-semibold">
                {view.rateColumn}
              </th>
            </tr>
          </thead>
          <tbody>
            {view.rows.map((row) => (
              <tr
                key={row.code}
                data-testid="currency-row"
                className="border-b border-[var(--chat-border)] last:border-b-0"
              >
                <th scope="row" className="py-2 pe-4 text-start font-normal">
                  {row.flag ? <span aria-hidden="true">{row.flag} </span> : null}
                  {row.name}
                </th>
                <td className="whitespace-nowrap py-2 pe-4 text-end tabular-nums">{row.amount}</td>
                <td className="whitespace-nowrap py-2 text-end tabular-nums">{row.rate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Converter converter={view.converter} />
      <p className="text-[color:var(--chat-text-secondary)]">{view.source}</p>
    </section>
  );
}

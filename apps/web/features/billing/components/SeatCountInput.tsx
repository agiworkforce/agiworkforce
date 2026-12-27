'use client';

import { useState } from 'react';

interface SeatCountInputProps {
  id: string;
  className?: string;
  min: number;
  max: number;
  value: number;
  onChange: (seats: number) => void;
}

/**
 * A seat count that can be emptied and typed over. What it reports is always inside the limits,
 * so a total beside it is one that can be bought. Text below the minimum stays as typed until
 * the field is left, because it may be the start of a longer number.
 */
export function SeatCountInput({ id, className, min, max, value, onChange }: SeatCountInputProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      id={id}
      className={className}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      value={typed ?? value}
      onChange={(event) => {
        const seats = Number.parseInt(event.target.value, 10);
        setTyped(seats > max ? null : event.target.value);
        onChange(Number.isFinite(seats) ? Math.min(Math.max(seats, min), max) : min);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

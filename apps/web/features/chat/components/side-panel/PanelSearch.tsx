'use client';

import { useId } from 'react';
import { Search } from '@agiworkforce/icons';

export function PanelSearch({
  label,
  value,
  onChange,
  onSubmit,
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <form
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}
    >
      <Search
        className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--chat-text-muted)]"
        aria-hidden="true"
      />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        value={value}
        placeholder={label}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-md bg-[var(--chat-surface-hover)] pe-2.5 ps-9 text-[14px] text-[var(--chat-text-primary)] outline-none placeholder:text-[var(--chat-text-muted)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-11"
      />
    </form>
  );
}

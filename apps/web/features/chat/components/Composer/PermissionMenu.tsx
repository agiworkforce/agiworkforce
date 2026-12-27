'use client';

import type { ReactNode } from 'react';
import {
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from '@agiworkforce/ui';

export interface PermissionMenuRow<Value extends string> {
  value: Value;
  label: string;
  hint: string;
}

export interface PermissionMenuContentProps<Value extends string> {
  heading: string;
  rows: readonly PermissionMenuRow<Value>[];
  /** Rows of their own below the note and a line. */
  moreRows?: readonly PermissionMenuRow<Value>[];
  value: Value | null;
  note?: ReactNode;
  disabled?: boolean;
  align?: 'start' | 'end';
  collisionPadding?: number | Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>;
  onChange: (value: Value) => void;
}

/** The list behind the permission word under the message box, the same in Home and Code. */
export function PermissionMenuContent<Value extends string>({
  heading,
  rows,
  moreRows = [],
  value,
  note,
  disabled = false,
  align = 'end',
  collisionPadding,
  onChange,
}: PermissionMenuContentProps<Value>) {
  const all = [...rows, ...moreRows];
  const item = (row: PermissionMenuRow<Value>) => (
    <DropdownMenuRadioItem key={row.value} value={row.value} disabled={disabled}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm text-foreground">{row.label}</span>
        <span className="text-xs text-muted-foreground">{row.hint}</span>
      </span>
      <DropdownMenuShortcut className="self-start ps-3 pointer-coarse:hidden" aria-hidden="true">
        {all.indexOf(row) + 1}
      </DropdownMenuShortcut>
    </DropdownMenuRadioItem>
  );

  return (
    <DropdownMenuContent
      align={align}
      side="top"
      className="w-72"
      {...(collisionPadding === undefined ? {} : { collisionPadding })}
    >
      <DropdownMenuLabel>{heading}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={value ?? ''}
        onValueChange={(next) => {
          const row = all.find((candidate) => candidate.value === next);
          if (row && row.value !== value) onChange(row.value);
        }}
      >
        {rows.map(item)}
        {note && <p className="px-2 pb-1.5 pt-1 text-xs text-muted-foreground">{note}</p>}
        {moreRows.length > 0 && (
          <>
            <DropdownMenuSeparator />
            {moreRows.map(item)}
          </>
        )}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  );
}

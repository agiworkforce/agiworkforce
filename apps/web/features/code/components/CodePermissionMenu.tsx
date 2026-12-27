'use client';

import type { Icon } from '@agiworkforce/icons';
import { DropdownMenu, DropdownMenuTrigger } from '@agiworkforce/ui';
import {
  BOX_ROW_GLYPH_CLASS,
  BOX_ROW_ITEM_CLASS,
} from '@features/chat/components/Composer/message-box';
import {
  PermissionMenuContent,
  type PermissionMenuRow,
} from '@features/chat/components/Composer/PermissionMenu';
import { cn } from '@shared/lib/utils';
import { menuCollisionPadding } from './menu-collision-padding';

export interface CodePermissionRow<Value extends string> extends PermissionMenuRow<Value> {
  /** Stands for the choice in the row under the box, where there is no room for its word. */
  icon: Icon;
}

export interface CodePermissionMenuProps<Value extends string> {
  heading: string;
  rows: readonly CodePermissionRow<Value>[];
  value: Value;
  /** What the button is called: the group and the choice in force. */
  name: string;
  title?: string;
  warning?: boolean;
  disabled?: boolean;
  shortcut?: { keys: string; hint: string };
  /** The choice belongs to where Code works, on the left of the row, with its picture in view. */
  place?: boolean;
  onChange: (value: Value) => void;
}

/** One choice in the row under the message box: a word that opens a row for each answer, with what it does. */
export function CodePermissionMenu<Value extends string>({
  heading,
  rows,
  value,
  name,
  title,
  warning = false,
  disabled = false,
  shortcut,
  place = false,
  onChange,
}: CodePermissionMenuProps<Value>) {
  const current = rows.find((row) => row.value === value);
  const CurrentGlyph = current?.icon;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            BOX_ROW_ITEM_CLASS,
            place && 'min-w-0 shrink',
            warning && 'text-warning-text hover:text-warning-text',
          )}
          disabled={disabled}
          aria-label={name}
          title={title ?? current?.hint}
        >
          {CurrentGlyph && (
            <CurrentGlyph
              className={cn(BOX_ROW_GLYPH_CLASS, !place && 'hidden @max-[32.5rem]:block')}
              aria-hidden="true"
            />
          )}
          {current && (
            <span className={cn('truncate @max-[32.5rem]:hidden', place && 'max-w-44')}>
              {current.label}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <PermissionMenuContent
        heading={heading}
        rows={rows}
        value={value}
        align={place ? 'start' : 'end'}
        collisionPadding={menuCollisionPadding()}
        {...(shortcut
          ? {
              note: (
                <>
                  <kbd className="font-[inherit] text-foreground">{shortcut.keys}</kbd>{' '}
                  {shortcut.hint}
                </>
              ),
            }
          : {})}
        onChange={onChange}
      />
    </DropdownMenu>
  );
}

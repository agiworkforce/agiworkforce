'use client';

import { Check, ChevronDown, type Icon } from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  Spinner,
} from '@agiworkforce/ui';
import { menuCollisionPadding } from './menu-collision-padding';
import styles from './CodePermissionMenu.module.css';

const TRIGGER_GLYPH = 15;
const ROW_GLYPH = 16;
const CHEVRON = 13;
const MENU_OFFSET = 8;

export interface CodePermissionRow<Value extends string> {
  value: Value;
  label: string;
  hint: string;
  icon: Icon;
  /** Opens a group of its own, under this line. */
  heading?: string;
}

export interface CodePermissionMenuProps<Value extends string> {
  heading: string;
  rows: readonly CodePermissionRow<Value>[];
  /** Null until the saved choice is read. */
  value: Value | null;
  /** What the button is called: the group and the choice in force. */
  name: string;
  title?: string;
  warning?: boolean;
  busy?: boolean;
  disabled?: boolean;
  shortcut?: { keys: string; hint: string };
  onChange: (value: Value) => void;
}

/** How much the agent asks before it acts: one row for each choice, each with what it does. */
export function CodePermissionMenu<Value extends string>({
  heading,
  rows,
  value,
  name,
  title,
  warning = false,
  busy = false,
  disabled = false,
  shortcut,
  onChange,
}: CodePermissionMenuProps<Value>) {
  const current = rows.find((row) => row.value === value);
  const CurrentGlyph = current?.icon;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`${styles['trigger']} ${warning ? styles['triggerWarning'] : ''}`}
          disabled={disabled}
          aria-label={name}
          aria-busy={value === null}
          {...(title ? { title } : {})}
        >
          {CurrentGlyph && <CurrentGlyph size={TRIGGER_GLYPH} aria-hidden="true" />}
          {current && <span className={styles['triggerText']}>{current.label}</span>}
          {busy || value === null ? (
            <Spinner size="sm" aria-label={value === null ? heading : undefined} />
          ) : (
            <span className={styles['chevron']}>
              <ChevronDown size={CHEVRON} aria-hidden="true" />
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side="top"
        sideOffset={MENU_OFFSET}
        collisionPadding={menuCollisionPadding()}
        className={styles['menu']}
      >
        <DropdownMenuLabel className={styles['heading']}>{heading}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value ?? ''}
          onValueChange={(next) => {
            const row = rows.find((candidate) => candidate.value === next);
            if (row) onChange(row.value);
          }}
        >
          {rows.map((row, index) => (
            <div key={row.value}>
              {row.heading && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className={styles['heading']}>{row.heading}</DropdownMenuLabel>
                </>
              )}
              <DropdownMenuRadioItem value={row.value} className={styles['row']}>
                <row.icon size={ROW_GLYPH} aria-hidden="true" className={styles['glyph']} />
                <span className={styles['text']}>
                  <span className={styles['label']}>{row.label}</span>
                  <span className={styles['hint']}>{row.hint}</span>
                </span>
                {row.value === value && (
                  <span className={styles['tick']}>
                    <Check size={TRIGGER_GLYPH} aria-hidden="true" />
                  </span>
                )}
                <DropdownMenuShortcut className={styles['key']} aria-hidden="true">
                  {index + 1}
                </DropdownMenuShortcut>
              </DropdownMenuRadioItem>
            </div>
          ))}
        </DropdownMenuRadioGroup>
        {shortcut && (
          <p className={styles['shortcut']}>
            <kbd className={styles['key']}>{shortcut.keys}</kbd>
            {shortcut.hint}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

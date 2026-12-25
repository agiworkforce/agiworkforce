'use client';

import type { ReactNode } from 'react';
import { ChevronDown, type Icon } from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@agiworkforce/ui';
import { menuCollisionPadding } from './menu-collision-padding';
import styles from './CodeMessageBox.module.css';

const TRIGGER_GLYPH = 14;
const ROW_GLYPH = 16;
const MENU_OFFSET = 8;

export interface CodeSendChoice {
  id: string;
  label: string;
  hint: string;
  icon: Icon;
  /** The key as the person reads it. */
  keys: string;
  keyShortcuts?: string;
  onSelect: () => void;
}

/** What Send can do with this message, each with its key. */
export function CodeSendMenu({
  label,
  choices,
  disabled,
  onCloseAutoFocus,
}: {
  label: string;
  choices: readonly CodeSendChoice[];
  disabled: boolean;
  onCloseAutoFocus?: (event: Event) => void;
}): ReactNode {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={styles['iconButton']}
          disabled={disabled}
          aria-label={label}
          title={label}
        >
          <ChevronDown size={TRIGGER_GLYPH} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="top"
        sideOffset={MENU_OFFSET}
        collisionPadding={menuCollisionPadding()}
        className={styles['menu']}
        {...(onCloseAutoFocus ? { onCloseAutoFocus } : {})}
      >
        {choices.map((choice) => (
          <DropdownMenuItem
            key={choice.id}
            className={styles['menuRow']}
            aria-label={choice.label}
            aria-description={choice.hint}
            {...(choice.keyShortcuts ? { 'aria-keyshortcuts': choice.keyShortcuts } : {})}
            onSelect={choice.onSelect}
          >
            <choice.icon size={ROW_GLYPH} aria-hidden="true" />
            <span className={styles['menuText']}>
              <span className={styles['menuLabel']}>{choice.label}</span>
              <span className={styles['menuHint']}>{choice.hint}</span>
            </span>
            <DropdownMenuShortcut className={styles['keys']} aria-hidden="true">
              {choice.keys}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

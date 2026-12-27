'use client';

import type { ReactNode } from 'react';
import { MoreHorizontal, type Icon } from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@agiworkforce/ui';
import { MESSAGE_BOX_BUTTON_CLASS } from '@features/chat/components/Composer/message-box';
import { menuCollisionPadding } from './menu-collision-padding';
import styles from './CodeSendMenu.module.css';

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
          className={MESSAGE_BOX_BUTTON_CLASS}
          disabled={disabled}
          aria-label={label}
          title={label}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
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
            <choice.icon className="h-4 w-4" aria-hidden="true" />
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

'use client';

import { useState } from 'react';
import { ChevronDown, Code2, Folder, Plus } from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@agiworkforce/ui';
import { CODE_COPY } from '../code-surface';
import { LOCAL_CODE_COPY, type LocalFolderChoice } from '../local-code';
import { menuCollisionPadding } from './menu-collision-padding';
import pageStyles from '../CloudCodePage.module.css';
import styles from './CodeStartHeading.module.css';

const ROW_GLYPH = 14;
const HEADING_CHEVRON = 18;
const MENU_OFFSET = 8;

export interface LocalFolderItemsProps {
  folders: readonly LocalFolderChoice[];
  selectedRootId: string | null;
  adding: boolean;
  onChoose: (rootId: string) => void;
  onAddFolder: () => void;
  onAddRepository: () => void;
  onCloseMenu: () => void;
}

/** The folders on this computer a session can start in, and the ways to add one. */
export function LocalFolderItems({
  folders,
  selectedRootId,
  adding,
  onChoose,
  onAddFolder,
  onAddRepository,
  onCloseMenu,
}: LocalFolderItemsProps) {
  return (
    <>
      <DropdownMenuRadioGroup value={selectedRootId ?? ''} onValueChange={onChoose}>
        {folders.map((choice) => {
          const secondary =
            choice.unavailable === null ? choice.branch : CODE_COPY.environmentFolderUnavailable;
          return (
            <DropdownMenuRadioItem key={choice.rootId} value={choice.rootId}>
              <span className={pageStyles['menuRowLabel']}>
                <span className={pageStyles['optionLabel']}>{choice.name}</span>
                {secondary && <span className={pageStyles['optionCopy']}>{secondary}</span>}
              </span>
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
      {[
        {
          id: 'folder',
          icon: Folder,
          label: adding ? LOCAL_CODE_COPY.addingFolder : LOCAL_CODE_COPY.addFolder,
          add: onAddFolder,
        },
        {
          id: 'repository',
          icon: Code2,
          label: LOCAL_CODE_COPY.addRepository,
          add: onAddRepository,
        },
      ].map((entry) => (
        <DropdownMenuItem
          key={entry.id}
          disabled={adding}
          onSelect={(event) => {
            event.preventDefault();
            onCloseMenu();
            entry.add();
          }}
        >
          <Plus size={ROW_GLYPH} aria-hidden="true" />
          <span className={pageStyles['menuRowLabel']}>{entry.label}</span>
        </DropdownMenuItem>
      ))}
    </>
  );
}

export interface CodeStartHeadingProps {
  /** The folder the session would start in, chosen inside the sentence. */
  folder: LocalFolderChoice | null;
  /** The repository a cloud session would clone, which the row under the message box changes. */
  repository: string | null;
  folders: Omit<LocalFolderItemsProps, 'selectedRootId' | 'onCloseMenu'>;
}

/** "What should we work on in <folder>?" */
export function CodeStartHeading({ folder, repository, folders }: CodeStartHeadingProps) {
  const [open, setOpen] = useState(false);
  if (folder === null) {
    return (
      <h2 className={styles['heading']}>
        {repository === null ? (
          CODE_COPY.homeGreeting
        ) : (
          <>
            {CODE_COPY.homeGreetingIn} <span className={styles['repository']}>{repository}</span>?
          </>
        )}
      </h2>
    );
  }
  return (
    <h2 className={styles['heading']}>
      {CODE_COPY.homeGreetingIn}{' '}
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={styles['folder']}
            aria-label={`${CODE_COPY.folderMenu}: ${folder.name}`}
            title={folder.name}
          >
            <span className={styles['folderName']}>{folder.name}</span>
            <ChevronDown size={HEADING_CHEVRON} aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="bottom"
          sideOffset={MENU_OFFSET}
          collisionPadding={menuCollisionPadding()}
          className={styles['menu']}
        >
          <DropdownMenuLabel>{CODE_COPY.environmentLocal}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <LocalFolderItems
            {...folders}
            selectedRootId={folder.rootId}
            onCloseMenu={() => setOpen(false)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      ?
    </h2>
  );
}

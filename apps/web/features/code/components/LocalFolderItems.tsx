'use client';

import { Code2, Folder, Plus } from '@agiworkforce/icons';
import { DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@agiworkforce/ui';
import { CODE_COPY } from '../code-surface';
import { LOCAL_CODE_COPY, type LocalFolderChoice } from '../local-code';
import pageStyles from '../CloudCodePage.module.css';

const ROW_GLYPH = 14;

export interface LocalFolderItemsProps {
  folders: readonly LocalFolderChoice[];
  selectedRootId: string | null;
  adding: boolean;
  onChoose: (rootId: string) => void;
  onAddFolder: () => void;
  onAddRepository: () => void;
  onCloseMenu: () => void;
}

/** The folders on this computer a chat can start in, and the ways to add one. */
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

'use client';

import { useState, type ReactNode } from 'react';
import { Folder, FolderOpen, SquarePen } from '@agiworkforce/icons';
import styles from './CodeRail.module.css';

const GLYPH_SIZE = 16;

/** A folder or repository, in the form a project has on Home: a row that opens, its sessions under its name. */
export function CodeRailProject({
  name,
  fullName,
  newLabel,
  onNew,
  children,
}: {
  name: string;
  /** Owner and name, where the row shows only the name. */
  fullName?: string;
  newLabel?: string;
  onNew?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const Glyph = open ? FolderOpen : Folder;
  return (
    <div role="group" aria-label={name} className={styles['project']}>
      <div className={styles['folder']}>
        <h4 className="contents">
          <button
            type="button"
            className={styles['folderToggle']}
            aria-expanded={open}
            title={fullName ?? name}
            onClick={() => setOpen(!open)}
          >
            <Glyph size={GLYPH_SIZE} aria-hidden="true" />
            <span className={styles['title']}>{name}</span>
          </button>
        </h4>
        {onNew && (
          <button
            type="button"
            className={`${styles['iconButton']} ${styles['folderAction']}`}
            aria-label={newLabel}
            title={newLabel}
            onClick={onNew}
          >
            <SquarePen size={GLYPH_SIZE} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && children}
    </div>
  );
}

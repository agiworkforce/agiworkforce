'use client';

import { useId, type MouseEvent, type ReactNode } from 'react';
import { Pin } from '@agiworkforce/icons';
import { RunningRing } from '@agiworkforce/ui';
import { formatRelativeTime } from '@shared/utils/format';
import { LOCAL_CODE_COPY, LOCAL_SESSION_MARKER_LABELS } from '../local-code';
import type { RailState } from '../code-rail-model';
import styles from './CodeRail.module.css';

const STATE_GLYPH_SIZE = 13;

export interface CodeRailRowProps {
  title: string;
  /** Where it came from and the like, which the row has no room to print. */
  hint?: string | undefined;
  state: RailState | null;
  updatedAt: string;
  age: string;
  selected: boolean;
  pinned?: boolean;
  archived?: boolean;
  /** The branch, folder or repository. */
  place: string | null;
  model?: { label: string } | null;
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  menu?: ReactNode;
}

/** One session on one line: its title, then its state or, on hover, its age. */
export function CodeRailRow({
  title,
  hint,
  state,
  updatedAt,
  age,
  selected,
  pinned = false,
  archived = false,
  place,
  model = null,
  onSelect,
  menu,
}: CodeRailRowProps) {
  const stateId = useId();
  const detailId = useId();
  const hasDetail = place !== null || model !== null;
  return (
    <div className={styles['item']} data-selected={selected || undefined}>
      <button
        type="button"
        className={styles['row']}
        data-marker={state ?? undefined}
        aria-label={title}
        aria-describedby={hasDetail ? `${stateId} ${detailId}` : stateId}
        aria-current={selected ? 'true' : undefined}
        title={[title, hint ?? place, model?.label].filter(Boolean).join('\n')}
        onClick={onSelect}
      >
        <span className={styles['title']} dir="auto">
          {title}
        </span>
        <span id={stateId} className={styles['aside']}>
          {pinned && (
            <>
              <Pin size={STATE_GLYPH_SIZE} aria-hidden="true" />
              <span className="sr-only">{LOCAL_CODE_COPY.pinnedLabel}</span>
            </>
          )}
          {state !== null ? (
            <span className={styles['state']}>
              {state === 'running' && <RunningRing />}
              <span className={state === 'running' ? 'sr-only' : undefined}>
                {LOCAL_SESSION_MARKER_LABELS[state]}
              </span>
            </span>
          ) : (
            <>
              {archived && <span>{LOCAL_CODE_COPY.archivedLabel}</span>}
              <time dateTime={updatedAt}>
                <span aria-hidden="true" className={styles['age']}>
                  {age}
                </span>
                <span className="sr-only">{formatRelativeTime(updatedAt)}</span>
              </time>
            </>
          )}
        </span>
        {hasDetail && (
          <span id={detailId} className="sr-only">
            {place}
            {place !== null && model !== null ? ', ' : null}
            {model?.label}
          </span>
        )}
      </button>
      {menu}
    </div>
  );
}

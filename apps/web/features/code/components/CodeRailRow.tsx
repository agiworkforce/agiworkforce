'use client';

import { useId, type MouseEvent, type ReactNode } from 'react';
import { CircleX, Pin } from '@agiworkforce/icons';
import { formatRelativeTime } from '@shared/utils/format';
import { LOCAL_CODE_COPY, LOCAL_SESSION_MARKER_LABELS } from '../local-code';
import type { RailState, RailTone } from '../code-rail-model';
import styles from './CodeRail.module.css';

const STATE_GLYPH_SIZE = 13;

function StateMark({ state }: { state: RailState }) {
  if (state === 'running') return <span className={styles['spinner']} aria-hidden="true" />;
  if (state === 'failed') {
    return <CircleX size={STATE_GLYPH_SIZE} className={styles['failedMark']} aria-hidden="true" />;
  }
  return <span className={styles['waitingDot']} aria-hidden="true" />;
}

export interface CodeRailRowProps {
  title: string;
  /** Where it came from and the like, which the row has no room to print. */
  hint?: string | undefined;
  state: RailState | null;
  updatedAt: string;
  age: string;
  tone: RailTone;
  selected: boolean;
  pinned?: boolean;
  archived?: boolean;
  /** The branch, folder or repository. */
  place: string | null;
  placeIsCode: boolean;
  model?: { label: string; mark: ReactNode } | null;
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  menu?: ReactNode;
}

/** One session: its title with its state or its age, then where it works and what answers it. */
export function CodeRailRow({
  title,
  hint,
  state,
  updatedAt,
  age,
  tone,
  selected,
  pinned = false,
  archived = false,
  place,
  placeIsCode,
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
        data-tone={selected ? 'strong' : tone}
        data-marker={state ?? undefined}
        aria-label={title}
        aria-describedby={hasDetail ? `${stateId} ${detailId}` : stateId}
        aria-current={selected ? 'true' : undefined}
        title={hint ? `${title}\n${hint}` : title}
        onClick={onSelect}
      >
        <span className={styles['lineOne']}>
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
                <StateMark state={state} />
                {LOCAL_SESSION_MARKER_LABELS[state]}
              </span>
            ) : (
              <>
                {archived && <span>{LOCAL_CODE_COPY.archivedLabel}</span>}
                <time dateTime={updatedAt}>
                  <span aria-hidden="true">{age}</span>
                  <span className="sr-only">{formatRelativeTime(updatedAt)}</span>
                </time>
              </>
            )}
          </span>
        </span>
        {hasDetail && (
          <span id={detailId} className={styles['lineTwo']}>
            {place !== null && (
              <span className={placeIsCode ? styles['placeCode'] : styles['place']}>
                <bdi>{place}</bdi>
              </span>
            )}
            {place !== null && model !== null && <span aria-hidden="true">·</span>}
            {model !== null && (
              <span className={styles['model']}>
                {model.mark}
                <span className={styles['modelName']}>{model.label}</span>
              </span>
            )}
          </span>
        )}
      </button>
      {menu}
    </div>
  );
}

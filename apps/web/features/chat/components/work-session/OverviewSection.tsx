'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ChevronRight } from '@agiworkforce/icons';
import { useUiTranslation } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { useSidePanelStore, type OverviewSectionId } from '../side-panel/side-panel-store';

interface SectionPlace {
  dragged: OverviewSectionId | null;
  over: OverviewSectionId | null;
}

interface SectionsState {
  shown: readonly OverviewSectionId[];
  place: SectionPlace;
  setPlace: (place: SectionPlace) => void;
  announce: (words: string) => void;
}

const NOTHING_DRAGGED: SectionPlace = { dragged: null, over: null };

const SectionsContext = createContext<SectionsState>({
  shown: [],
  place: NOTHING_DRAGGED,
  setPlace: () => undefined,
  announce: () => undefined,
});

/** The sections that have something to show, in the person's order. */
export function OverviewSections({
  sections,
}: {
  sections: Partial<Record<OverviewSectionId, ReactNode>>;
}) {
  const order = useSidePanelStore((state) => state.overviewOrder);
  const [place, setPlace] = useState(NOTHING_DRAGGED);
  const [announcement, announce] = useState('');
  const shown = order.filter((id) => Boolean(sections[id]));
  const shownKey = shown.join(' ');
  const value = useMemo(
    () => ({
      shown: shownKey.split(' ') as OverviewSectionId[],
      place,
      setPlace,
      announce,
    }),
    [place, shownKey],
  );
  return (
    <SectionsContext.Provider value={value}>
      {shown.map((id) => (
        <div
          key={id}
          className="border-t border-[var(--chat-border)] first:border-t-0"
          data-overview-section={id}
        >
          {sections[id]}
        </div>
      ))}
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </SectionsContext.Provider>
  );
}

/**
 * A section folds to one short answer at the right of its heading. A heading is
 * dragged to its place, or moved with Alt and an arrow key.
 */
export function OverviewSection({
  id,
  label,
  answer,
  actions,
  children,
}: {
  id: OverviewSectionId;
  label: string;
  /** What the section says when it is folded. */
  answer: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useUiTranslation('chat');
  const { announce, place, setPlace, shown } = useContext(SectionsContext);
  const folded = useSidePanelStore((state) => state.overviewFolded.includes(id));
  const fold = useSidePanelStore((state) => state.foldOverviewSection);
  const move = useSidePanelStore((state) => state.moveOverviewSection);

  const byKey = (event: KeyboardEvent) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const at = shown.indexOf(id);
    const target = event.key === 'ArrowUp' ? at - 1 : at + 1;
    if (target < 0 || target >= shown.length) return;
    move(id, event.key === 'ArrowUp' ? (shown[at - 1] ?? null) : (shown[at + 2] ?? null));
    announce(
      t('sidebar.sectionPlace', '{{name}}, section {{place}} of {{total}}', {
        name: label,
        place: target + 1,
        total: shown.length,
      }),
    );
  };
  const drop = (event: DragEvent) => {
    if (!place.dragged) return;
    event.preventDefault();
    const from = shown.indexOf(place.dragged);
    const to = shown.indexOf(id);
    move(place.dragged, from < to ? (shown[to + 1] ?? null) : id);
    setPlace(NOTHING_DRAGGED);
  };

  return (
    <section
      aria-label={label}
      onDragOver={(event) => {
        if (!place.dragged) return;
        event.preventDefault();
        if (place.over !== id) setPlace({ ...place, over: id });
      }}
      onDrop={drop}
      className={cn(
        'px-3 py-2',
        place.dragged === id && 'opacity-50',
        place.dragged &&
          place.dragged !== id &&
          place.over === id &&
          'bg-[var(--chat-surface-hover)]',
      )}
    >
      <div
        draggable={shown.length > 1}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', label);
          setPlace({ dragged: id, over: null });
        }}
        onDragEnd={() => setPlace(NOTHING_DRAGGED)}
        className="group/heading flex min-h-8 items-center"
      >
        <h2 className="flex min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={!folded}
            aria-keyshortcuts={shown.length > 1 ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            onClick={() => fold(id, !folded)}
            onKeyDown={byKey}
            className="flex h-8 min-w-0 flex-1 items-center gap-1 rounded-md px-2 text-start text-[13px] leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
          >
            <span className="shrink-0 font-[550] text-[var(--chat-text-primary)]">{label}</span>
            <ChevronRight
              className={cn(
                'h-3.5 w-3.5 shrink-0 text-[var(--chat-text-muted)] transition-transform motion-reduce:transition-none',
                folded
                  ? 'rtl:rotate-180'
                  : 'rotate-90 opacity-0 group-focus-within/heading:opacity-100 group-hover/heading:opacity-100 pointer-coarse:opacity-100',
              )}
              aria-hidden="true"
            />
            {folded ? (
              <span className="ms-auto min-w-0 truncate ps-3 text-[var(--chat-text-muted)]">
                {answer}
              </span>
            ) : null}
          </button>
        </h2>
        {folded ? null : actions}
      </div>
      {folded ? null : <div className="pb-1">{children}</div>}
    </section>
  );
}

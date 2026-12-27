'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import { Check, Cloud, Lock, Monitor, Plus, Search, Star, type Icon } from '@agiworkforce/icons';
import { Popover, PopoverContent, PopoverTrigger } from '@agiworkforce/ui';
import {
  DEVELOPER_REASONING_EFFORT_LABELS,
  type DeveloperReasoningEffort,
} from '@agiworkforce/local-runtime-contract';
import type { DeveloperSessionTrustMode } from '@agiworkforce/types/protocol';
import { ProviderLogo } from '@features/chat/components/Composer/ProviderLogo';
import { BOX_ROW_ITEM_CLASS } from '@features/chat/components/Composer/message-box';
import { cn } from '@shared/lib/utils';
import { openUpgrade } from '@shared/lib/app-commands';
import {
  CODE_MODELS_COPY,
  CODE_ROUTE_LABELS,
  DEVICE_MAKER,
  modelMakers,
  rowIsAuto,
  visibleModelRows,
  type CodeModelRow,
} from '../code-models';
import { CODE_COPY } from '../code-surface';
import { LOCAL_CODE_COPY, LOCAL_FAILURE_ACTION_LABELS } from '../local-code';
import { CodePlaceFact } from './CodePlaceItem';
import { EffortBars, effortBars } from './EffortBars';
import { menuCollisionPadding } from './menu-collision-padding';
import styles from './CodeModelPanel.module.css';

const RAIL_MARK = 19;
const ROW_MARK = 16;
const AUTO_MARK = 18;
const SMALL_GLYPH = 14;
const PANEL_OFFSET = 8;
const HIGHEST_DIGIT = 9;
const DIGIT = /^[1-9]$/;
const TYPED_CHARACTER = /^[\p{L}\p{N}.]$/u;

const COLUMN = 'data-model-column';
const ITEM = 'data-model-item';
type Column = 'makers' | 'models' | 'reasoning';
const COLUMN_ORDER: readonly Column[] = ['makers', 'models', 'reasoning'];

const ROUTE_GLYPH: Record<DeveloperSessionTrustMode, Icon | null> = {
  managed: Cloud,
  byok: Lock,
  local: Monitor,
  unknown: null,
};

export function MakerMark({ maker, size }: { maker: string; size: number }) {
  if (maker === DEVICE_MAKER) return <Monitor size={size} aria-hidden="true" />;
  return (
    <span className={styles['mark']}>
      <ProviderLogo providerKey={maker} size={size} />
    </span>
  );
}

function RouteLabel({ route }: { route: DeveloperSessionTrustMode }) {
  const Glyph = ROUTE_GLYPH[route];
  return (
    <span className={styles['route']}>
      {Glyph && <Glyph size={SMALL_GLYPH} aria-hidden="true" />}
      {CODE_ROUTE_LABELS[route]}
    </span>
  );
}

/** Whose computer and account the model of this chat runs on, under the message box. */
export function RouteFact({ route }: { route: DeveloperSessionTrustMode }) {
  return <CodePlaceFact icon={ROUTE_GLYPH[route] ?? Cloud} word={CODE_ROUTE_LABELS[route]} />;
}

export interface CodeReasoningChoice {
  levels: readonly DeveloperReasoningEffort[];
  value: DeveloperReasoningEffort | undefined;
  defaultLevel?: DeveloperReasoningEffort | null | undefined;
  onChange: (effort: DeveloperReasoningEffort) => void;
}

export interface CodeModelPanelProps {
  rows: readonly CodeModelRow[];
  selectedId: string;
  /** What the button says, which can be a model no row lists. */
  current: string;
  /** Row keys the first view lists until something is starred. Absent, it lists every row. */
  suggested?: ReadonlySet<string>;
  favourites: readonly string[];
  onToggleFavourite: (modelId: string) => void;
  onSelect: (modelId: string) => void;
  onStartSession?: ((modelId: string) => void) | undefined;
  /** The levels to choose from, or the sentence that says why there are none. Null hides the column. */
  reasoning: CodeReasoningChoice | { note: string } | null;
  /** The chosen model cannot run yet, which the button shows. */
  warning?: boolean;
  /** A turn is running: reasoning can still change, the model waits. */
  modelLocked?: boolean;
  disabled?: boolean;
  /** Where a person adds a model that is not listed. */
  add?: { label: string; href: string } | { label: string; onSelect: () => void } | undefined;
}

function columnOf(target: EventTarget | null): Column | null {
  if (!(target instanceof HTMLElement)) return null;
  return (target.closest(`[${COLUMN}]`)?.getAttribute(COLUMN) as Column | null) ?? null;
}

export function CodeModelPanel({
  rows,
  selectedId,
  current,
  suggested,
  favourites,
  onToggleFavourite,
  onSelect,
  onStartSession,
  reasoning,
  warning = false,
  modelLocked = false,
  disabled = false,
  add,
}: CodeModelPanelProps) {
  const router = useGuardedRouter();
  const [open, setOpen] = useState(false);
  const [maker, setMaker] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const reasoningHeadingId = useId();
  const lockedNoteId = useId();

  const makers = useMemo(() => modelMakers(rows), [rows]);
  const shown = visibleModelRows({
    rows,
    maker,
    query,
    favourites,
    selectedId,
    ...(suggested ? { suggested } : {}),
  });
  const pickable = shown.filter((row) => row.blocked === undefined);
  const levels = reasoning !== null && 'levels' in reasoning ? reasoning : null;
  const effortLabel = levels?.value
    ? DEVELOPER_REASONING_EFFORT_LABELS[levels.value]
    : levels
      ? LOCAL_CODE_COPY.reasoningDefault
      : null;
  const showEffort = effortLabel !== null && (levels?.levels.length ?? 0) > 0;
  const triggerName = [
    `${CODE_COPY.modelControl}: ${current}`,
    ...(showEffort ? [`${LOCAL_CODE_COPY.reasoningEffort}: ${effortLabel}`] : []),
  ].join(', ');

  useEffect(() => {
    if (open) return;
    setMaker(null);
    setQuery('');
    setCopiedKey(null);
  }, [open]);

  const items = (column: Column): HTMLElement[] =>
    Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(
        `[${COLUMN}="${column}"] [${ITEM}]:not([disabled])`,
      ) ?? [],
    );

  const focusColumn = (column: Column): boolean => {
    const list = items(column);
    const target =
      list.find((item) => item.getAttribute('aria-pressed') === 'true') ??
      list.find((item) => item.getAttribute('aria-checked') === 'true') ??
      list[0];
    target?.focus();
    return target !== undefined;
  };

  const pick = (row: CodeModelRow) => {
    if (row.modelId === null || row.blocked || modelLocked) return;
    if (row.startsSession) onStartSession?.(row.modelId);
    else onSelect(row.modelId);
    setOpen(false);
  };

  const handleKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    const typing = event.target === searchRef.current;
    const column = columnOf(event.target);
    if (!typing && DIGIT.test(event.key)) {
      const row = pickable[Number(event.key) - 1];
      if (row) {
        event.preventDefault();
        pick(row);
      }
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (typing) {
        if (event.key === 'ArrowDown' && focusColumn('models')) event.preventDefault();
        return;
      }
      if (column === null) return;
      const list = items(column);
      const at = list.findIndex((item) => item === document.activeElement);
      const next = at + (event.key === 'ArrowDown' ? 1 : -1);
      event.preventDefault();
      if (next < 0 && column === 'models') searchRef.current?.focus();
      else list[Math.min(Math.max(next, 0), list.length - 1)]?.focus();
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if (typing && query !== '') return;
      const rightToLeft = getComputedStyle(event.currentTarget).direction === 'rtl';
      const step = (event.key === 'ArrowRight') === !rightToLeft ? 1 : -1;
      const from = COLUMN_ORDER.indexOf(typing ? 'models' : (column ?? 'models'));
      const target = COLUMN_ORDER[from + step];
      if (target && focusColumn(target)) event.preventDefault();
      return;
    }
    if (!typing && TYPED_CHARACTER.test(event.key)) searchRef.current?.focus();
  };

  const toggleOpen = (next: boolean) => setOpen(next && !disabled);

  return (
    <Popover open={open} onOpenChange={toggleOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            BOX_ROW_ITEM_CLASS,
            'min-w-0 shrink px-1.5 text-foreground',
            warning && 'text-warning-text hover:text-warning-text',
          )}
          disabled={disabled}
          aria-label={triggerName}
          title={current}
        >
          <span className="min-w-0 max-w-56 truncate font-medium @max-[32.5rem]:max-w-28">
            {current}
          </span>
          {showEffort && (
            <span className="shrink-0 capitalize text-muted-foreground @max-[32.5rem]:hidden">
              {effortLabel}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        sideOffset={PANEL_OFFSET}
        collisionPadding={menuCollisionPadding()}
        aria-label={CODE_MODELS_COPY.panel}
        className={styles['panel']}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (!focusColumn('models')) searchRef.current?.focus();
        }}
      >
        <div ref={panelRef} className={styles['frame']} onKeyDown={handleKeys}>
          <div
            className={styles['makers']}
            role="group"
            aria-label={CODE_MODELS_COPY.makers}
            {...{ [COLUMN]: 'makers' satisfies Column }}
          >
            <button
              type="button"
              className={styles['maker']}
              aria-pressed={maker === null}
              aria-label={CODE_MODELS_COPY.favourites}
              title={CODE_MODELS_COPY.favourites}
              tabIndex={maker === null ? 0 : -1}
              {...{ [ITEM]: '' }}
              onClick={() => {
                setMaker(null);
                setQuery('');
              }}
            >
              <span className={styles['starred']}>
                <Star size={RAIL_MARK} aria-hidden="true" />
              </span>
            </button>
            <span className={styles['makerRule']} aria-hidden="true" />
            {makers.map((entry) => (
              <button
                key={entry.key}
                type="button"
                className={styles['maker']}
                aria-pressed={maker === entry.key}
                aria-label={entry.label}
                title={entry.label}
                data-ready={entry.ready}
                tabIndex={maker === entry.key ? 0 : -1}
                {...{ [ITEM]: '' }}
                onClick={() => {
                  setMaker(entry.key);
                  setQuery('');
                }}
              >
                <MakerMark maker={entry.key} size={RAIL_MARK} />
              </button>
            ))}
            {add &&
              ('href' in add ? (
                <a
                  className={`${styles['maker']} ${styles['makerAdd']}`}
                  href={add.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={add.label}
                  title={add.label}
                  {...{ [ITEM]: '' }}
                >
                  <Plus size={SMALL_GLYPH + 2} aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  className={`${styles['maker']} ${styles['makerAdd']}`}
                  aria-label={add.label}
                  title={add.label}
                  {...{ [ITEM]: '' }}
                  onClick={() => {
                    setOpen(false);
                    add.onSelect();
                  }}
                >
                  <Plus size={SMALL_GLYPH + 2} aria-hidden="true" />
                </button>
              ))}
          </div>

          <div className={styles['models']}>
            <label className={styles['search']}>
              <Search size={SMALL_GLYPH + 1} aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                className="chat-quiet-field"
                placeholder={CODE_MODELS_COPY.search}
                aria-label={CODE_MODELS_COPY.search}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {modelLocked && (
              <p id={lockedNoteId} className={styles['note']}>
                {CODE_MODELS_COPY.lockedWhileRunning}
              </p>
            )}
            <ul
              className={styles['rows']}
              aria-label={CODE_MODELS_COPY.models}
              {...{ [COLUMN]: 'models' satisfies Column }}
            >
              {shown.map((row) => {
                const digit = pickable.indexOf(row) + 1;
                return (
                  <ModelRow
                    key={row.key}
                    row={row}
                    digit={!modelLocked && digit > 0 && digit <= HIGHEST_DIGIT ? digit : null}
                    selected={row.modelId !== null && row.modelId === selectedId}
                    tabStop={
                      row.modelId === selectedId ||
                      (row === shown[0] && !shown.some((other) => other.modelId === selectedId))
                    }
                    locked={modelLocked}
                    lockedNoteId={lockedNoteId}
                    starred={row.modelId !== null && favourites.includes(row.modelId)}
                    copied={copiedKey === row.key}
                    onPick={() => pick(row)}
                    onToggleFavourite={onToggleFavourite}
                    onOffer={() => {
                      const offer = row.blocked?.offer;
                      if (offer?.kind === 'upgrade') {
                        setOpen(false);
                        openUpgrade((href) => router.push(href));
                      } else if (offer?.kind === 'copy') {
                        void navigator.clipboard
                          .writeText(offer.text)
                          .then(() => setCopiedKey(row.key));
                      }
                    }}
                  />
                );
              })}
            </ul>
            {shown.length === 0 && (
              <p className={styles['note']} role="status">
                {CODE_MODELS_COPY.noMatches}
              </p>
            )}
          </div>

          {reasoning !== null && (
            <div
              className={styles['reasoning']}
              role="group"
              aria-labelledby={reasoningHeadingId}
              {...{ [COLUMN]: 'reasoning' satisfies Column }}
            >
              <h3 id={reasoningHeadingId} className={styles['reasoningHeading']}>
                {LOCAL_CODE_COPY.reasoningEffort}
              </h3>
              {levels && levels.levels.length > 0 ? (
                <div role="radiogroup" aria-labelledby={reasoningHeadingId}>
                  {levels.levels.map((level) => {
                    const levelBars = effortBars(levels.levels, level);
                    const chosen = levels.value === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        role="radio"
                        aria-checked={chosen}
                        aria-label={DEVELOPER_REASONING_EFFORT_LABELS[level]}
                        className={styles['level']}
                        tabIndex={
                          chosen || (levels.value === undefined && level === levels.levels[0])
                            ? 0
                            : -1
                        }
                        {...{ [ITEM]: '' }}
                        onClick={() => levels.onChange(level)}
                      >
                        {levelBars && <EffortBars {...levelBars} />}
                        <span className={styles['levelName']}>
                          {DEVELOPER_REASONING_EFFORT_LABELS[level]}
                        </span>
                        {levels.defaultLevel === level && (
                          <span className={styles['levelDefault']}>
                            {LOCAL_CODE_COPY.reasoningDefault}
                          </span>
                        )}
                        {chosen && (
                          <span className={styles['tick']}>
                            <Check size={SMALL_GLYPH + 1} aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className={styles['reasoningNote']}>
                  {'note' in reasoning ? reasoning.note : CODE_MODELS_COPY.noReasoning}
                </p>
              )}
            </div>
          )}

          <div className={styles['keys']} aria-hidden="true">
            <span>
              <kbd>1-9</kbd>
              {CODE_MODELS_COPY.pick}
            </span>
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd>
              {CODE_MODELS_COPY.move}
            </span>
            <span>
              <kbd>←</kbd>
              <kbd>→</kbd>
              {CODE_MODELS_COPY.changeColumn}
            </span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ModelRow({
  row,
  digit,
  selected,
  tabStop,
  locked,
  lockedNoteId,
  starred,
  copied,
  onPick,
  onToggleFavourite,
  onOffer,
}: {
  row: CodeModelRow;
  digit: number | null;
  selected: boolean;
  tabStop: boolean;
  locked: boolean;
  lockedNoteId: string;
  starred: boolean;
  copied: boolean;
  onPick: () => void;
  onToggleFavourite: (modelId: string) => void;
  onOffer: () => void;
}) {
  const auto = rowIsAuto(row);
  const mark = <MakerMark maker={row.maker} size={auto ? AUTO_MARK : ROW_MARK} />;

  if (row.blocked) {
    const { offer, reason } = row.blocked;
    const action =
      offer?.kind === 'upgrade'
        ? LOCAL_FAILURE_ACTION_LABELS.upgrade
        : offer?.kind === 'copy'
          ? copied
            ? LOCAL_FAILURE_ACTION_LABELS.copied
            : LOCAL_FAILURE_ACTION_LABELS.copy
          : null;
    return (
      <li className={styles['row']} data-blocked="true">
        <span className={styles['rowMark']}>{mark}</span>
        <span className={styles['rowText']}>
          <span className={styles['rowTop']}>
            <span className={styles['rowName']}>{row.label}</span>
            {row.badge && <span className={styles['rowBadge']}>{row.badge}</span>}
          </span>
          <span className={styles['rowHint']}>{reason}</span>
        </span>
        {action && (
          <button
            type="button"
            className={styles['rowAction']}
            aria-label={`${action}: ${row.label}`}
            {...{ [ITEM]: '' }}
            onClick={onOffer}
          >
            {action}
          </button>
        )}
      </li>
    );
  }

  const { modelId } = row;
  return (
    <li className={styles['row']} data-selected={selected}>
      <button
        type="button"
        className={styles['rowPick']}
        aria-pressed={selected}
        aria-disabled={locked || undefined}
        aria-describedby={locked ? lockedNoteId : undefined}
        aria-label={
          row.startsSession
            ? LOCAL_CODE_COPY.newSessionWith(row.label)
            : [row.label, row.badge, row.route && CODE_ROUTE_LABELS[row.route], row.hint]
                .filter(Boolean)
                .join(', ')
        }
        tabIndex={tabStop ? 0 : -1}
        {...{ [ITEM]: '' }}
        onClick={onPick}
      >
        <span className={styles['rowMark']}>{mark}</span>
        <span className={styles['rowText']}>
          <span className={styles['rowTop']}>
            <span className={styles['rowName']}>{row.label}</span>
            {selected && (
              <span className={styles['tick']}>
                <Check size={SMALL_GLYPH + 1} aria-hidden="true" />
              </span>
            )}
            {row.badge && <span className={styles['rowBadge']}>{row.badge}</span>}
          </span>
          {row.hint && <span className={styles['rowHint']}>{row.hint}</span>}
        </span>
        {row.route && (
          <span className={styles['rowRoute']}>
            <RouteLabel route={row.route} />
          </span>
        )}
        {digit !== null && (
          <kbd className={styles['rowDigit']} aria-hidden="true">
            {digit}
          </kbd>
        )}
      </button>
      {!auto && modelId !== null && (
        <button
          type="button"
          className={styles['star']}
          aria-pressed={starred}
          aria-label={
            starred
              ? CODE_MODELS_COPY.removeFavourite(row.label)
              : CODE_MODELS_COPY.addFavourite(row.label)
          }
          tabIndex={tabStop ? 0 : -1}
          onClick={() => onToggleFavourite(modelId)}
        >
          <Star size={SMALL_GLYPH} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

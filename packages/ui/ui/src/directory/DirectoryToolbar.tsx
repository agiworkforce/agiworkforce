'use client';

import { Check, ChevronDown, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { cn } from '../cn';
import { SearchInput } from '../primitives/SearchInput';
import { Switch } from '../primitives/Switch';
import { Menu, MenuItem, MenuSeparator } from '../sidebar/Menu';
import {
  ADD_MARKETPLACE_LABEL,
  CLEAR_FILTERS_LABEL,
  CLEAR_SEARCH_LABEL,
  DIRECTORY_SEARCH_PLACEHOLDERS,
  DIRECTORY_SORT_LABELS,
  DIRECTORY_SOURCE_ALL_ID,
  FILTER_MENU_LABEL,
  SORT_MENU_LABEL,
} from './constants';
import { countActiveFilters } from './filtering';
import { DIRECTORY_CHIP, DIRECTORY_FOCUS_RING, DIRECTORY_MENU_TRIGGER } from './styles';
import type {
  DirectoryFilterGroup,
  DirectoryFilterSelection,
  DirectorySectionKey,
  DirectorySortKey,
  DirectorySourceChip,
  DirectoryToggle,
} from './types';

const TOGGLE_ID_PREFIX = 'directory-toggle';
const COARSE_POINTER_QUERY = '(pointer: coarse)';

function prefersSoftKeyboard(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(COARSE_POINTER_QUERY).matches;
}

export function DirectoryToolbar({
  section,
  query,
  onQueryChange,
  sources,
  sourcesHeading,
  activeSource,
  onSourceChange,
  filterGroups,
  selection,
  onToggleFilter,
  onClearFilters,
  sortOptions,
  sort,
  onSortChange,
  onAddMarketplace,
  countLabel,
  toggles = [],
  toggleValues = {},
  onToggle,
  autoFocusSearch = false,
  onSearchAutoFocused,
  hideSearch = false,
}: {
  section: DirectorySectionKey;
  query: string;
  onQueryChange: (value: string) => void;
  sources: readonly DirectorySourceChip[];
  sourcesHeading?: string;
  activeSource: string | null;
  onSourceChange: (sourceId: string | null) => void;
  filterGroups: readonly DirectoryFilterGroup[];
  selection: DirectoryFilterSelection;
  onToggleFilter: (groupId: string, value: string) => void;
  onClearFilters: () => void;
  sortOptions: readonly DirectorySortKey[];
  sort: DirectorySortKey;
  onSortChange: (sort: DirectorySortKey) => void;
  onAddMarketplace?: () => void;
  countLabel?: string;
  toggles?: readonly DirectoryToggle[];
  toggleValues?: Readonly<Record<string, boolean>>;
  onToggle?: (id: string, checked: boolean) => void;
  autoFocusSearch?: boolean;
  onSearchAutoFocused?: () => void;
  /** The host draws the search field itself and passes its text as `query`. */
  hideSearch?: boolean;
}) {
  const searchRef = useRef<HTMLInputElement | null>(null);
  const autoFocusRef = useRef({ enabled: autoFocusSearch, done: onSearchAutoFocused });
  useEffect(() => {
    const { enabled, done } = autoFocusRef.current;
    if (!enabled || prefersSoftKeyboard()) return;
    searchRef.current?.focus({ preventScroll: true });
    done?.();
  }, []);
  const chipGroups = filterGroups.filter((group) => group.chips === true);
  const menuGroups = filterGroups.filter((group) => group.chips !== true);
  // The chip row shows its own state, so its selection must not also count
  // toward the Filter by badge.
  const menuSelection = Object.fromEntries(
    Object.entries(selection).filter(([groupId]) =>
      menuGroups.some((group) => group.id === groupId),
    ),
  );
  const activeFilterCount = countActiveFilters(menuSelection);
  return (
    <div className="flex flex-col gap-3">
      {hideSearch ? null : (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchInput
              ref={searchRef}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder={DIRECTORY_SEARCH_PLACEHOLDERS[section]}
              aria-label={DIRECTORY_SEARCH_PLACEHOLDERS[section]}
            />
          </div>
          {query.trim() !== '' ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className={cn(
                'inline-flex min-h-9 shrink-0 items-center rounded-md border border-border px-3 text-sm text-foreground hover:bg-muted',
                DIRECTORY_FOCUS_RING,
              )}
            >
              {CLEAR_SEARCH_LABEL}
            </button>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {sourcesHeading ? (
          <span className="text-sm font-medium text-foreground">{sourcesHeading}</span>
        ) : null}
        {sources.length > 0 ? (
          <div role="tablist" className="flex flex-wrap items-center gap-1">
            {sources.map((source) => {
              const isAll = source.id === DIRECTORY_SOURCE_ALL_ID;
              const selected = isAll ? activeSource === null : activeSource === source.id;
              return (
                <button
                  key={source.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSourceChange(isAll ? null : selected ? null : source.id)}
                  className={cn(
                    DIRECTORY_CHIP,
                    selected
                      ? 'bg-muted font-semibold text-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    DIRECTORY_FOCUS_RING,
                  )}
                >
                  {source.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="ms-auto flex items-center gap-2 max-md:ms-0 max-md:w-full max-md:flex-wrap">
          {countLabel ? (
            <span
              className="text-sm text-muted-foreground max-md:basis-full"
              data-testid="directory-count"
            >
              {countLabel}
            </span>
          ) : null}
          {menuGroups.length > 0 ? (
            <Menu
              align="end"
              trigger={({ open, toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  className={cn(DIRECTORY_MENU_TRIGGER, DIRECTORY_FOCUS_RING)}
                >
                  {FILTER_MENU_LABEL}
                  {activeFilterCount > 0 ? (
                    <span className="font-mono text-sm">{activeFilterCount}</span>
                  ) : null}
                  <ChevronDown aria-hidden className="size-3.5" />
                </button>
              )}
            >
              {({ close }) => (
                <>
                  {menuGroups.map((group, index) => (
                    <div key={group.id}>
                      {index > 0 ? <MenuSeparator /> : null}
                      <p className="px-3 py-1.5 text-sm text-muted-foreground">{group.label}</p>
                      {group.options.map((option) => {
                        const checked = (selection[group.id] ?? []).includes(option.value);
                        return (
                          <MenuItem
                            key={option.value}
                            close={close}
                            onSelect={() => onToggleFilter(group.id, option.value)}
                            trailing={
                              checked ? <Check aria-hidden className="size-4" /> : undefined
                            }
                          >
                            {option.label}
                          </MenuItem>
                        );
                      })}
                    </div>
                  ))}
                  {activeFilterCount > 0 ? (
                    <>
                      <MenuSeparator />
                      <MenuItem close={close} onSelect={onClearFilters}>
                        {CLEAR_FILTERS_LABEL}
                      </MenuItem>
                    </>
                  ) : null}
                </>
              )}
            </Menu>
          ) : null}

          {sortOptions.length > 1 ? (
            <Menu
              align="end"
              trigger={({ open, toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  className={cn(DIRECTORY_MENU_TRIGGER, DIRECTORY_FOCUS_RING)}
                >
                  {SORT_MENU_LABEL}
                  <ChevronDown aria-hidden className="size-3.5" />
                </button>
              )}
            >
              {({ close }) => (
                <>
                  {sortOptions.map((option) => (
                    <MenuItem
                      key={option}
                      close={close}
                      onSelect={() => onSortChange(option)}
                      trailing={
                        option === sort ? <Check aria-hidden className="size-4" /> : undefined
                      }
                    >
                      {DIRECTORY_SORT_LABELS[option]}
                    </MenuItem>
                  ))}
                </>
              )}
            </Menu>
          ) : null}

          {onAddMarketplace ? (
            <button
              type="button"
              onClick={onAddMarketplace}
              aria-label={ADD_MARKETPLACE_LABEL}
              className={cn(
                'inline-flex size-8 items-center justify-center rounded-md border border-border text-foreground transition-colors motion-reduce:transition-none hover:bg-muted',
                DIRECTORY_FOCUS_RING,
              )}
            >
              <Plus aria-hidden className="size-4" />
            </button>
          ) : null}
        </div>
      </div>

      {chipGroups.map((group) => (
        <div
          key={group.id}
          role="tablist"
          aria-label={group.label}
          className="flex flex-wrap items-center gap-1"
        >
          {group.options.map((option) => {
            const chosen = selection[group.id] ?? [];
            const selected =
              chosen.length === 0
                ? option.value === group.defaultValue
                : chosen.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onToggleFilter(group.id, option.value)}
                className={cn(
                  DIRECTORY_CHIP,
                  selected
                    ? 'bg-muted font-semibold text-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  DIRECTORY_FOCUS_RING,
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ))}

      {toggles.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {toggles.map((toggle) => {
            const id = `${TOGGLE_ID_PREFIX}-${section}-${toggle.id}`;
            return (
              <div key={toggle.id} className="flex items-center gap-2">
                <Switch
                  id={id}
                  checked={toggleValues[toggle.id] === true}
                  onCheckedChange={(checked) => onToggle?.(toggle.id, checked)}
                />
                <label htmlFor={id} className="text-sm text-muted-foreground">
                  {toggle.label}
                </label>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

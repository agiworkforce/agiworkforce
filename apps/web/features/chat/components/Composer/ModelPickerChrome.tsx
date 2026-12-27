import type { RefObject } from 'react';
import {
  ChevronDown,
  Clock,
  DollarSign,
  Eye,
  FileText,
  Search,
  X,
  Zap,
  type Icon,
} from '@agiworkforce/icons';
import {
  MODEL_PICKER_FILTER_IDS,
  MODEL_PICKER_FILTER_LABEL,
  type ModelPickerFilterId,
} from '@agiworkforce/types';
import { translateUi } from '@agiworkforce/ui/translate';

/**
 * The frame of the model picker, laid out as on AGI Mobile and in the Chrome extension: a title with a
 * close button, the search field, and the filters as one collapsed row that opens its chips below.
 */

const FILTER_ICON: Readonly<Record<ModelPickerFilterId, Icon>> = {
  instant: Zap,
  economy: DollarSign,
  images: Eye,
  files: FileText,
};

/** Auto's quick routing, offered with the filters while Auto is the selected model. */
export const MODEL_PICKER_QUICK_LABEL = 'Quick';

/** Marks a control as an item of the picker's arrow-key menu. */
const MENU_ITEM = { 'data-picker-row': '' } as const;

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]';

export function ModelPickerHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-3">
      <span className="w-8 shrink-0 pointer-coarse:w-11" aria-hidden="true" />
      <h2 className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-foreground">
        {title}
      </h2>
      <button
        type="button"
        onClick={onClose}
        aria-label={translateUi('chat', 'composer.box.closeModelPicker', 'Close model picker')}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11 ${FOCUS_RING}`}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ModelPickerSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <label className="mx-3 mb-2 flex h-10 shrink-0 items-center gap-2 rounded-md border border-[var(--chat-border)] bg-background px-3.5 text-muted-foreground focus-within:border-[var(--chat-border-strong)]">
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={translateUi('chat', 'composer.box.searchModels', 'Search models')}
        aria-label={translateUi('chat', 'composer.box.searchModels', 'Search models')}
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

export function ModelPickerFilters({
  active,
  open,
  onOpenChange,
  onToggle,
  quick,
}: {
  active: readonly ModelPickerFilterId[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggle: (filter: ModelPickerFilterId) => void;
  quick?: { on: boolean; onToggle: () => void };
}) {
  const names = [
    ...(quick?.on ? [MODEL_PICKER_QUICK_LABEL] : []),
    ...active.map((filter) => MODEL_PICKER_FILTER_LABEL[filter]),
  ];
  const value = names.length > 0 ? names.join(', ') : 'All models';
  const chipClass = (on: boolean) =>
    `inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs transition-colors ${FOCUS_RING} ${
      on ? 'bg-foreground text-background' : 'bg-background text-foreground hover:bg-muted'
    }`;
  return (
    <div className="mx-3 mb-2 shrink-0 overflow-hidden rounded-xl bg-muted">
      <button
        type="button"
        {...MENU_ITEM}
        aria-expanded={open}
        aria-controls="model-picker-filter-chips"
        aria-label={`Filters: ${names.length > 0 ? names.join(', ') : 'none'}`}
        onClick={() => onOpenChange(!open)}
        className={`flex h-11 w-full items-center gap-2 px-3 text-start text-sm text-foreground hover:bg-muted ${FOCUS_RING}`}
      >
        <span className="min-w-0 flex-1">Filters</span>
        <span className="min-w-0 truncate text-muted-foreground">{value}</span>
        <span
          className={`flex shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        >
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>
      {open && (
        <div
          id="model-picker-filter-chips"
          role="group"
          aria-label={translateUi('chat', 'composer.box.filterModels', 'Filter models')}
          className="flex flex-wrap gap-1.5 px-3 pb-3 pt-1"
        >
          {quick && (
            <button
              type="button"
              {...MENU_ITEM}
              aria-pressed={quick.on}
              onClick={quick.onToggle}
              className={chipClass(quick.on)}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              {MODEL_PICKER_QUICK_LABEL}
            </button>
          )}
          {MODEL_PICKER_FILTER_IDS.map((filter) => {
            const on = active.includes(filter);
            const Glyph = FILTER_ICON[filter];
            return (
              <button
                key={filter}
                type="button"
                {...MENU_ITEM}
                aria-pressed={on}
                onClick={() => onToggle(filter)}
                className={chipClass(on)}
              >
                <Glyph className="h-4 w-4" aria-hidden="true" />
                {MODEL_PICKER_FILTER_LABEL[filter]}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ModelLineDisclosure({
  expanded,
  label,
  onToggle,
}: {
  expanded: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      {...MENU_ITEM}
      aria-expanded={expanded}
      aria-label={label}
      onClick={onToggle}
      className={`flex w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground ${FOCUS_RING}`}
    >
      <span
        className={`flex transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
      >
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  );
}

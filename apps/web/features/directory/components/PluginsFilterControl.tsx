'use client';

import type { PluginsFilter } from '@/features/settings/lib/web-settings-sections';
import { PLUGINS_FILTERS, PLUGINS_FILTER_GROUP_LABEL } from '../plugins-pane-copy';

const OPTION =
  'min-h-8 whitespace-nowrap rounded-md border px-3 text-sm font-medium transition-colors pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export function PluginsFilterControl({
  value,
  onChange,
  none = false,
}: {
  value: PluginsFilter;
  onChange: (value: PluginsFilter) => void;
  /** No option reads as selected, for a view that sits under none of them. */
  none?: boolean;
}) {
  return (
    <div role="group" aria-label={PLUGINS_FILTER_GROUP_LABEL} className="flex items-center gap-2">
      {PLUGINS_FILTERS.map((option) => {
        const selected = !none && option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`${OPTION} ${
              selected
                ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
                : 'border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

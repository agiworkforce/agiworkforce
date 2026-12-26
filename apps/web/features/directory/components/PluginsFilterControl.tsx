'use client';

import { TAB_LIST_CLASS, tabClass } from '@agiworkforce/ui';
import type { PluginsFilter } from '@/features/settings/lib/web-settings-sections';
import { PLUGINS_FILTERS, PLUGINS_FILTER_GROUP_LABEL } from '../plugins-pane-copy';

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
    <div role="group" aria-label={PLUGINS_FILTER_GROUP_LABEL} className={TAB_LIST_CLASS}>
      {PLUGINS_FILTERS.map((option) => {
        const selected = !none && option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={tabClass(selected)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

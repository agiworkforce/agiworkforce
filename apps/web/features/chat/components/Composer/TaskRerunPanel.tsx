'use client';

import { ListChecks } from '@agiworkforce/icons';
import { useTranslation } from 'react-i18next';

import type { TaskRerunScope } from '@shared/stores/web-chat-store';

const MAX_FIELD_CHARS = 1000;
const FIELD_CLASS =
  'w-full rounded-lg border border-border/40 bg-background/60 px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--chat-accent-primary)]/40';

const EXCLUDABLE_TOOLS = [
  ['web_search', 'agiWork.compose.toolWebSearch'],
  ['code_execution', 'agiWork.compose.toolCodeExecution'],
] as const;

interface TaskRerunPanelProps {
  rerun: TaskRerunScope;
  disabled: boolean;
  onChange: (next: TaskRerunScope | null) => void;
}

/**
 * The limits a past task ran under, shown while its goal is loaded to run
 * again. Cancelling drops them, and the draft is an ordinary message.
 */
export function TaskRerunPanel({ rerun, disabled, onChange }: TaskRerunPanelProps) {
  const { t } = useTranslation('v3');
  const { t: tChat } = useTranslation('chat');
  return (
    <section
      aria-label={tChat('composer.taskRerunTitle')}
      data-testid="composer-task-rerun"
      className="mt-2 flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/30 p-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          {tChat('composer.taskRerunTitle')}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="min-h-6 rounded-md px-1.5 py-0.5 text-caption text-muted-foreground hover:bg-muted/60 hover:text-foreground pointer-coarse:min-h-11"
        >
          {tChat('composer.taskRerunCancel')}
        </button>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-caption font-medium text-muted-foreground">
          {t('agiWork.compose.constraintsLabel')}
        </span>
        <input
          type="text"
          value={rerun.constraints}
          onChange={(event) =>
            onChange({ ...rerun, constraints: event.target.value.slice(0, MAX_FIELD_CHARS) })
          }
          placeholder={t('agiWork.compose.constraintsPlaceholder')}
          disabled={disabled}
          className={FIELD_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-caption font-medium text-muted-foreground">
          {t('agiWork.compose.deliverableLabel')}
        </span>
        <input
          type="text"
          value={rerun.deliverable}
          onChange={(event) =>
            onChange({ ...rerun, deliverable: event.target.value.slice(0, MAX_FIELD_CHARS) })
          }
          placeholder={t('agiWork.compose.deliverablePlaceholder')}
          disabled={disabled}
          className={FIELD_CLASS}
        />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-caption font-medium text-muted-foreground">
          {t('agiWork.compose.toolsLabel')}
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {EXCLUDABLE_TOOLS.map(([tool, labelKey]) => (
            <label key={tool} className="flex min-h-6 items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={!rerun.excludedTools.includes(tool)}
                onChange={(event) =>
                  onChange({
                    ...rerun,
                    excludedTools: event.target.checked
                      ? rerun.excludedTools.filter((excluded) => excluded !== tool)
                      : [...rerun.excludedTools, tool],
                  })
                }
                disabled={disabled}
                className="h-4 w-4 accent-[var(--chat-accent-primary)]"
              />
              {t(labelKey)}
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

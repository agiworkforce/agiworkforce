'use client';

import { getModelMetadataById, isAutoModeModelId } from '@agiworkforce/types';
import { useModelCatalogue } from '@features/chat/lib/use-model-catalogue';
import { isSelectable } from '@features/models/lib/model-presentation';
import {
  DESKTOP_SETTINGS_BUTTON_CLASS,
  DESKTOP_SETTINGS_SELECT_CLASS,
  DesktopSettingsRow,
} from './DesktopSettingsRow';

const LABEL = 'Model';
const HINT = 'Writes for you and cleans up dictation.';
const DEFAULT_MODEL = '';
const DEFAULT_LABEL = 'Default';
const SAVED_MODEL = 'The saved model';
const LOAD_FAILED = 'The model list could not be loaded.';
const RETRY_LABEL = 'Try again';

/** Mounted only while it can be seen, because mounting it asks for the catalogue. */
export function QuickWriteModelRow({
  model,
  onChange,
}: {
  model: string;
  onChange: (model: string) => void;
}) {
  const catalogue = useModelCatalogue(true);
  const ready = catalogue.status === 'ready';
  const failed = catalogue.status === 'error';
  const usable = catalogue.entries.filter(
    (entry) => isSelectable(entry) && !isAutoModeModelId(entry.id),
  );
  const listed = model === DEFAULT_MODEL || usable.some((entry) => entry.id === model);
  const missing = ready && !listed;
  const name =
    catalogue.entries.find((entry) => entry.id === model)?.displayName ??
    getModelMetadataById(model)?.name ??
    SAVED_MODEL;
  const note = failed
    ? LOAD_FAILED
    : missing
      ? `${name} is not available to you now. Choose Default or another model.`
      : undefined;

  return (
    <DesktopSettingsRow label={LABEL} hint={HINT} note={note}>
      <span className="flex shrink-0 items-center gap-2">
        {failed && (
          <button
            type="button"
            className={DESKTOP_SETTINGS_BUTTON_CLASS}
            aria-label={`${RETRY_LABEL}: model list`}
            onClick={catalogue.retry}
          >
            {RETRY_LABEL}
          </button>
        )}
        <select
          value={model}
          aria-label={LABEL}
          aria-busy={!ready && !failed}
          onChange={(event) => onChange(event.target.value)}
          className={DESKTOP_SETTINGS_SELECT_CLASS}
        >
          <option value={DEFAULT_MODEL}>{DEFAULT_LABEL}</option>
          {!listed && (
            <option value={model} disabled>
              {missing ? `${name} (unavailable)` : name}
            </option>
          )}
          {catalogue.developers.map((developer) => {
            const models = usable.filter((entry) => entry.developer === developer.key);
            return models.length === 0 ? null : (
              <optgroup key={developer.key} label={developer.label}>
                {models.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.displayName}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </span>
    </DesktopSettingsRow>
  );
}

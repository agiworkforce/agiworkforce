'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ImageModelPreferenceOptionsReplySchema,
  ME_IMAGE_MODEL_OPTIONS_PATH,
  ME_ROUTING_PREFERENCES_PATH,
  RoutingPreferencesSchema,
  type ImageModelPreferenceOptionsReply,
  type RoutingPreferences,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { usePreferenceOwner } from '../hooks/use-preference-owner';
import { SaveStatusLine } from './SaveStatusLine';
import { SETTINGS_SELECT_CLASS, SettingsPreferenceRow } from './SettingsPreferenceRow';

const AUTOMATIC = '';
const LABEL = 'Image model';
const HINT_ID = 'image-model-preference-hint';
const SAVE_FAILED = 'Your image model could not be saved.';

type Loaded = {
  preferences: RoutingPreferences;
  options: ImageModelPreferenceOptionsReply;
};

type RowState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; loaded: Loaded; saving: boolean; message: string | null; failed: boolean };

async function errorMessage(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: unknown };
  } | null;
  return typeof body?.error?.message === 'string' ? body.error.message : SAVE_FAILED;
}

/**
 * The image model any text model uses when a chat asks for a picture. The
 * server owns the list, so a model the plan, the deployment or the no-training
 * choice rules out is shown with its reason and cannot be picked.
 */
export function ImageModelPreferenceRow() {
  const owner = usePreferenceOwner();
  const [state, setState] = useState<RowState>({ kind: 'loading' });

  const send = useCallback(
    async (path: string, init?: RequestInit): Promise<Response> => {
      if (!owner) throw new Error('Not signed in');
      const operation = createRequestAuthority(owner.session, () => owner.isCurrent());
      try {
        return await operation.fetch(path, init);
      } finally {
        operation.retire();
      }
    },
    [owner],
  );

  const read = useCallback(async (): Promise<Loaded> => {
    const [preferencesResponse, optionsResponse] = await Promise.all([
      send(ME_ROUTING_PREFERENCES_PATH, { cache: 'no-store' }),
      send(ME_IMAGE_MODEL_OPTIONS_PATH, { cache: 'no-store' }),
    ]);
    if (!preferencesResponse.ok || !optionsResponse.ok) throw new Error('Unavailable');
    return {
      preferences: RoutingPreferencesSchema.parse(await preferencesResponse.json()),
      options: ImageModelPreferenceOptionsReplySchema.parse(await optionsResponse.json()),
    };
  }, [send]);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({
        kind: 'ready',
        loaded: await read(),
        saving: false,
        message: null,
        failed: false,
      });
    } catch {
      setState({ kind: 'failed' });
    }
  }, [read]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (modelId: string) => {
    if (state.kind !== 'ready' || state.saving) return;
    const previous = state.loaded;
    setState({ kind: 'ready', loaded: previous, saving: true, message: null, failed: false });
    try {
      const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
      // The preferences route replaces the stored object, so the other choices travel with it.
      const response = await send(ME_ROUTING_PREFERENCES_PATH, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          ...previous.preferences,
          image_model: modelId === AUTOMATIC ? null : modelId,
        }),
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      setState({
        kind: 'ready',
        loaded: await read(),
        saving: false,
        message: 'Saved.',
        failed: false,
      });
    } catch (error) {
      setState({
        kind: 'ready',
        loaded: previous,
        saving: false,
        message:
          error instanceof Error && error.message !== 'Unavailable' ? error.message : SAVE_FAILED,
        failed: true,
      });
    }
  };

  if (state.kind !== 'ready') {
    return (
      <SettingsPreferenceRow label={LABEL}>
        {state.kind === 'loading' ? (
          <span role="status" className="text-xs text-muted-foreground">
            Loading image models…
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void load()}
            className="text-sm underline underline-offset-4"
          >
            Retry loading
          </button>
        )}
      </SettingsPreferenceRow>
    );
  }

  const { loaded, saving, message, failed } = state;
  const saved = loaded.preferences.image_model ?? null;
  const options = loaded.options.image_model_options;
  const savedRunnable = options.some((option) => option.model_id === saved && option.runnable);
  const value = saved && savedRunnable ? saved : AUTOMATIC;
  const automatic = loaded.options.automatic_image_model;

  return (
    <SettingsPreferenceRow
      label={LABEL}
      hint="Used when you ask any model for an image. Picking a model for one image overrides it."
      hintId={HINT_ID}
    >
      <div className="flex flex-col items-stretch gap-1 sm:items-end">
        <select
          value={value}
          disabled={saving}
          onChange={(event) => void save(event.target.value)}
          aria-label={LABEL}
          aria-describedby={HINT_ID}
          className={SETTINGS_SELECT_CLASS}
        >
          <option value={AUTOMATIC}>
            {automatic ? `Automatic (${automatic.name})` : 'Automatic'}
          </option>
          {options.map((option) => (
            <option key={option.model_id} value={option.model_id} disabled={!option.runnable}>
              {option.runnable ? option.name : `${option.name}, ${option.reason ?? 'unavailable'}`}
            </option>
          ))}
        </select>
        {loaded.options.image_model_notice ? (
          <p role="status" className="text-xs text-muted-foreground">
            {loaded.options.image_model_notice}
          </p>
        ) : null}
        {message ? <SaveStatusLine failed={failed}>{message}</SaveStatusLine> : null}
      </div>
    </SettingsPreferenceRow>
  );
}

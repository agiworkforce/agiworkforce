'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ME_MEDIA_MODEL_OPTIONS_PATH,
  ME_ROUTING_PREFERENCES_PATH,
  MediaModelPreferenceOptionsReplySchema,
  RoutingPreferencesSchema,
  type MediaModelPreferenceOptionsReply,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { withRequestAuthority } from '@/lib/identity/request-authority';
import { usePreferenceOwner } from '../hooks/use-preference-owner';
import { SaveStatusLine } from './SaveStatusLine';
import { SETTINGS_SELECT_CLASS, SettingsPreferenceRow } from './SettingsPreferenceRow';
import { settingsRowName, type SettingsRowId } from '@/features/settings/lib/settings-rows';

const AUTOMATIC = '';

// The settings window draws a list box taller on a touch screen, and so must what stands in for it.
const LIST_HEIGHT_CLASS = 'flex h-8 shrink-0 items-center pointer-coarse:min-h-11';

// As wide as the list: the hint beside it then wraps the same before and after the list comes, and
// the rows below stay where they are.
const PLACEHOLDER_CLASS =
  'flex min-w-0 max-w-full flex-col items-stretch gap-1 sm:w-56 sm:shrink-0 sm:items-end';

type MediaKind = 'image' | 'video';

const COPY: Readonly<
  Record<MediaKind, { row: SettingsRowId; hint: string; field: 'image_model' | 'video_model' }>
> = {
  image: {
    row: 'imageModel',
    hint: 'Used when you ask any model for an image. Picking a model for one image overrides it.',
    field: 'image_model',
  },
  video: {
    row: 'videoModel',
    hint: 'Used when you ask any model for a video. Picking a model for one video overrides it.',
    field: 'video_model',
  },
};

type Loaded = {
  saved: string | null;
  kind: MediaModelPreferenceOptionsReply[MediaKind];
};

type RowState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; loaded: Loaded; saving: boolean; message: string | null; failed: boolean };

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: unknown };
  } | null;
  return typeof body?.error?.message === 'string' ? body.error.message : fallback;
}

/**
 * The image or video model any text model uses when a chat asks for one. The
 * server owns the list, so a model the plan, the deployment or the no-training
 * choice rules out is shown with its reason and cannot be picked.
 */
export function MediaModelPreferenceRow({ media }: { media: MediaKind }) {
  const copy = COPY[media];
  const hintId = `${media}-model-preference-hint`;
  const saveFailed = `Your ${media} model could not be saved.`;
  const owner = usePreferenceOwner();
  const [state, setState] = useState<RowState>({ kind: 'loading' });

  const read = useCallback(async (): Promise<Loaded> => {
    if (!owner) throw new Error('Not signed in');
    return withRequestAuthority(
      owner.session,
      () => owner.isCurrent(),
      async (operation) => {
        const [preferencesResponse, optionsResponse] = await Promise.all([
          operation.fetch(ME_ROUTING_PREFERENCES_PATH, { cache: 'no-store' }),
          operation.fetch(ME_MEDIA_MODEL_OPTIONS_PATH, { cache: 'no-store' }),
        ]);
        if (!preferencesResponse.ok || !optionsResponse.ok) throw new Error('Unavailable');
        const preferences = RoutingPreferencesSchema.parse(await preferencesResponse.json());
        const options = MediaModelPreferenceOptionsReplySchema.parse(await optionsResponse.json());
        return { saved: preferences[copy.field] ?? null, kind: options[media] };
      },
    );
  }, [copy.field, media, owner]);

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
    // Only the server's own refusal reaches the row; a network or parse failure
    // shows the fixed copy, never its runtime message.
    let failure = saveFailed;
    try {
      const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
      // The preferences route merges, so only this choice travels.
      const init: RequestInit = {
        method: 'PUT',
        headers,
        body: JSON.stringify({ [copy.field]: modelId === AUTOMATIC ? null : modelId }),
      };
      if (!owner) throw new Error('Not signed in');
      const refusal = await withRequestAuthority(
        owner.session,
        () => owner.isCurrent(),
        async (operation) => {
          const response = await operation.fetch(ME_ROUTING_PREFERENCES_PATH, init);
          return response.ok ? null : await errorMessage(response, saveFailed);
        },
      );
      if (refusal !== null) {
        failure = refusal;
        throw new Error('Save refused');
      }
      setState({
        kind: 'ready',
        loaded: await read(),
        saving: false,
        message: 'Saved.',
        failed: false,
      });
    } catch {
      setState({ kind: 'ready', loaded: previous, saving: false, message: failure, failed: true });
    }
  };

  if (state.kind !== 'ready') {
    return (
      <SettingsPreferenceRow label={settingsRowName(copy.row)} hint={copy.hint} hintId={hintId}>
        <div className={PLACEHOLDER_CLASS}>
          {state.kind === 'loading' ? (
            <span role="status" className={`${LIST_HEIGHT_CLASS} text-xs text-muted-foreground`}>
              Loading {media} models…
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void load()}
              className={`${LIST_HEIGHT_CLASS} text-sm underline underline-offset-4`}
            >
              Retry loading
            </button>
          )}
        </div>
      </SettingsPreferenceRow>
    );
  }

  const { loaded, saving, message, failed } = state;
  const options = loaded.kind.options;
  const savedRunnable = options.some(
    (option) => option.model_id === loaded.saved && option.runnable,
  );
  const value = loaded.saved && savedRunnable ? loaded.saved : AUTOMATIC;
  const automatic = loaded.kind.automatic;

  return (
    <SettingsPreferenceRow label={settingsRowName(copy.row)} hint={copy.hint} hintId={hintId}>
      <div className="flex min-w-0 max-w-full flex-col items-stretch gap-1 sm:shrink-0 sm:items-end">
        <select
          value={value}
          disabled={saving}
          onChange={(event) => void save(event.target.value)}
          aria-label={settingsRowName(copy.row)}
          aria-describedby={hintId}
          className={`${SETTINGS_SELECT_CLASS} max-w-full`}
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
        {loaded.kind.notice ? (
          <p role="status" className="text-xs text-muted-foreground">
            {loaded.kind.notice}
          </p>
        ) : null}
        {message ? <SaveStatusLine failed={failed}>{message}</SaveStatusLine> : null}
      </div>
    </SettingsPreferenceRow>
  );
}

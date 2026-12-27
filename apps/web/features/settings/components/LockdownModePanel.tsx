'use client';

import { useCallback, useEffect, useState } from 'react';
import { Switch } from '@agiworkforce/ui';
import {
  fetchPreferenceNamespace,
  savePreferenceNamespace,
} from '@/app/settings/_lib/preferences-client';
import {
  DEFAULT_LOCKDOWN_PREFERENCES,
  LOCKDOWN_PREFERENCE_NAMESPACE,
  type LockdownPreferences,
} from '@shared/types/lockdownMode';
import { toUserMessage } from '@/lib/user-error-message';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

export function LockdownModePanel() {
  const [enabled, setEnabled] = useState(DEFAULT_LOCKDOWN_PREFERENCES.enabled);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchPreferenceNamespace<LockdownPreferences>(
      LOCKDOWN_PREFERENCE_NAMESPACE,
      DEFAULT_LOCKDOWN_PREFERENCES,
    )
      .then((value) => {
        if (cancelled) return;
        setEnabled(value.enabled);
        setLoaded(true);
        setLoadError(null);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(toUserMessage(error, 'Failed to load lockdown mode'));
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const persist = useCallback(
    async (next: boolean) => {
      const previous = enabled;
      setEnabled(next);
      setSaving(true);
      setSaveError(null);
      try {
        await savePreferenceNamespace<LockdownPreferences>(LOCKDOWN_PREFERENCE_NAMESPACE, {
          enabled: next,
        });
        setSavedAt(Date.now());
      } catch (error) {
        setEnabled(previous);
        setSaveError(toUserMessage(error, 'Failed to save lockdown mode'));
      } finally {
        setSaving(false);
      }
    },
    [enabled],
  );

  return (
    <section className="space-y-3" aria-labelledby="lockdown-heading">
      <h3 id="lockdown-heading" className="text-h3 text-foreground">
        {settingsRowName('lockdown')}
      </h3>

      <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">
            Refuse connector tools and web tools
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Turns off connector tools, web search, code execution and Deep Research. Connectors stay
            connected.
          </p>
          {enabled ? (
            <p className="mt-2 text-xs font-medium text-foreground">
              Connector tools and web tools are unavailable in every chat on this account.
            </p>
          ) : null}
        </div>
        <Switch
          aria-label={settingsRowName('lockdown')}
          checked={enabled}
          disabled={!loaded || saving}
          onCheckedChange={(value) => void persist(value)}
        />
      </div>

      {loadError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-xs text-danger">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setReload((value) => value + 1);
            }}
            className="rounded-md border border-border px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
          >
            Try again
          </button>
        </div>
      ) : null}
      {saveError ? (
        <p role="alert" className="text-xs text-danger">
          {saveError}
        </p>
      ) : null}
      {savedAt !== null && !saveError ? (
        <p role="status" className="text-xs text-muted-foreground">
          Saved.
        </p>
      ) : null}
    </section>
  );
}

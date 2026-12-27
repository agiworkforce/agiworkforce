'use client';

import { useEffect, useRef, useState } from 'react';
import { Switch } from '@agiworkforce/ui';
import {
  fetchPreferenceNamespace,
  invalidatePreferencesSnapshot,
  savePreferenceNamespace,
} from '@/app/settings/_lib/preferences-client';
import { toUserMessage } from '@/lib/user-error-message';
import { helpArticlePath } from '@/lib/support/help-paths';
import { PaneTitle } from '@shared/components/PaneTitle';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

const NAMESPACE = 'safety';
const SAFETY_HELP_ARTICLE = 'crisis-resources';

interface SafetyPreferences {
  reduceSensitiveContent: boolean;
}

const DEFAULT_SAFETY_PREFERENCES: SafetyPreferences = {
  reduceSensitiveContent: false,
};

export function SafetySection() {
  const [preferences, setPreferences] = useState<SafetyPreferences>(DEFAULT_SAFETY_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchPreferenceNamespace<SafetyPreferences>(NAMESPACE, DEFAULT_SAFETY_PREFERENCES)
      .then((value) => {
        if (!cancelled) {
          setPreferences(value);
          setError(null);
          setLoadFailed(false);
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setLoadFailed(true);
          setError(toUserMessage(caught, 'Failed to load safety settings'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const handleChange = (enabled: boolean) => {
    const next = { reduceSensitiveContent: enabled };
    setPreferences(next);
    setSaving(true);
    setError(null);
    void savePreferenceNamespace(NAMESPACE, next)
      .catch(async (caught) => {
        const message = toUserMessage(caught, 'Failed to save safety settings');
        invalidatePreferencesSnapshot();
        try {
          const persisted = await fetchPreferenceNamespace<SafetyPreferences>(
            NAMESPACE,
            DEFAULT_SAFETY_PREFERENCES,
          );
          if (!mountedRef.current) return;
          setPreferences(persisted);
          setError(message);
        } catch {
          if (!mountedRef.current) return;
          setPreferences((current) => ({ ...current, reduceSensitiveContent: !enabled }));
          setError('Could not confirm the saved safety setting. Reload to check it.');
        }
      })
      .finally(() => {
        if (mountedRef.current) setSaving(false);
      });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <PaneTitle className="mb-1">Safety</PaneTitle>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 'var(--space-4)',
          padding: 'var(--space-4) 0',
          borderBottom: '1px solid var(--settings-border)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ color: 'var(--text-1)', fontSize: 14 }}>
            {settingsRowName('reduceSensitive')}
          </div>
          <p
            id="safety-reduce-sensitive-description"
            style={{
              maxWidth: 520,
              margin: 'var(--space-1) 0 0',
              color: 'var(--text-3)',
              fontSize: 12,
              lineHeight: 1.5,
            }}
          >
            Refuse explicit or harmful how-to prompts. Does not monitor chats, alert anyone or
            replace emergency services.{' '}
            <a
              href={helpArticlePath(SAFETY_HELP_ARTICLE)}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                color: 'var(--chat-accent-primary-text)',
                textDecoration: 'underline',
                textUnderlineOffset: 2,
              }}
            >
              Learn more
            </a>
          </p>
        </div>
        <Switch
          checked={preferences.reduceSensitiveContent}
          disabled={loading || saving || loadFailed}
          onCheckedChange={handleChange}
          aria-label={settingsRowName('reduceSensitive')}
          aria-describedby="safety-reduce-sensitive-description"
        />
      </div>

      {error ? (
        <p
          role="alert"
          style={{ margin: 0, color: 'var(--settings-destructive-text)', fontSize: 14 }}
        >
          {error}
        </p>
      ) : saving ? (
        <p role="status" style={{ margin: 0, color: 'var(--text-3)', fontSize: 14 }}>
          Saving…
        </p>
      ) : null}

      {loadFailed && !loading ? (
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setError(null);
            setReload((value) => value + 1);
          }}
          className="self-start text-sm underline underline-offset-4"
        >
          Retry loading
        </button>
      ) : null}
    </div>
  );
}

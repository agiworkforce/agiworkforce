'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  fetchPreferenceNamespace,
  readAutonomousToolApprovalsAllowed,
  savePreferenceNamespace,
} from '@/app/settings/_lib/preferences-client';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  TOOL_APPROVAL_POLICY_OPTIONS,
  TOOL_APPROVAL_PREFERENCE_NAMESPACE,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES,
  type ToolApprovalPolicy,
  type ToolApprovalPreferences,
} from '@shared/types/toolApprovalPolicy';
import { toUserMessage } from '@/lib/user-error-message';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

const WORKSPACE_BLOCKS_AUTONOMY = 'Your workspace does not allow skipping approvals.';

export function ToolApprovalDefaultsPanel() {
  const [policy, setPolicy] = useState<ToolApprovalPolicy>(
    WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES.defaultPolicy,
  );
  const [autonomyAvailable, setAutonomyAvailable] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchPreferenceNamespace<ToolApprovalPreferences>(
      TOOL_APPROVAL_PREFERENCE_NAMESPACE,
      WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_PREFERENCES,
    )
      .then((value) => {
        if (cancelled) return;
        setPolicy(value.defaultPolicy);
        setLoaded(true);
        setLoadError(null);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(toUserMessage(error, 'Failed to load tool approvals'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  // The workspace decides this, never the client. An unreadable answer leaves
  // the option off, as the tool gate would, and is never told as a workspace rule.
  useEffect(() => {
    let cancelled = false;
    readAutonomousToolApprovalsAllowed()
      .then((allowed) => {
        if (!cancelled) setAutonomyAvailable(allowed);
      })
      .catch(() => {
        if (!cancelled) setAutonomyAvailable(null);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const persist = useCallback(
    async (next: ToolApprovalPolicy) => {
      const previous = policy;
      setPolicy(next);
      setSaving(true);
      setSaveError(null);
      try {
        await savePreferenceNamespace<ToolApprovalPreferences>(TOOL_APPROVAL_PREFERENCE_NAMESPACE, {
          defaultPolicy: next,
        });
        setSavedAt(Date.now());
      } catch (error) {
        setPolicy(previous);
        setSaveError(toUserMessage(error, 'Failed to save tool approvals'));
      } finally {
        setSaving(false);
      }
    },
    [policy],
  );

  const autonomyForbidden = autonomyAvailable === false;
  const accountDefaultPolicy = autonomyForbidden
    ? DEFAULT_TOOL_APPROVAL_POLICY
    : WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY;
  const appliedPolicy =
    autonomyForbidden && policy === 'autonomous' ? DEFAULT_TOOL_APPROVAL_POLICY : policy;

  return (
    <section className="space-y-4" aria-labelledby="tool-approvals-heading">
      <div>
        <h3 id="tool-approvals-heading" className="text-h3 text-foreground">
          Tool approvals
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Default for tool actions. Per-tool choices in Connectors win.
        </p>
        <p
          className={`mt-2 text-xs ${loadError || saveError ? 'text-danger' : 'text-muted-foreground'}`}
          role="status"
        >
          {saving
            ? 'Saving...'
            : saveError
              ? `Save failed: ${saveError}`
              : loadError
                ? `Your saved default could not be loaded: ${loadError}`
                : savedAt
                  ? 'Saved'
                  : loaded
                    ? 'Synced to your account'
                    : 'Loading account settings...'}
        </p>
        {loadError ? (
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setAutonomyAvailable(null);
              setReload((value) => value + 1);
            }}
            className="mt-2 rounded-md border border-border px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
          >
            Try again
          </button>
        ) : null}
      </div>

      <div role="radiogroup" aria-label={settingsRowName('toolApprovals')} className="space-y-2">
        {TOOL_APPROVAL_POLICY_OPTIONS.map((option) => {
          const unavailable = option.policy === 'autonomous' && autonomyAvailable !== true;
          return (
            <label
              key={option.policy}
              className={`flex items-start gap-3 rounded-lg border border-border p-4 ${
                unavailable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
              }`}
            >
              <input
                type="radio"
                name="tool-approval-default"
                value={option.policy}
                checked={loaded && appliedPolicy === option.policy}
                disabled={!loaded || saving || unavailable}
                onChange={() => void persist(option.policy)}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-medium text-foreground">
                  {option.label}
                  {option.policy === accountDefaultPolicy ? (
                    <span className="ms-2 text-xs font-normal text-muted-foreground">Default</span>
                  ) : null}
                </span>
                <span className="block text-xs text-muted-foreground">{option.description}</span>
                {option.policy === 'autonomous' && autonomyForbidden ? (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {WORKSPACE_BLOCKS_AUTONOMY}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

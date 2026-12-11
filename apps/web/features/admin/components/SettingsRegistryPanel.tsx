'use client';

import { OPERATOR_SETTINGS_PATH } from '@agiworkforce/cloud-contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { SettingView, SettingsView } from '@/lib/server/settings-registry';
import {
  SETTING_AREAS,
  SETTING_AREA_LABEL,
  describeSettingValue,
  encodeSettingValue,
  parseSettingInput,
  settingDefinition,
  settingToInputText,
  validateSettingValue,
  type SettingDefinition,
  type SettingValue,
} from '../lib/settings-definitions';
import { settingChangeResource } from '../lib/step-up-resources';
import { CAPABILITY_DEFINITIONS } from '../lib/staff-capabilities';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from './staff-admin-request';

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full max-w-xs rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';

const SOURCE_LABEL: Record<SettingView['source'], string> = {
  override: 'Set in this console',
  env: 'From the deployment variable, until set here',
  default: 'The built-in default',
  unavailable: 'The store could not be read, so the default shows',
};

export function ownerLabel(capability: SettingView['manageCapability']): string {
  const roles = CAPABILITY_DEFINITIONS[capability].roles;
  return roles.length === 0
    ? 'the CEO'
    : `the CEO and ${roles.map((role) => role.charAt(0).toUpperCase() + role.slice(1)).join(' and ')}`;
}

function describe(view: SettingView, value: SettingValue | null): string {
  const definition = settingDefinition(view.key);
  if (value === null || !definition) return 'not available';
  return describeSettingValue(definition, value);
}

function boundsText(view: SettingView, definition: SettingDefinition | null): string | null {
  if (view.min === null || view.max === null || !definition) return null;
  return `${describeSettingValue(definition, view.min)} to ${describeSettingValue(definition, view.max)}`;
}

interface Pending {
  view: SettingView;
  body: Record<string, unknown>;
  resource: string;
  title: string;
  confirmLabel: string;
  consequence: string;
  after: string;
}

function SettingCard({
  view,
  busy,
  onChange,
}: {
  view: SettingView;
  busy: boolean;
  onChange: (pending: Pending) => void;
}) {
  const definition = settingDefinition(view.key);
  const [text, setText] = useState(
    view.value !== null && definition ? settingToInputText(definition, view.value) : '',
  );
  const [phrase, setPhrase] = useState('');
  const [rollbackPhrase, setRollbackPhrase] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (!definition) return null;

  const stored = view.store === 'staff_limits';
  const applies = stored
    ? 'It applies to the next action it limits.'
    : 'It applies to every instance within seconds.';

  const parsed = parseSettingInput(definition, text);
  const checked = validateSettingValue(definition, parsed);
  const typedPhrase =
    checked.ok && view.value !== null
      ? (definition.confirmPhrase?.(view.value, checked.value) ?? null)
      : null;
  const unchanged =
    checked.ok &&
    view.value !== null &&
    JSON.stringify(checked.value) === JSON.stringify(view.value);
  const fieldId = `setting-${view.key}`;
  const phraseId = `setting-phrase-${view.key}`;

  function submitChange() {
    if (!checked.ok) {
      setProblem(checked.message);
      return;
    }
    setProblem(null);
    const after = describeSettingValue(definition as SettingDefinition, checked.value);
    onChange({
      view,
      body: {
        action: 'set',
        key: view.key,
        value: checked.value,
        ...(typedPhrase ? { confirm: phrase.trim() } : {}),
      },
      resource: settingChangeResource(view.key, 'set', encodeSettingValue(checked.value)),
      title: `Change ${view.label.toLowerCase()} to ${after}?`,
      confirmLabel: 'Change',
      consequence: `${view.description} ${applies}`,
      after,
    });
  }

  function submitRollback() {
    const rollback = view.rollback;
    if (!rollback) return;
    const target = rollback.value === null ? 'default' : encodeSettingValue(rollback.value);
    const label =
      rollback.value === null
        ? `the ${view.source === 'env' || view.envValue ? 'default or deployment value' : 'default'}`
        : describe(view, rollback.value);
    onChange({
      view,
      body: {
        action: 'rollback',
        key: view.key,
        expected: rollback.value,
        ...(rollback.confirmPhrase ? { confirm: rollbackPhrase.trim() } : {}),
      },
      resource: settingChangeResource(view.key, 'rollback', target),
      title: `Roll ${view.label.toLowerCase()} back to ${label}?`,
      confirmLabel: 'Roll back',
      consequence: `${view.description} ${applies}`,
      after: label,
    });
  }

  const boundsLine = boundsText(view, definition);
  const rollbackLabel =
    view.rollback === null
      ? null
      : view.rollback.value === null
        ? 'Roll back to the default'
        : `Roll back to ${describe(view, view.rollback.value)}`;

  return (
    <div role="group" aria-label={view.label} className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium">{view.label}</p>
          <p className="mt-1 text-sm text-muted-foreground">{view.description}</p>
        </div>
        <span className="rounded-full border border-foreground/30 px-3 py-1 text-sm">
          {describe(view, view.value)}
        </span>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {SOURCE_LABEL[view.source]}. Default {describe(view, view.default)}
        {boundsLine ? `. Allowed ${boundsLine}` : ''}.
      </p>
      {view.envVar ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {view.envVar}
          {view.envValue ? `=${view.envValue}` : ' is not set'} in this deployment.
        </p>
      ) : null}
      {view.problem ? <p className="mt-1 text-sm text-danger">{view.problem}</p> : null}
      {view.consumer === null ? (
        <p className="mt-1 text-sm text-muted-foreground">Nothing reads this setting yet.</p>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">Read by {view.consumer}.</p>
      )}
      <p className="mt-1 text-sm text-muted-foreground">
        {view.lastChange
          ? `Last ${view.lastChange.status === 'rolled_back' ? 'rolled back' : 'changed'} by ${view.lastChange.actorLabel ?? 'an unknown operator'} on ${formatDateTime(view.lastChange.at)}.`
          : 'Never changed in this console.'}
      </p>
      {view.editable ? (
        <div className="mt-4 flex flex-col gap-2">
          <label htmlFor={fieldId} className="text-sm text-muted-foreground">
            New value{definition.unit === 'microusd' ? ' in dollars' : ''}
          </label>
          <input
            id={fieldId}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
            }}
            inputMode="decimal"
            autoComplete="off"
            className={FIELD_CLASS}
          />
          {typedPhrase ? (
            <>
              <label htmlFor={phraseId} className="text-sm text-muted-foreground">
                Type {typedPhrase} to confirm
              </label>
              <input
                id={phraseId}
                value={phrase}
                onChange={(event) => setPhrase(event.target.value)}
                placeholder={typedPhrase}
                autoComplete="off"
                className={FIELD_CLASS}
              />
            </>
          ) : null}
          {view.rollback?.confirmPhrase ? (
            <>
              <label htmlFor={`${phraseId}-rollback`} className="text-sm text-muted-foreground">
                To roll back, type {view.rollback.confirmPhrase}
              </label>
              <input
                id={`${phraseId}-rollback`}
                value={rollbackPhrase}
                onChange={(event) => setRollbackPhrase(event.target.value)}
                placeholder={view.rollback.confirmPhrase}
                autoComplete="off"
                className={FIELD_CLASS}
              />
            </>
          ) : null}
          {problem ? (
            <p role="alert" className="text-sm text-danger">
              {problem}
            </p>
          ) : !checked.ok && text.trim() !== '' ? (
            <p className="text-sm text-muted-foreground">{checked.message}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={
                busy ||
                !checked.ok ||
                unchanged ||
                (typedPhrase !== null && phrase.trim() !== typedPhrase)
              }
              onClick={submitChange}
              className={ACTION_CLASS}
            >
              Change
            </button>
            {rollbackLabel ? (
              <button
                type="button"
                disabled={
                  busy ||
                  (view.rollback?.confirmPhrase != null &&
                    rollbackPhrase.trim() !== view.rollback.confirmPhrase)
                }
                onClick={submitRollback}
                className={ACTION_CLASS}
              >
                {rollbackLabel}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          You can read this. Changing it needs {ownerLabel(view.manageCapability)}.
        </p>
      )}
    </div>
  );
}

/**
 * Every tunable value of the platform in one place: its value, where that came from,
 * its bounds and default, who changed it last, and a rollback to what it replaced. The
 * server sends only what the signed-in role may read and says which it may change; a
 * change needs a fresh proof and a confirmation, and is audited with its role.
 */
export default function SettingsRegistryPanel() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      setView(await requestJson<SettingsView>(OPERATOR_SETTINGS_PATH));
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the settings.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const change = useCallback(
    (pending: Pending) => {
      confirm({
        title: pending.title,
        description: pending.consequence,
        confirmLabel: pending.confirmLabel,
        destructive: true,
        onConfirm: async () => {
          setBusyKey(pending.view.key);
          setNotice(null);
          setError(null);
          try {
            await sendWithStepUp(
              withStepUp,
              OPERATOR_SETTINGS_PATH,
              'POST',
              pending.body,
              pending.resource,
              'The setting did not change.',
            );
            setNotice(`${pending.view.label} is now ${pending.after}.`);
            await load();
          } catch (e) {
            if (!isStepUpCancelled(e)) setError(toUserMessage(e, 'The setting did not change.'));
          } finally {
            setBusyKey(null);
          }
        },
      });
    },
    [confirm, load, withStepUp],
  );

  const groups = useMemo(
    () =>
      SETTING_AREAS.map((area) => ({
        area,
        settings: (view?.settings ?? []).filter((setting) => setting.area === area),
      })).filter((group) => group.settings.length > 0),
    [view],
  );

  return (
    <section aria-label="Settings" className="flex flex-col gap-6">
      <div>
        <h2 className="text-h5">Settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every value that can be tuned without a deploy. Each has bounds, a default, an owner and a
          rollback, and each change is recorded with who made it.
        </p>
      </div>
      {dialog}
      {stepUpDialog}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {view && !view.storeAvailable ? (
        <p role="alert" className="text-sm text-danger">
          The settings store could not be read, so the defaults show and nothing can be changed
          except the staff limits.
        </p>
      ) : null}
      {view === null && !error ? <Spinner /> : null}
      {groups.map((group) => (
        <div key={group.area} className="flex flex-col gap-3">
          <h3 className="text-base font-medium">{SETTING_AREA_LABEL[group.area]}</h3>
          {group.settings.map((setting) => (
            <SettingCard
              key={`${setting.key}:${JSON.stringify(setting.value)}:${setting.source}`}
              view={setting}
              busy={busyKey === setting.key}
              onChange={change}
            />
          ))}
        </div>
      ))}
    </section>
  );
}

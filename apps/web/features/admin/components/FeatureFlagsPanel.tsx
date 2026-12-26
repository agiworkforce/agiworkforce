'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import {
  ADVISORY_TARGETING_NOTE,
  TARGETABLE_DEVICE_CLASSES,
  TARGETABLE_OPERATING_SYSTEMS,
} from '@/lib/advisory-dimensions';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { FlagDefinition, FlagOverride } from '@/lib/feature-flags/flag-definition';
import { STORE_TEST_PURCHASES_FLAG_KEY } from '@/lib/feature-flags/store-test-purchases';
import { isPlatformLeverKey } from '@/lib/feature-flags/platform-lever-key';
import { formatDateTime, NONE } from '../lib/operator-format';
import { killSwitchConfirmation } from '../lib/operator-actions';
import { flagOverrideResource } from '../lib/step-up-resources';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from './staff-admin-request';

const FLAGS_ENDPOINT = '/api/admin/feature-flags';

const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS =
  'relative max-w-full min-w-0 overflow-x-auto rounded-xl border border-border';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';

const EMPTY_RULES = '[]';
const DEFAULT_VARIANTS = 'on, off';

interface FlagForm {
  key: string;
  description: string;
  variants: string;
  defaultVariant: string;
  expiresAt: string;
  rules: string;
}

const EMPTY_FORM: FlagForm = {
  key: '',
  description: '',
  variants: DEFAULT_VARIANTS,
  defaultVariant: 'off',
  expiresAt: '',
  rules: EMPTY_RULES,
};

interface OverrideForm {
  subject: 'user' | 'workspace';
  subjectId: string;
  variant: string;
}

const EMPTY_OVERRIDE: OverrideForm = { subject: 'user', subjectId: '', variant: 'on' };

function flagState(flag: FlagDefinition, nowMs: number): string {
  if (flag.archivedAt) return 'Archived';
  if (flag.killSwitch) return 'Kill switch engaged';
  if (flag.expiresAt && Date.parse(flag.expiresAt) <= nowMs) return 'Expired';
  return 'Live';
}

function formFor(flag: FlagDefinition): FlagForm {
  return {
    key: flag.key,
    description: flag.description,
    variants: flag.variants.join(', '),
    defaultVariant: flag.defaultVariant,
    expiresAt: flag.expiresAt ? flag.expiresAt.slice(0, 16) : '',
    rules: JSON.stringify(flag.rules, null, 2),
  };
}

function definitionPayload(form: FlagForm): Record<string, unknown> {
  return {
    key: form.key.trim(),
    description: form.description.trim(),
    variants: form.variants
      .split(',')
      .map((variant) => variant.trim())
      .filter(Boolean),
    defaultVariant: form.defaultVariant.trim(),
    expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
    rules: JSON.parse(form.rules || EMPTY_RULES),
  };
}

export default function FeatureFlagsPanel() {
  const [flags, setFlags] = useState<FlagDefinition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<FlagForm>(EMPTY_FORM);
  const [editingVersion, setEditingVersion] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [openFlag, setOpenFlag] = useState<string | null>(null);
  // The flag whose kill switch is being engaged, and what has been typed to confirm it.
  const [killDraft, setKillDraft] = useState<{ key: string; typed: string } | null>(null);
  const [overrides, setOverrides] = useState<FlagOverride[] | null>(null);
  const [overrideForm, setOverrideForm] = useState<OverrideForm>(EMPTY_OVERRIDE);
  const [testPurchaseAccount, setTestPurchaseAccount] = useState('');
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  // Every write needs a fresh proof bound to the flag it changes, which is
  // the key the route passes to its own check.
  const mutate = <T,>(
    url: string,
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    payload: unknown,
    flagKey: string,
    fallback: string,
  ): Promise<T> => sendWithStepUp<T>(withStepUp, url, method, payload, flagKey, fallback);

  const load = useCallback(async () => {
    setError(null);
    try {
      const body = await requestJson<{ flags: FlagDefinition[] }>(FLAGS_ENDPOINT);
      setFlags(body.flags);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not read the flag definitions.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openOverrides(key: string) {
    if (openFlag === key) {
      setOpenFlag(null);
      setOverrides(null);
      return;
    }
    setOpenFlag(key);
    setOverrides(null);
    try {
      const body = await requestJson<{ overrides: FlagOverride[] }>(
        `${FLAGS_ENDPOINT}/${encodeURIComponent(key)}`,
      );
      setOverrides(body.overrides);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not read the overrides for that flag.'));
    }
  }

  async function saveDefinition(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const key = payload['key'] as string;
      if (editingVersion === null) {
        await mutate(FLAGS_ENDPOINT, 'POST', payload, key, 'Could not save that flag.');
        setNotice(`Flag ${key} created. It serves its default until a rule matches.`);
      } else {
        await mutate(
          `${FLAGS_ENDPOINT}/${encodeURIComponent(form.key)}`,
          'PUT',
          { expectedVersion: editingVersion, flag: payload },
          form.key,
          'Could not save that flag.',
        );
        setNotice(`Flag ${form.key} updated.`);
      }
      setForm(EMPTY_FORM);
      setEditingVersion(null);
      await load();
    } catch (submitError) {
      if (!isStepUpCancelled(submitError)) {
        setError(toUserMessage(submitError, 'Could not save that flag.'));
      }
    } finally {
      setBusy(false);
    }
  }

  function submitDefinition() {
    setError(null);
    setNotice(null);
    let payload: Record<string, unknown>;
    try {
      payload = definitionPayload(form);
    } catch (submitError) {
      setError(toUserMessage(submitError, 'Could not save that flag.'));
      return;
    }
    const creating = editingVersion === null;
    confirm({
      title: creating ? `Create flag ${form.key.trim()}?` : `Save changes to ${form.key}?`,
      description: creating
        ? 'The flag starts serving its default variant and its rules to the people they reach on their next request.'
        : 'The new variants, default and rules apply to every user and workspace they reach on their next request.',
      confirmLabel: creating ? 'Create flag' : 'Save flag',
      destructive: false,
      onConfirm: () => saveDefinition(payload),
    });
  }

  async function toggleKillSwitch(flag: FlagDefinition, typedPhrase?: string) {
    const run = async () => {
      setBusy(true);
      setError(null);
      try {
        await mutate(
          `${FLAGS_ENDPOINT}/${encodeURIComponent(flag.key)}`,
          'PATCH',
          flag.killSwitch ? { killSwitch: false } : { killSwitch: true, confirm: typedPhrase },
          flag.key,
          'Could not change the kill switch.',
        );
        setKillDraft(null);
        await load();
      } catch (toggleError) {
        if (!isStepUpCancelled(toggleError)) {
          setError(toUserMessage(toggleError, 'Could not change the kill switch.'));
        }
      } finally {
        setBusy(false);
      }
    };
    if (flag.killSwitch) {
      confirm({
        title: `Restore ${flag.key}?`,
        description:
          'The kill switch is released, so every rule, percentage and override on this flag decides again on the next request. Everyone it reaches gets the flag back.',
        confirmLabel: 'Release kill switch',
        destructive: false,
        onConfirm: run,
      });
      return;
    }
    confirm({
      title: `Serve ${flag.key} as off for everyone?`,
      description:
        'The kill switch overrides every rule, percentage and override at once, so every user and workspace that currently has this flag loses it on their next request. Turning it back off restores the targeting as it was; nothing about the definition is lost.',
      confirmLabel: 'Engage kill switch',
      destructive: true,
      onConfirm: run,
    });
  }

  async function archive(flag: FlagDefinition) {
    confirm({
      title: `Archive ${flag.key}?`,
      description:
        'An archived flag stops being evaluated for everyone, and this console does not bring it back: a replacement has to be created under the same name. Its overrides stay in place but answer nothing.',
      confirmLabel: 'Archive',
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        try {
          await mutate(
            `${FLAGS_ENDPOINT}/${encodeURIComponent(flag.key)}`,
            'DELETE',
            {},
            flag.key,
            'Could not archive that flag.',
          );
          await load();
        } catch (archiveError) {
          if (!isStepUpCancelled(archiveError)) {
            setError(toUserMessage(archiveError, 'Could not archive that flag.'));
          }
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function allowStoreTestPurchases() {
    const subjectId = testPurchaseAccount.trim();
    confirm({
      title: `Allow store test purchases for ${subjectId}?`,
      description:
        'Production grants a store test purchase to this account on its next request, with nothing charged. It stays allowed until its override on the flag is removed.',
      confirmLabel: 'Allow test purchases',
      destructive: false,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          await mutate(
            `${FLAGS_ENDPOINT}/${encodeURIComponent(STORE_TEST_PURCHASES_FLAG_KEY)}/overrides`,
            'PUT',
            { subject: 'user', subjectId, variant: 'on', expiresAt: null },
            flagOverrideResource(STORE_TEST_PURCHASES_FLAG_KEY, 'user', subjectId),
            'Could not allow that account.',
          );
          setTestPurchaseAccount('');
          setNotice(
            `${subjectId} can now be granted store test purchases. Remove its override on ${STORE_TEST_PURCHASES_FLAG_KEY} when review or testing ends.`,
          );
          await load();
        } catch (allowError) {
          if (!isStepUpCancelled(allowError)) {
            setError(toUserMessage(allowError, 'Could not allow that account.'));
          }
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function saveOverride(key: string) {
    const subjectId = overrideForm.subjectId.trim();
    confirm({
      title: `Set ${key} to ${overrideForm.variant} for ${subjectId}?`,
      description: `This ${overrideForm.subject} gets the ${overrideForm.variant} variant of ${key} on its next request, whatever the rules say.`,
      confirmLabel: 'Set override',
      destructive: false,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        try {
          await mutate(
            `${FLAGS_ENDPOINT}/${encodeURIComponent(key)}/overrides`,
            'PUT',
            { ...overrideForm, subjectId, expiresAt: null },
            flagOverrideResource(key, overrideForm.subject, subjectId),
            'Could not set that override.',
          );
          setOverrideForm(EMPTY_OVERRIDE);
          const body = await requestJson<{ overrides: FlagOverride[] }>(
            `${FLAGS_ENDPOINT}/${encodeURIComponent(key)}`,
          );
          setOverrides(body.overrides);
        } catch (overrideError) {
          if (!isStepUpCancelled(overrideError)) {
            setError(toUserMessage(overrideError, 'Could not set that override.'));
          }
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function removeOverride(key: string, override: FlagOverride) {
    confirm({
      title: `Remove the override on ${key} for ${override.subjectId}?`,
      description: `This ${override.subject} goes back to what the rules on ${key} decide, on its next request.`,
      confirmLabel: 'Remove override',
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        try {
          await mutate(
            `${FLAGS_ENDPOINT}/${encodeURIComponent(key)}/overrides`,
            'DELETE',
            { subject: override.subject, subjectId: override.subjectId },
            flagOverrideResource(key, override.subject, override.subjectId),
            'Could not remove that override.',
          );
          setOverrides((current) =>
            (current ?? []).filter(
              (entry) =>
                entry.subject !== override.subject || entry.subjectId !== override.subjectId,
            ),
          );
        } catch (removeError) {
          if (!isStepUpCancelled(removeError)) {
            setError(toUserMessage(removeError, 'Could not remove that override.'));
          }
        } finally {
          setBusy(false);
        }
      },
    });
  }

  const nowMs = Date.now();

  return (
    <section className="flex flex-col gap-4" aria-labelledby="feature-flags-title">
      <div>
        <h2 id="feature-flags-title" className="text-h5">
          Feature flags
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Rollout targeting by user, workspace, role, plan, region, country, surface, client version
          and percentage, with experiment variants and a kill switch. Flags decide who has received
          a change yet; what a workspace is allowed to do stays in workspace policy.
        </p>
      </div>

      {dialog}
      {stepUpDialog}

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}

      {flags === null && error ? (
        <button type="button" className={ACTION_CLASS} onClick={() => void load()}>
          Try again
        </button>
      ) : flags === null ? (
        <div className={`${CARD_CLASS} flex items-center gap-3`}>
          <Spinner size="sm" />
          <span className="text-sm text-muted-foreground">Reading flag definitions…</span>
        </div>
      ) : (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-card text-start">
              <tr>
                <th className="p-3 font-medium">Flag</th>
                <th className="p-3 font-medium">State</th>
                <th className="p-3 font-medium">Default</th>
                <th className="p-3 font-medium">Rules</th>
                <th className="p-3 font-medium">Expires</th>
                <th className="p-3 font-medium">Version</th>
                <th className="p-3 font-medium">Controls</th>
              </tr>
            </thead>
            <tbody>
              {flags.length === 0 ? (
                <tr>
                  <td className="p-3 text-muted-foreground" colSpan={7}>
                    No flag is defined, so every surface runs its shipped default.
                  </td>
                </tr>
              ) : null}
              {flags.map((flag) => (
                <tr key={flag.key} className="border-t border-border align-top">
                  <td className="p-3">
                    <div className="font-mono text-sm">{flag.key}</div>
                    <div className="text-sm text-muted-foreground">{flag.description || NONE}</div>
                  </td>
                  <td className="p-3 text-sm">{flagState(flag, nowMs)}</td>
                  <td className="p-3 font-mono text-sm">{flag.defaultVariant}</td>
                  <td className="p-3 tabular-nums">{flag.rules.length}</td>
                  <td className="p-3 text-sm">
                    {flag.expiresAt ? formatDateTime(flag.expiresAt) : NONE}
                  </td>
                  <td className="p-3 tabular-nums">{flag.version}</td>
                  <td className="p-3">
                    {isPlatformLeverKey(flag.key) ? (
                      <p className="text-sm text-muted-foreground">
                        Change it under Platform levers.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          className={ACTION_CLASS}
                          disabled={busy}
                          onClick={() => {
                            setForm(formFor(flag));
                            setEditingVersion(flag.version);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className={ACTION_CLASS}
                          disabled={busy}
                          onClick={() =>
                            flag.killSwitch
                              ? void toggleKillSwitch(flag)
                              : setKillDraft({ key: flag.key, typed: '' })
                          }
                        >
                          {flag.killSwitch ? 'Restore' : 'Kill'}
                        </button>
                        <button
                          className={ACTION_CLASS}
                          disabled={busy}
                          onClick={() => void openOverrides(flag.key)}
                        >
                          Overrides
                        </button>
                        <button
                          className={DESTRUCTIVE_CLASS}
                          disabled={busy}
                          onClick={() => void archive(flag)}
                        >
                          Archive
                        </button>
                      </div>
                    )}
                    {killDraft?.key === flag.key && !flag.killSwitch ? (
                      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                          Type {killSwitchConfirmation(flag.key)} to confirm
                          <input
                            value={killDraft.typed}
                            onChange={(event) =>
                              setKillDraft({ key: flag.key, typed: event.target.value })
                            }
                            placeholder={killSwitchConfirmation(flag.key)}
                            autoComplete="off"
                            className={FIELD_CLASS}
                          />
                        </label>
                        <button
                          className={DESTRUCTIVE_CLASS}
                          disabled={
                            busy || killDraft.typed.trim() !== killSwitchConfirmation(flag.key)
                          }
                          onClick={() => void toggleKillSwitch(flag, killDraft.typed.trim())}
                        >
                          Engage kill switch
                        </button>
                        <button
                          className={ACTION_CLASS}
                          disabled={busy}
                          onClick={() => setKillDraft(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null}
                    {openFlag === flag.key ? (
                      <div className="mt-3 border-t border-border pt-3">
                        {overrides === null ? (
                          <div className="flex items-center gap-2">
                            <Spinner size="sm" />
                            <span className="text-sm text-muted-foreground">
                              Reading overrides…
                            </span>
                          </div>
                        ) : (
                          <ul className="flex flex-col gap-2">
                            {overrides.length === 0 ? (
                              <li className="text-sm text-muted-foreground">
                                No override; every subject answers to the rules above.
                              </li>
                            ) : null}
                            {overrides.map((override) => (
                              <li
                                key={`${override.subject}:${override.subjectId}`}
                                className="flex flex-wrap items-center gap-2 text-sm"
                              >
                                <span className="font-mono">
                                  {override.subject}:{override.subjectId}
                                </span>
                                <span className="font-mono">{override.variant}</span>
                                <button
                                  className={ACTION_CLASS}
                                  disabled={busy}
                                  onClick={() => removeOverride(flag.key, override)}
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-3 grid gap-2 sm:grid-cols-[auto_1fr_auto_auto] sm:items-end">
                          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                            Subject
                            <select
                              className={FIELD_CLASS}
                              value={overrideForm.subject}
                              onChange={(event) =>
                                setOverrideForm((current) => ({
                                  ...current,
                                  subject: event.target.value as OverrideForm['subject'],
                                }))
                              }
                            >
                              <option value="user">User</option>
                              <option value="workspace">Workspace</option>
                            </select>
                          </label>
                          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                            Subject id
                            <input
                              className={FIELD_CLASS}
                              value={overrideForm.subjectId}
                              onChange={(event) =>
                                setOverrideForm((current) => ({
                                  ...current,
                                  subjectId: event.target.value,
                                }))
                              }
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                            Variant
                            <select
                              className={FIELD_CLASS}
                              value={overrideForm.variant}
                              onChange={(event) =>
                                setOverrideForm((current) => ({
                                  ...current,
                                  variant: event.target.value,
                                }))
                              }
                            >
                              {flag.variants.map((variant) => (
                                <option key={variant} value={variant}>
                                  {variant}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            className={ACTION_CLASS}
                            disabled={busy || overrideForm.subjectId.trim().length === 0}
                            onClick={() => saveOverride(flag.key)}
                          >
                            Set override
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className={CARD_CLASS}>
        <h3 className="text-h5">Store test purchases</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          App Review and Play license testers buy in the stores' test environments, where nothing is
          charged. Production grants such a purchase only to an account named here, and refuses it
          for everyone else. Name the review account before submitting a build, and remove its
          override on <span className="font-mono">{STORE_TEST_PURCHASES_FLAG_KEY}</span> afterwards.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Account user id
            <input
              className={FIELD_CLASS}
              value={testPurchaseAccount}
              onChange={(event) => setTestPurchaseAccount(event.target.value)}
            />
          </label>
          <button
            className={ACTION_CLASS}
            disabled={busy || testPurchaseAccount.trim().length === 0}
            onClick={allowStoreTestPurchases}
          >
            Allow test purchases
          </button>
        </div>
      </div>

      <div className={CARD_CLASS}>
        <h3 className="text-h5">{editingVersion === null ? 'New flag' : `Editing ${form.key}`}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Key
            <input
              className={FIELD_CLASS}
              value={form.key}
              readOnly={editingVersion !== null}
              onChange={(event) => setForm((current) => ({ ...current, key: event.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Description
            <input
              className={FIELD_CLASS}
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({ ...current, description: event.target.value }))
              }
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Variants, comma separated, including off
            <input
              className={FIELD_CLASS}
              value={form.variants}
              onChange={(event) =>
                setForm((current) => ({ ...current, variants: event.target.value }))
              }
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Default variant
            <input
              className={FIELD_CLASS}
              value={form.defaultVariant}
              onChange={(event) =>
                setForm((current) => ({ ...current, defaultVariant: event.target.value }))
              }
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Expires
            <input
              type="datetime-local"
              className={FIELD_CLASS}
              value={form.expiresAt}
              onChange={(event) =>
                setForm((current) => ({ ...current, expiresAt: event.target.value }))
              }
            />
          </label>
        </div>
        <label className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground">
          Rules, in order: the first whose conditions match and whose rollout bucket includes the
          subject wins
          <textarea
            className={`${FIELD_CLASS} min-h-40 font-mono text-sm`}
            value={form.rules}
            aria-describedby="flag-rules-advisory"
            onChange={(event) => setForm((current) => ({ ...current, rules: event.target.value }))}
          />
        </label>
        <p id="flag-rules-advisory" className="mt-1 text-sm text-muted-foreground">
          A rule&apos;s conditions may also name <code>deviceClasses</code> (
          {TARGETABLE_DEVICE_CLASSES.join(', ')}) and <code>operatingSystems</code> (
          {TARGETABLE_OPERATING_SYSTEMS.join(', ')}). {ADVISORY_TARGETING_NOTE}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={ACTION_CLASS} disabled={busy} onClick={submitDefinition}>
            {editingVersion === null ? 'Create flag' : 'Save flag'}
          </button>
          {editingVersion === null ? null : (
            <button
              className={ACTION_CLASS}
              disabled={busy}
              onClick={() => {
                setForm(EMPTY_FORM);
                setEditingVersion(null);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

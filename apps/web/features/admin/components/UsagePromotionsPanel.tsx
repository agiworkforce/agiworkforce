'use client';

import { useCallback, useEffect, useState } from 'react';
import { USAGE_LIMIT_RESET_SOURCES, USAGE_LIMIT_UPLIFT_WINDOWS } from '@agiworkforce/types';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { USAGE_WORKLOADS } from '@/lib/billing/usage-attribution';
import type { UsageLimitPromotionInput } from '@/lib/services/usage-limit-promotion-service';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import { formatCount, formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import ReadOnlyNote from './ReadOnlyNote';
import { sendWithStepUp } from './staff-admin-request';

const ENDPOINT = '/api/admin/usage-promotions';
const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS =
  'relative max-w-full min-w-0 overflow-x-auto rounded-xl border border-border';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';

type Kind = UsageLimitPromotionInput['kind'];

interface PromotionView {
  id: string;
  kind: Kind;
  description: string;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
  plans: string[];
  costCeilingCredits: number;
  committedCredits: number;
  version: number;
  updatedAt: string;
  resetSource?: (typeof USAGE_LIMIT_RESET_SOURCES)[number];
  resetsPerGrant?: number;
  resetValidDays?: number;
  applyAtPercent?: number;
  upliftPercent?: number;
  upliftWindows?: string[];
  upliftWorkloads?: string[];
}

interface MasterSwitch {
  on: boolean;
  targetingRules: number;
  lastChange: { on: boolean; changedAt: string; changedBy: string | null } | null;
}

interface PromotionList {
  promotions: PromotionView[];
  plans: string[];
  /** Absent from an older server; the panel then says it cannot tell. */
  switch: MasterSwitch | null;
}

interface Form {
  id: string;
  kind: Kind;
  description: string;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
  plans: string[];
  costCeilingCredits: string;
  resetSource: (typeof USAGE_LIMIT_RESET_SOURCES)[number];
  resetsPerGrant: string;
  resetValidDays: string;
  applyAtPercent: string;
  upliftPercent: string;
  upliftWindows: string[];
  upliftWorkloads: string[];
}

const EMPTY_FORM: Form = {
  id: '',
  kind: 'limit_uplift',
  description: '',
  enabled: false,
  startsAt: '',
  endsAt: '',
  plans: [],
  costCeilingCredits: '',
  resetSource: USAGE_LIMIT_RESET_SOURCES[0],
  resetsPerGrant: '1',
  resetValidDays: '7',
  applyAtPercent: '100',
  upliftPercent: '50',
  upliftWindows: [USAGE_LIMIT_UPLIFT_WINDOWS[1]],
  upliftWorkloads: [],
};

const KIND_LABEL: Record<Kind, string> = {
  limit_uplift: 'Raise the limit',
  limit_reset: 'Reset the limit',
};

function readList(body: unknown): PromotionList | null {
  if (typeof body !== 'object' || body === null) return null;
  const { promotions, plans, switch: master } = body as Partial<PromotionList>;
  if (!Array.isArray(promotions) || !Array.isArray(plans)) return null;
  const readable =
    typeof master === 'object' && master !== null && typeof master.on === 'boolean' ? master : null;
  return { promotions, plans, switch: readable };
}

function localInput(iso: string): string {
  const date = new Date(iso);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function formFor(promotion: PromotionView): Form {
  return {
    ...EMPTY_FORM,
    id: promotion.id,
    kind: promotion.kind,
    description: promotion.description,
    enabled: promotion.enabled,
    startsAt: localInput(promotion.startsAt),
    endsAt: localInput(promotion.endsAt),
    plans: promotion.plans,
    costCeilingCredits: String(promotion.costCeilingCredits),
    resetSource: promotion.resetSource ?? EMPTY_FORM.resetSource,
    resetsPerGrant: String(promotion.resetsPerGrant ?? EMPTY_FORM.resetsPerGrant),
    resetValidDays: String(promotion.resetValidDays ?? EMPTY_FORM.resetValidDays),
    applyAtPercent: String(promotion.applyAtPercent ?? EMPTY_FORM.applyAtPercent),
    upliftPercent: String(promotion.upliftPercent ?? EMPTY_FORM.upliftPercent),
    upliftWindows: promotion.upliftWindows ?? EMPTY_FORM.upliftWindows,
    upliftWorkloads: promotion.upliftWorkloads ?? [],
  };
}

function inputFor(form: Form): Record<string, unknown> {
  const common = {
    id: form.id.trim(),
    description: form.description.trim(),
    enabled: form.enabled,
    startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : '',
    endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : '',
    plans: form.plans,
    costCeilingCredits: Number(form.costCeilingCredits),
  };
  return form.kind === 'limit_reset'
    ? {
        ...common,
        kind: form.kind,
        resetSource: form.resetSource,
        resetsPerGrant: Number(form.resetsPerGrant),
        resetValidDays: Number(form.resetValidDays),
        applyAtPercent: Number(form.applyAtPercent),
      }
    : {
        ...common,
        kind: form.kind,
        upliftPercent: Number(form.upliftPercent),
        upliftWindows: form.upliftWindows,
        upliftWorkloads: form.upliftWorkloads,
      };
}

function toggled(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

function status(promotion: PromotionView, nowMs: number): string {
  if (!promotion.enabled) return 'Off';
  if (Date.parse(promotion.endsAt) <= nowMs) return 'Ended';
  if (Date.parse(promotion.startsAt) > nowMs) return 'Scheduled';
  return 'Running';
}

function describe(promotion: PromotionView): string {
  if (promotion.kind === 'limit_uplift') {
    return `Raises the ${(promotion.upliftWindows ?? []).join(' and ')} limit by ${promotion.upliftPercent}%`;
  }
  return `Grants ${promotion.resetsPerGrant} reset(s), usable for ${promotion.resetValidDays} day(s)`;
}

/**
 * Time-boxed changes to what a paid plan may use: a raised limit or a granted
 * reset, capped by the credits the promotion may give away. Saving one asks for
 * a confirmation that names what it gives away and a fresh proof of identity.
 */
/** An operator names a promotion with a slug such as `code-week`; the list reads it as words. */
function promotionLabel(slug: string): string {
  const words = slug.replace(/[-_.]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default function UsagePromotionsPanel({ readOnly = false }: { readOnly?: boolean } = {}) {
  const [list, setList] = useState<PromotionList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [editingVersion, setEditingVersion] = useState<number | null>(null);
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      const read = readList(await requestJson<unknown>(ENDPOINT));
      if (!read) {
        setError('Could not read the usage promotions.');
        return;
      }
      setList(read);
      setError(null);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not read the usage promotions.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));

  const save = async (input: Record<string, unknown>, expectedVersion: number | null) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendWithStepUp(
        withStepUp,
        ENDPOINT,
        'PUT',
        { expectedVersion, promotion: input },
        input['id'] as string,
        'The promotion was not saved.',
      );
      setNotice(expectedVersion === null ? 'Promotion created.' : 'Promotion updated.');
      setForm(EMPTY_FORM);
      setEditingVersion(null);
      await load();
    } catch (saveError) {
      if (!isStepUpCancelled(saveError)) {
        setError(toUserMessage(saveError, 'The promotion was not saved.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    setError(null);
    setNotice(null);
    const input = inputFor(form);
    const creating = editingVersion === null;
    const ceiling = formatCount(Number(form.costCeilingCredits));
    confirm({
      title: creating ? `Create ${form.id.trim()}?` : `Save changes to ${form.id}?`,
      description: `${
        form.enabled
          ? 'It is on, so every account on the chosen plans gets it between the start and end times.'
          : 'It is off, so nothing changes for anyone until it is switched on.'
      } It may give away up to ${ceiling} credits of usage at our cost. Turning it off later stops new grants but does not take back what was already granted.`,
      confirmLabel: creating ? 'Create promotion' : 'Save promotion',
      destructive: false,
      onConfirm: () => save(input, editingVersion),
    });
  };

  const setMaster = (on: boolean) => {
    confirm({
      title: on ? 'Turn usage promotions on?' : 'Turn usage promotions off?',
      description: on
        ? 'Every enabled promotion starts to act: accounts can use the resets banked for them and uplifts raise their limits, up to each promotion\u2019s credit ceiling. It takes effect on the next request.'
        : 'No account can use a banked reset and no uplift raises a limit until this is on again. Promotions and the resets already banked are kept.',
      confirmLabel: on ? 'Turn promotions on' : 'Turn promotions off',
      destructive: !on,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          await sendWithStepUp(
            withStepUp,
            ENDPOINT,
            'POST',
            { on },
            'usage_promotions_on',
            'Usage promotions were not switched.',
          );
          setNotice(on ? 'Usage promotions are on.' : 'Usage promotions are off.');
          await load();
        } catch (switchError) {
          if (!isStepUpCancelled(switchError)) {
            setError(toUserMessage(switchError, 'Usage promotions were not switched.'));
          }
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const nowMs = Date.now();
  const planOptions = list?.plans ?? [];
  const editing = editingVersion !== null;

  return (
    <section aria-labelledby="usage-promotions-title" className="flex flex-col gap-4">
      <div>
        <h2 id="usage-promotions-title" className="text-h5">
          Usage promotions
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          A time-boxed raise of the limit or a granted reset for paid plans. Each one has a ceiling
          on the credits it may give away.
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
      {list === null && !error ? <Spinner /> : null}

      {list ? (
        <div className={CARD_CLASS} data-testid="usage-promotions-switch">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Usage promotions are</p>
              <p className="text-h6">
                {list.switch === null ? 'Unknown' : list.switch.on ? 'On' : 'Off'}
              </p>
            </div>
            {readOnly || list.switch === null ? null : (
              <button
                type="button"
                className={ACTION_CLASS}
                disabled={busy}
                onClick={() => setMaster(!list.switch?.on)}
              >
                {list.switch.on ? 'Turn promotions off' : 'Turn promotions on'}
              </button>
            )}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {list.switch === null
              ? 'Could not read the switch, so whether promotions act is not known.'
              : list.switch.on
                ? 'Enabled promotions act: banked resets can be used and uplifts raise limits.'
                : 'Off: no banked reset can be used and no uplift raises a limit, even for an enabled promotion.'}
            {list.switch && list.switch.targetingRules > 0
              ? ` ${list.switch.targetingRules} targeting rule${list.switch.targetingRules === 1 ? '' : 's'} narrow it for some accounts.`
              : ''}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {list.switch?.lastChange
              ? `Turned ${list.switch.lastChange.on ? 'on' : 'off'} by ${list.switch.lastChange.changedBy ?? 'an unknown operator'} on ${formatDateTime(list.switch.lastChange.changedAt)}.`
              : 'Never changed in this console.'}
          </p>
        </div>
      ) : null}

      {list ? (
        <div className={TABLE_WRAP_CLASS}>
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-card text-start">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  Promotion
                </th>
                <th scope="col" className="p-3 font-medium">
                  State
                </th>
                <th scope="col" className="p-3 font-medium">
                  What it does
                </th>
                <th scope="col" className="p-3 font-medium">
                  Plans
                </th>
                <th scope="col" className="p-3 font-medium">
                  Window
                </th>
                <th scope="col" className="p-3 font-medium">
                  Given away
                </th>
                <th scope="col" className="p-3 font-medium">
                  Controls
                </th>
              </tr>
            </thead>
            <tbody>
              {list.promotions.length === 0 ? (
                <tr>
                  <td className="p-3 text-muted-foreground" colSpan={7}>
                    No usage promotion exists, so every plan keeps its own limits.
                  </td>
                </tr>
              ) : null}
              {list.promotions.map((promotion) => (
                <tr key={promotion.id} className="border-t border-border align-top">
                  <td className="p-3">
                    <p className="font-medium" title={promotion.id}>
                      {promotionLabel(promotion.id)}
                    </p>
                    {promotion.description ? (
                      <p className="text-muted-foreground">{promotion.description}</p>
                    ) : null}
                  </td>
                  <td className="p-3">{status(promotion, nowMs)}</td>
                  <td className="p-3">{describe(promotion)}</td>
                  <td className="p-3">{promotion.plans.join(', ')}</td>
                  <td className="p-3 text-muted-foreground">
                    {formatDateTime(promotion.startsAt)} to {formatDateTime(promotion.endsAt)}
                  </td>
                  <td className="p-3 tabular-nums">
                    {formatCount(promotion.committedCredits)} of{' '}
                    {formatCount(promotion.costCeilingCredits)} credits
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      className={ACTION_CLASS}
                      disabled={busy || readOnly}
                      onClick={() => {
                        setForm(formFor(promotion));
                        setEditingVersion(promotion.version);
                        setNotice(null);
                      }}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {readOnly ? <ReadOnlyNote /> : null}
      {readOnly ? null : (
        <form
          className={CARD_CLASS}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <h3 className="text-h5">{editing ? `Editing ${form.id}` : 'New promotion'}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Name, lowercase with dashes
              <input
                className={FIELD_CLASS}
                value={form.id}
                readOnly={editing}
                onChange={(event) => patch({ id: event.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Kind
              <select
                className={FIELD_CLASS}
                value={form.kind}
                disabled={editing}
                onChange={(event) => patch({ kind: event.target.value as Kind })}
              >
                {(Object.keys(KIND_LABEL) as Kind[]).map((value) => (
                  <option key={value} value={value}>
                    {KIND_LABEL[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground sm:col-span-2">
              Description
              <input
                className={FIELD_CLASS}
                value={form.description}
                onChange={(event) => patch({ description: event.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Starts
              <input
                type="datetime-local"
                className={FIELD_CLASS}
                value={form.startsAt}
                onChange={(event) => patch({ startsAt: event.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Ends
              <input
                type="datetime-local"
                className={FIELD_CLASS}
                value={form.endsAt}
                onChange={(event) => patch({ endsAt: event.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Most it may give away, in credits
              <input
                type="number"
                min={1}
                className={FIELD_CLASS}
                value={form.costCeilingCredits}
                onChange={(event) => patch({ costCeilingCredits: event.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) => patch({ enabled: event.target.checked })}
              />
              On
            </label>
          </div>

          <fieldset className="mt-3">
            <legend className="text-sm text-muted-foreground">Plans</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {planOptions.map((plan) => (
                <label key={plan} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.plans.includes(plan)}
                    onChange={() => patch({ plans: toggled(form.plans, plan) })}
                  />
                  {plan}
                </label>
              ))}
            </div>
          </fieldset>

          {form.kind === 'limit_uplift' ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Raise by, percent
                <input
                  type="number"
                  min={1}
                  max={1000}
                  className={FIELD_CLASS}
                  value={form.upliftPercent}
                  onChange={(event) => patch({ upliftPercent: event.target.value })}
                />
              </label>
              <fieldset>
                <legend className="text-sm text-muted-foreground">Limits it raises</legend>
                <div className="mt-1 flex flex-wrap gap-3">
                  {USAGE_LIMIT_UPLIFT_WINDOWS.map((window) => (
                    <label key={window} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.upliftWindows.includes(window)}
                        onChange={() =>
                          patch({ upliftWindows: toggled(form.upliftWindows, window) })
                        }
                      />
                      {window}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="sm:col-span-2">
                <legend className="text-sm text-muted-foreground">
                  Only for these kinds of work, or none ticked for all
                </legend>
                <div className="mt-1 flex flex-wrap gap-3">
                  {USAGE_WORKLOADS.map((workload) => (
                    <label key={workload} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.upliftWorkloads.includes(workload)}
                        onChange={() =>
                          patch({ upliftWorkloads: toggled(form.upliftWorkloads, workload) })
                        }
                      />
                      {workload}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Granted from
                <select
                  className={FIELD_CLASS}
                  value={form.resetSource}
                  onChange={(event) =>
                    patch({ resetSource: event.target.value as Form['resetSource'] })
                  }
                >
                  {USAGE_LIMIT_RESET_SOURCES.map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Resets per grant
                <input
                  type="number"
                  min={1}
                  max={10}
                  className={FIELD_CLASS}
                  value={form.resetsPerGrant}
                  onChange={(event) => patch({ resetsPerGrant: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Days a reset stays usable
                <input
                  type="number"
                  min={1}
                  max={365}
                  className={FIELD_CLASS}
                  value={form.resetValidDays}
                  onChange={(event) => patch({ resetValidDays: event.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                Applies once usage reaches, percent
                <input
                  type="number"
                  min={0}
                  max={100}
                  className={FIELD_CLASS}
                  value={form.applyAtPercent}
                  onChange={(event) => patch({ applyAtPercent: event.target.value })}
                />
              </label>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" className={ACTION_CLASS} disabled={busy}>
              {editing ? 'Save promotion' : 'Create promotion'}
            </button>
            {editing ? (
              <button
                type="button"
                className={ACTION_CLASS}
                disabled={busy}
                onClick={() => {
                  setForm(EMPTY_FORM);
                  setEditingVersion(null);
                }}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      )}
    </section>
  );
}

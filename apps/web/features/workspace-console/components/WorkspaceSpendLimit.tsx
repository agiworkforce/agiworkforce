'use client';

import { formatCredits } from '@agiworkforce/types';
import { useConfirmAction } from '@agiworkforce/ui';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAuthToken } from '@shared/lib/get-auth-token';
import { addCsrfHeaders } from '@/lib/client/csrf';
import {
  isValidAlertThresholdPct,
  isValidMonthlyCapCredits,
  MAX_ALERT_THRESHOLD_PCT,
  MAX_MONTHLY_CAP_CREDITS,
  MIN_ALERT_THRESHOLD_PCT,
  MIN_MONTHLY_CAP_CREDITS,
} from '@/lib/spend-limit-bounds';
import { toUserMessage } from '@/lib/user-error-message';
import { useServerDraftSync } from '../hooks/use-server-draft-sync';

type Enforcement = 'off' | 'notify' | 'block';

interface SpendState {
  configured: boolean;
  monthlyCapCredits: number | null;
  enforcement: Enforcement;
  alertThresholdPct: number;
  spentCredits: number;
  usedPct: number | null;
  overCap: boolean;
  overThreshold: boolean;
}

interface SpendLimitResult {
  canManageLimit: boolean;
  state: SpendState;
}

const UNSET_CAP_INPUT = '';
const DEFAULT_ENFORCEMENT: Enforcement = 'notify';
const DEFAULT_ALERT_THRESHOLD_PCT = 80;

const ENDPOINT = '/api/settings/organization/spend-limit';
const KEY = ['workspace', 'spend-limit'] as const;

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
} as const;

const controlStyle = {
  minHeight: 32,
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-base)',
  color: 'var(--text-1)',
  fontSize: 12,
  padding: 'var(--space-1) var(--space-2)',
} as const;

async function authed(path: string, init?: RequestInit): Promise<Response> {
  const token = await getAuthToken();
  if (!token) throw new Error('User not authenticated');
  const headers = await addCsrfHeaders({
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  });
  return fetch(path, { ...init, headers });
}

function requestError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

const ENFORCEMENT_COPY: Record<Enforcement, string> = {
  off: 'Recorded only. Nothing acts on the cap.',
  notify: 'Crossing the cap is reported, but no turn is refused.',
  block: 'Managed turns stop at the cap, up to about a minute of spend late.',
};

export function WorkspaceSpendLimit() {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const queryClient = useQueryClient();
  const { data, isPending, isError, error, refetch } = useQuery<SpendLimitResult | null, Error>({
    queryKey: KEY,
    queryFn: async () => {
      const res = await authed(ENDPOINT);
      if (res.status === 403) return null;
      if (!res.ok) throw requestError('The spend limit could not be loaded.', res.status);
      return (await res.json()) as SpendLimitResult;
    },
    staleTime: 30_000,
  });

  const save = useMutation({
    mutationFn: async (body: {
      monthlyCapCredits: number;
      enforcement: Enforcement;
      alertThresholdPct: number;
    }) => {
      const res = await authed(ENDPOINT, { method: 'PUT', body: JSON.stringify(body) });
      if (!res.ok) throw requestError('The spend limit could not be saved.', res.status);
      return (await res.json()) as SpendLimitResult;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'posture'] });
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const res = await authed(ENDPOINT, { method: 'DELETE' });
      if (!res.ok) throw requestError('The spend limit could not be removed.', res.status);
      return (await res.json()) as SpendLimitResult;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'posture'] });
    },
  });

  const [capInput, setCapInput] = useState(UNSET_CAP_INPUT);
  const [enforcement, setEnforcement] = useState<Enforcement>(DEFAULT_ENFORCEMENT);
  const [threshold, setThreshold] = useState(DEFAULT_ALERT_THRESHOLD_PCT);

  useServerDraftSync(
    data?.state,
    (acknowledged) =>
      acknowledged.configured && acknowledged.monthlyCapCredits !== null
        ? capInput === String(acknowledged.monthlyCapCredits) &&
          enforcement === acknowledged.enforcement &&
          threshold === acknowledged.alertThresholdPct
        : capInput === UNSET_CAP_INPUT &&
          enforcement === DEFAULT_ENFORCEMENT &&
          threshold === DEFAULT_ALERT_THRESHOLD_PCT,
    (state) => {
      if (!state.configured || state.monthlyCapCredits === null) {
        setCapInput(UNSET_CAP_INPUT);
        setEnforcement(DEFAULT_ENFORCEMENT);
        setThreshold(DEFAULT_ALERT_THRESHOLD_PCT);
        return;
      }
      setCapInput(String(state.monthlyCapCredits));
      setEnforcement(state.enforcement);
      setThreshold(state.alertThresholdPct);
    },
  );

  if (isPending) {
    return (
      <section style={{ ...cardStyle, padding: 'var(--space-5)' }} role="status">
        Loading the monthly spend limit…
      </section>
    );
  }

  if (isError || data === undefined) {
    return (
      <section style={{ ...cardStyle, padding: 'var(--space-5)' }} role="alert">
        <p className="text-sm font-medium" style={{ color: 'var(--text-1)' }}>
          We could not load the monthly spend limit
        </p>
        <p className="mt-1.5 text-xs" style={{ color: 'var(--text-3)' }}>
          {toUserMessage(error, 'The spend limit could not be loaded. Try again.')}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
        >
          Try again
        </button>
      </section>
    );
  }

  if (data === null) return null;

  const { state, canManageLimit } = data;
  const capCredits = Number(capInput);
  const canSave =
    canManageLimit &&
    isValidMonthlyCapCredits(capCredits) &&
    isValidAlertThresholdPct(threshold) &&
    !save.isPending;

  return (
    <section style={cardStyle} aria-labelledby="spend-limit-heading">
      {confirmDialog}
      <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--settings-border)' }}>
        <h2 id="spend-limit-heading" className="text-h5" style={{ color: 'var(--text-1)' }}>
          Monthly spend limit
        </h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          A calendar-month ceiling, matched to the invoice period rather than a rolling window so it
          ties to something finance can reconcile.
        </p>
      </div>

      {state.configured && state.monthlyCapCredits !== null ? (
        <div className="px-5 pt-4">
          <div
            className="h-1.5 w-full overflow-hidden rounded-full"
            style={{ background: 'var(--bg-hover)' }}
            role="img"
            aria-label={`${state.usedPct ?? 0}% of the monthly limit used`}
          >
            <div
              style={{
                width: `${Math.min(100, state.usedPct ?? 0)}%`,
                height: '100%',
                background: state.overCap ? 'var(--settings-destructive)' : 'var(--text-3)',
              }}
            />
          </div>
          <p className="mt-2 text-xs tabular-nums" style={{ color: 'var(--text-2)' }}>
            {formatCredits(state.spentCredits)} of {formatCredits(state.monthlyCapCredits)} used
            this month
            {state.overCap
              ? ', over the limit'
              : state.overThreshold
                ? `, past the ${state.alertThresholdPct}% alert`
                : ''}
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs" style={{ color: 'var(--text-3)' }} htmlFor="spend-cap">
            Cap (credits)
          </label>
          <input
            id="spend-cap"
            type="number"
            min={MIN_MONTHLY_CAP_CREDITS}
            max={MAX_MONTHLY_CAP_CREDITS}
            step={1}
            value={capInput}
            disabled={!canManageLimit}
            onChange={(event) => setCapInput(event.target.value)}
            style={{ ...controlStyle, width: 120 }}
          />
          <label className="text-xs" style={{ color: 'var(--text-3)' }} htmlFor="spend-alert">
            Alert at
          </label>
          <input
            id="spend-alert"
            type="number"
            min={MIN_ALERT_THRESHOLD_PCT}
            max={MAX_ALERT_THRESHOLD_PCT}
            value={threshold}
            disabled={!canManageLimit}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10);
              if (Number.isFinite(next)) setThreshold(next);
            }}
            style={{ ...controlStyle, width: 72 }}
          />
          <span className="text-xs" style={{ color: 'var(--text-3)' }}>
            %
          </span>
          <select
            value={enforcement}
            disabled={!canManageLimit}
            aria-label="Spend limit enforcement"
            onChange={(event) => setEnforcement(event.target.value as Enforcement)}
            style={controlStyle}
          >
            <option value="off">Off</option>
            <option value="notify">Notify</option>
            <option value="block">Block</option>
          </select>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-3)' }}>
          {ENFORCEMENT_COPY[enforcement]}
        </p>

        {enforcement === 'block' && state.enforcement !== 'block' ? (
          <div
            role="status"
            className="rounded-md border px-3 py-2 text-xs leading-relaxed"
            style={{
              borderColor: 'var(--settings-border)',
              color: 'var(--settings-destructive-text)',
            }}
          >
            Saving this starts refusing members&rsquo; Cloud turns once the cap is reached. Work
            already running is unaffected; new turns are declined until the cap is raised or the
            month rolls over.
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!canSave}
            onClick={() =>
              save.mutate({
                monthlyCapCredits: capCredits,
                enforcement,
                alertThresholdPct: threshold,
              })
            }
            className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {save.isPending ? 'Saving…' : state.configured ? 'Update limit' : 'Set limit'}
          </button>
          {state.configured ? (
            <button
              type="button"
              disabled={!canManageLimit || remove.isPending}
              onClick={() =>
                confirm({
                  title: 'Remove the workspace spend limit?',
                  description:
                    'Spending is no longer capped. Members can run turns without the limit refusing them, and the workspace can exceed the budget you set.',
                  confirmLabel: 'Remove limit',
                  onConfirm: () => remove.mutate(),
                })
              }
              className="rounded-md border px-3 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              style={{ borderColor: 'var(--settings-border)', color: 'var(--text-1)' }}
            >
              {remove.isPending ? 'Removing…' : 'Remove limit'}
            </button>
          ) : null}
          {save.isError || remove.isError ? (
            <span
              role="alert"
              className="text-xs"
              style={{ color: 'var(--settings-destructive-text)' }}
            >
              {toUserMessage(
                save.error ?? remove.error,
                save.isError
                  ? 'The spend limit could not be saved. Try again.'
                  : 'The spend limit could not be removed. Try again.',
              )}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}

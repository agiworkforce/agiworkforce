'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  routeOverrideStepUpScope,
  routeRollbackStepUpScope,
} from '@agiworkforce/cloud-contracts/staff-console';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import {
  ROUTE_OVERRIDE_STAGE_ALL,
  ROUTE_OVERRIDE_STAGE_COHORT,
  ROUTE_OVERRIDE_STAGE_OFF,
  parseRouteOverrideLabel,
  percentStage,
  routeChangePhrase,
  type RouteOverrideStage,
} from '@/lib/feature-flags/route-override-key';
import type {
  RouteHealthReading,
  RouteOverrideView,
} from '@/lib/server/managed-cloud-routing/route-override-admin';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import { formatDateTime, formatLatencyMs, formatRate } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from './staff-admin-request';

const ROUTING_PATH = '/api/admin/routing';
const PROPOSALS_PATH = '/api/admin/routing/proposals';
const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';
const DEFAULT_PERCENT = 10;
const STAGE_KINDS = ['cohort', 'percent', 'all'] as const;
type StageKind = (typeof STAGE_KINDS)[number];

const STAGE_KIND_LABEL: Record<StageKind, string> = {
  cohort: 'Staff cohort',
  percent: 'A percentage of accounts',
  all: 'Everyone',
};

interface RoutingViewer {
  canApply: boolean;
  canPropose: boolean;
}

interface RoutingBody {
  overrides: RouteOverrideView[];
  viewer: RoutingViewer;
}

function describeStage(stage: RouteOverrideStage): string {
  if (stage === ROUTE_OVERRIDE_STAGE_OFF) return 'the compiled route for everyone';
  if (stage === ROUTE_OVERRIDE_STAGE_COHORT) return 'the staff cohort';
  if (stage === ROUTE_OVERRIDE_STAGE_ALL) return 'everyone';
  return `${stage.slice(stage.indexOf(':') + 1)}% of accounts and the staff cohort`;
}

function describeLabel(label: string): string {
  const parsed = parseRouteOverrideLabel(label);
  if (!parsed || parsed.provider === null) return 'compiled route for everyone';
  return `${parsed.provider} for ${describeStage(parsed.stage)}`;
}

function stageFor(kind: StageKind, percentage: number): RouteOverrideStage {
  if (kind === 'cohort') return ROUTE_OVERRIDE_STAGE_COHORT;
  if (kind === 'all') return ROUTE_OVERRIDE_STAGE_ALL;
  return percentStage(percentage);
}

function HealthCell({ health }: { health: RouteHealthReading | null }) {
  if (!health) return <span className="text-muted-foreground">unreadable</span>;
  if (health.sampleCount === 0) return <span className="text-muted-foreground">no samples</span>;
  return (
    <span className="tabular-nums">
      {health.sampleCount} samples · {formatRate(health.successRate)} ok ·{' '}
      {formatRate(health.serverErrorRate)} errors · {formatRate(health.timeoutRate)} timeouts · p95{' '}
      {formatLatencyMs(health.ttftP95Ms)}
      {health.available ? '' : ' · cooling down'}
    </span>
  );
}

interface CardProps {
  override: RouteOverrideView;
  viewer: RoutingViewer;
  busy: boolean;
  onApply: (
    override: RouteOverrideView,
    provider: string,
    stage: RouteOverrideStage,
    typed: string,
  ) => void;
  onRollback: (override: RouteOverrideView, typed: string) => void;
  onPropose: (override: RouteOverrideView, provider: string, stage: RouteOverrideStage) => void;
}

function OverrideCard({ override, viewer, busy, onApply, onRollback, onPropose }: CardProps) {
  const alternatives = override.routes.filter((route) => !route.compiled);
  const [provider, setProvider] = useState(
    override.provider ?? alternatives[0]?.provider ?? override.routes[0]?.provider ?? '',
  );
  const [kind, setKind] = useState<StageKind>('cohort');
  const [percentage, setPercentage] = useState(DEFAULT_PERCENT);
  const [typed, setTyped] = useState('');
  const stage = stageFor(kind, percentage);
  const phrase = routeChangePhrase(override.modelKey, provider);
  const stopPhrase = override.provider
    ? routeChangePhrase(override.modelKey, override.provider)
    : null;
  const rollbackPhrase = override.rollbackProvider
    ? routeChangePhrase(override.modelKey, override.rollbackProvider)
    : null;
  const id = (name: string) => `routing-${name}-${override.flagKey}`;

  return (
    <div role="group" aria-label={override.modelKey} className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium">{override.modelKey}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Serving {describeLabel(override.label)}
            {override.cohortAccountCount > 0
              ? ` · ${override.cohortAccountCount} named ${override.cohortAccountCount === 1 ? 'account' : 'accounts'} in the cohort`
              : ''}
          </p>
        </div>
        <span
          className={`rounded-full border px-3 py-1 text-sm ${override.stage === ROUTE_OVERRIDE_STAGE_OFF ? 'border-border text-muted-foreground' : 'border-foreground/30'}`}
        >
          {override.stage === ROUTE_OVERRIDE_STAGE_OFF ? 'Compiled' : override.stage}
        </span>
      </div>

      <ul className="mt-3 flex flex-col gap-1 text-sm">
        {override.routes.map((route) => (
          <li key={route.routeId} className="flex flex-wrap gap-x-2">
            <span className="font-medium">{route.provider}</span>
            <span className="text-muted-foreground">
              {route.compiled ? 'compiled route' : 'alternative'}
            </span>
            <HealthCell health={override.healthReadable ? route.health : null} />
          </li>
        ))}
      </ul>

      <p className="mt-3 text-sm text-muted-foreground">
        {override.lastChange
          ? `Set to ${describeLabel(override.lastChange.after[0] ?? '')} by ${override.lastChange.actorLabel ?? 'an unknown operator'} on ${formatDateTime(override.lastChange.at)}${override.lastChange.status === 'rolled_back' ? ' (a rollback)' : ''}.`
          : 'Never changed in this console.'}
      </p>
      {override.proposal?.pending ? (
        <p className="mt-1 text-sm">
          Proposed: {describeLabel(override.proposal.label)}, by{' '}
          {override.proposal.actorLabel ?? 'an unknown operator'} on{' '}
          {formatDateTime(override.proposal.at)}.
        </p>
      ) : null}

      {viewer.canApply || viewer.canPropose ? (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={id('provider')} className="text-sm text-muted-foreground">
              Route
            </label>
            <select
              id={id('provider')}
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              className={FIELD_CLASS}
            >
              {override.routes.map((route) => (
                <option key={route.routeId} value={route.provider}>
                  {route.provider}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={id('stage')} className="text-sm text-muted-foreground">
              Who it reaches
            </label>
            <select
              id={id('stage')}
              value={kind}
              onChange={(event) => setKind(event.target.value as StageKind)}
              className={FIELD_CLASS}
            >
              {STAGE_KINDS.map((value) => (
                <option key={value} value={value}>
                  {STAGE_KIND_LABEL[value]}
                </option>
              ))}
            </select>
          </div>
          {kind === 'percent' ? (
            <div className="flex flex-col gap-1">
              <label htmlFor={id('percent')} className="text-sm text-muted-foreground">
                Percent
              </label>
              <input
                id={id('percent')}
                type="number"
                min={1}
                max={99}
                value={percentage}
                onChange={(event) => setPercentage(Number(event.target.value))}
                className={`${FIELD_CLASS} w-24`}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {viewer.canApply ? (
        <>
          <div className="mt-3 flex flex-col gap-1">
            <label htmlFor={id('phrase')} className="text-sm text-muted-foreground">
              Type {phrase} to confirm
            </label>
            <input
              id={id('phrase')}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={phrase}
              autoComplete="off"
              className={`${FIELD_CLASS} w-full max-w-sm`}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !provider || typed.trim() !== phrase}
              onClick={() => onApply(override, provider, stage, typed)}
              className={ACTION_CLASS}
            >
              Apply
            </button>
            {stopPhrase && override.stage !== ROUTE_OVERRIDE_STAGE_OFF ? (
              <button
                type="button"
                disabled={busy || typed.trim() !== stopPhrase}
                onClick={() =>
                  onApply(override, override.provider ?? provider, ROUTE_OVERRIDE_STAGE_OFF, typed)
                }
                className={DESTRUCTIVE_CLASS}
              >
                Stop override
              </button>
            ) : null}
            {override.rollbackTo && rollbackPhrase ? (
              <button
                type="button"
                disabled={busy || typed.trim() !== rollbackPhrase}
                onClick={() => onRollback(override, typed)}
                className={ACTION_CLASS}
              >
                Roll back to {describeLabel(override.rollbackTo)}
              </button>
            ) : null}
          </div>
          {stopPhrase && stopPhrase !== phrase && override.stage !== ROUTE_OVERRIDE_STAGE_OFF ? (
            <p className="mt-2 text-sm text-muted-foreground">
              To stop or roll back, type {rollbackPhrase ?? stopPhrase} instead.
            </p>
          ) : null}
        </>
      ) : viewer.canPropose ? (
        <div className="mt-4">
          <button
            type="button"
            disabled={busy || !provider}
            onClick={() => onPropose(override, provider, stage)}
            className={ACTION_CLASS}
          >
            Propose to the CEO
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Which managed route serves a model, changed at runtime and staged: the staff
 * cohort first, then a percentage, then everyone, each step past the cohort held
 * to the compiled route's health. Stopping serves the compiled route again within
 * one flag cache period.
 */
export default function RoutingControlPanel() {
  const [body, setBody] = useState<RoutingBody | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      const loaded = await requestJson<RoutingBody>(ROUTING_PATH);
      // An answer that is not the routing view (a proxy page, a changed route) is an error, not a view.
      if (!Array.isArray(loaded?.overrides)) {
        throw new Error('The routing control answered with something this page cannot read.');
      }
      setBody(loaded);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the routing control.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (override: RouteOverrideView, success: string, action: () => Promise<unknown>) => {
      setBusyKey(override.flagKey);
      setNotice(null);
      setError(null);
      try {
        await action();
        setNotice(success);
        await load();
      } catch (e) {
        if (!isStepUpCancelled(e)) setError(toUserMessage(e, 'The route did not change.'));
      } finally {
        setBusyKey(null);
      }
    },
    [load],
  );

  const apply = useCallback(
    (override: RouteOverrideView, provider: string, stage: RouteOverrideStage, typed: string) => {
      const stopping = stage === ROUTE_OVERRIDE_STAGE_OFF;
      confirm({
        title: stopping
          ? `Stop the override on ${override.modelKey}?`
          : `Serve ${override.modelKey} through ${provider} for ${describeStage(stage)}?`,
        description: stopping
          ? `Every request for ${override.modelKey} goes back to the compiled route within a minute. Conversations on ${override.provider ?? provider} lose their warm cache once.`
          : `Requests for ${override.modelKey} from ${describeStage(stage)} move to ${provider} within a minute, and each conversation that moves loses its warm cache once. If ${provider} fails, the compiled route takes over.`,
        confirmLabel: stopping ? 'Stop override' : 'Apply',
        destructive: stopping,
        onConfirm: () =>
          run(
            override,
            `${override.modelKey} now serves ${describeLabel(`${provider}:${stage}`)}.`,
            () =>
              sendWithStepUp(
                withStepUp,
                ROUTING_PATH,
                'POST',
                { modelKey: override.modelKey, provider, stage, confirm: typed.trim() },
                routeOverrideStepUpScope(override.modelKey, provider, stage),
                'The route did not change.',
              ),
          ),
      });
    },
    [confirm, run, withStepUp],
  );

  const rollback = useCallback(
    (override: RouteOverrideView, typed: string) => {
      if (!override.rollbackTo) return;
      confirm({
        title: `Roll ${override.modelKey} back?`,
        description: `It returns to ${describeLabel(override.rollbackTo)} within a minute. Conversations that move lose their warm cache once.`,
        confirmLabel: 'Roll back',
        destructive: false,
        onConfirm: () =>
          run(override, `${override.modelKey} rolled back.`, () =>
            sendWithStepUp(
              withStepUp,
              ROUTING_PATH,
              'DELETE',
              { modelKey: override.modelKey, confirm: typed.trim() },
              routeRollbackStepUpScope(override.modelKey),
              'The route did not change.',
            ),
          ),
      });
    },
    [confirm, run, withStepUp],
  );

  const propose = useCallback(
    (override: RouteOverrideView, provider: string, stage: RouteOverrideStage) => {
      confirm({
        title: `Propose ${provider} for ${override.modelKey}?`,
        description: `The CEO sees the proposal beside this model. Nothing changes until the CEO applies it.`,
        confirmLabel: 'Propose',
        destructive: false,
        onConfirm: () =>
          run(override, 'Proposal sent to the CEO.', () =>
            sendWithStepUp(
              withStepUp,
              PROPOSALS_PATH,
              'POST',
              { modelKey: override.modelKey, provider, stage },
              override.modelKey,
              'The proposal was not recorded.',
            ),
          ),
      });
    },
    [confirm, run, withStepUp],
  );

  return (
    <section aria-label="Model routes" className="flex flex-col gap-4">
      <div>
        <h2 className="text-h5">Model routes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Serve a model through another admitted provider, staff first, then a share of accounts,
          then everyone.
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
      {body === null && !error ? <Spinner /> : null}
      {body?.overrides.map((override) => (
        <OverrideCard
          key={override.flagKey}
          override={override}
          viewer={body.viewer}
          busy={busyKey === override.flagKey}
          onApply={apply}
          onRollback={rollback}
          onPropose={propose}
        />
      ))}
    </section>
  );
}

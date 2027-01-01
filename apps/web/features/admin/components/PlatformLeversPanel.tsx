'use client';

import { OPERATOR_PLATFORM_LEVERS_PATH } from '@agiworkforce/cloud-contracts';
import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { PlatformLeverView } from '@/lib/feature-flags/platform-lever-admin';
import type { LeverSetting } from '@/lib/feature-flags/platform-levers';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from './staff-admin-request';

const LEVERS_ENDPOINT = OPERATOR_PLATFORM_LEVERS_PATH;
const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full max-w-sm rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';

const SOURCE_LABEL: Record<PlatformLeverView['source'], string> = {
  env_pin: 'pinned off by the deployment',
  runtime: 'set in this console',
  env_default: 'from the deployment variable, until set here',
  default: 'built-in default, until set here',
  store_unavailable: 'the lever store could not be read, so it holds its safe side',
};

const opposite = (setting: LeverSetting): LeverSetting => (setting === 'on' ? 'off' : 'on');
const turnLabel = (setting: LeverSetting) => (setting === 'on' ? 'Turn on' : 'Turn off');
const turnedLabel = (setting: string | undefined) =>
  setting === 'on' ? 'Turned on' : setting === 'off' ? 'Turned off' : 'Changed';

function LeverCard({
  lever,
  busy,
  onChange,
}: {
  lever: PlatformLeverView;
  busy: boolean;
  onChange: (
    lever: PlatformLeverView,
    target: LeverSetting,
    rollback: boolean,
    typed: string,
  ) => void;
}) {
  const [typed, setTyped] = useState('');
  const target = opposite(lever.effective);
  const pinned = lever.pinnedByEnv;
  const targetPhrase = lever.typedPhrase[target];
  const refused = lever.refused[target];
  const mayRollBack = lever.rollbackTo !== lever.effective && !refused;
  const rollbackTo = mayRollBack ? lever.rollbackTo : null;
  const rollbackPhrase = rollbackTo ? lever.typedPhrase[rollbackTo] : undefined;
  const phrase = targetPhrase ?? rollbackPhrase;
  const phraseOk = (needed: string | undefined) => needed === undefined || typed.trim() === needed;
  const blockedByPin = (setting: LeverSetting) => pinned && setting === 'on';
  const fieldId = `lever-phrase-${lever.key}`;

  return (
    <div role="group" aria-label={lever.label} className={CARD_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium">{lever.label}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {lever.effective === 'on' ? 'On' : 'Off'}, {SOURCE_LABEL[lever.source]}
          </p>
        </div>
        <span
          className={`rounded-md border px-3 py-1 text-sm ${lever.effective === 'on' ? 'border-border' : 'border-border text-muted-foreground'}`}
        >
          {lever.effective === 'on' ? 'On' : 'Off'}
        </span>
      </div>
      <p className="mt-3 text-sm">{lever.effective === 'on' ? lever.onEffect : lever.offEffect}</p>
      {pinned ? (
        <p className="mt-3 text-sm text-danger">
          {lever.envVar}={lever.envValue ?? 'off'} keeps this lever off. Remove the variable or set
          it to true and redeploy first.
        </p>
      ) : null}
      <p className="mt-3 text-sm text-muted-foreground">
        {lever.lastChange
          ? `${turnedLabel(lever.lastChange.after[0])} by ${lever.lastChange.actorLabel ?? 'an unknown operator'} on ${formatDateTime(lever.lastChange.at)}${lever.lastChange.status === 'rolled_back' ? ' (a rollback)' : ''}.`
          : 'Never changed in this console.'}
      </p>
      {refused ? <p className="mt-3 text-sm text-muted-foreground">{refused}</p> : null}
      {phrase && !refused ? (
        <div className="mt-3 flex flex-col gap-1">
          <label htmlFor={fieldId} className="text-sm text-muted-foreground">
            Type {phrase} to confirm
          </label>
          <input
            id={fieldId}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={phrase}
            autoComplete="off"
            className={FIELD_CLASS}
          />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {refused ? null : (
          <button
            type="button"
            disabled={busy || blockedByPin(target) || !phraseOk(targetPhrase)}
            onClick={() => onChange(lever, target, false, typed)}
            className={targetPhrase ? DESTRUCTIVE_CLASS : ACTION_CLASS}
          >
            {turnLabel(target)}
          </button>
        )}
        {rollbackTo ? (
          <button
            type="button"
            disabled={busy || blockedByPin(rollbackTo) || !phraseOk(rollbackPhrase)}
            onClick={() => onChange(lever, rollbackTo, true, typed)}
            className={ACTION_CLASS}
          >
            Roll back to {rollbackTo}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Switches that used to live only in deployment variables. A change applies to
 * the next request on every instance; the variable set to off stays the
 * break-glass that no change here can override.
 */
export default function PlatformLeversPanel() {
  const [levers, setLevers] = useState<PlatformLeverView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      const body = await requestJson<{ levers: PlatformLeverView[] }>(LEVERS_ENDPOINT);
      setLevers(body.levers);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the platform levers.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const change = useCallback(
    (lever: PlatformLeverView, target: LeverSetting, rollback: boolean, typed: string) => {
      const phrase = lever.typedPhrase[target];
      confirm({
        title: rollback
          ? `Roll ${lever.label.toLowerCase()} back to ${target}?`
          : `${turnLabel(target)} ${lever.label.toLowerCase()}?`,
        description: `${target === 'on' ? lever.onEffect : lever.offEffect} It applies to the next request on every instance.`,
        confirmLabel: rollback ? 'Roll back' : turnLabel(target),
        destructive: phrase !== undefined || target === 'off',
        onConfirm: async () => {
          setBusyKey(lever.key);
          setNotice(null);
          setError(null);
          try {
            const body = rollback
              ? { action: 'rollback', key: lever.key, ...(phrase ? { confirm: typed.trim() } : {}) }
              : {
                  action: 'set',
                  key: lever.key,
                  setting: target,
                  ...(phrase ? { confirm: typed.trim() } : {}),
                };
            const { lever: changed } = await sendWithStepUp<{ lever: PlatformLeverView }>(
              withStepUp,
              LEVERS_ENDPOINT,
              'POST',
              body,
              lever.key,
              'The lever did not change.',
            );
            setNotice(`${lever.label} is now ${target}.`);
            await load();
            if (changed.warning) setError(changed.warning);
          } catch (e) {
            if (!isStepUpCancelled(e)) setError(toUserMessage(e, 'The lever did not change.'));
          } finally {
            setBusyKey(null);
          }
        },
      });
    },
    [confirm, load, withStepUp],
  );

  return (
    <section aria-label="Platform levers" className="flex flex-col gap-4">
      <div>
        <h2 className="text-h5">Platform levers</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          A variable set to off keeps its lever off.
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
      {levers === null && !error ? <Spinner /> : null}
      {levers?.map((lever) => (
        <LeverCard key={lever.key} lever={lever} busy={busyKey === lever.key} onChange={change} />
      ))}
    </section>
  );
}

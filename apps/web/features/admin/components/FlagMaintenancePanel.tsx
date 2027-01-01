'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import {
  OPERATOR_STALE_FLAGS_PATH,
  type OperatorStaleFlagsCleanUpResult,
  type OperatorStaleFlagsList,
} from '@agiworkforce/cloud-contracts';
import { countOf } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from './staff-admin-request';

const ENDPOINT = OPERATOR_STALE_FLAGS_PATH;
const STALE_FLAGS_TARGET = 'stale-flags';
const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';

type StaleList = OperatorStaleFlagsList;

/** Archive the flags that have stopped deciding anything; kill switches are always kept. */
export default function FlagMaintenancePanel() {
  const [list, setList] = useState<StaleList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      setList(await requestJson<StaleList>(ENDPOINT));
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the stale flags.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const archivable = list?.stale.filter((flag) => !flag.killSwitch) ?? [];

  const cleanUp = () =>
    confirm({
      title: `Archive ${countOf(archivable.length, 'stale flag', 'stale flags')}?`,
      description: `${archivable.map((flag) => flag.key).join(', ')} ${archivable.length === 1 ? 'is' : 'are'} archived, not deleted. Every account gets the code's default. Kill switches are kept.`,
      confirmLabel: 'Archive',
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          const result = await sendWithStepUp<OperatorStaleFlagsCleanUpResult>(
            withStepUp,
            ENDPOINT,
            'POST',
            {},
            STALE_FLAGS_TARGET,
            'Nothing was archived.',
          );
          setNotice(
            `Archived ${result.archived.length}; kept ${result.retained.length} that are still holding something.`,
          );
          await load();
        } catch (e) {
          if (!isStepUpCancelled(e)) setError(toUserMessage(e, 'Nothing was archived.'));
        } finally {
          setBusy(false);
        }
      },
    });

  return (
    <section aria-label="Stale flags" className={CARD_CLASS}>
      <h2 className="text-h5">Stale flags</h2>
      {dialog}
      {stepUpDialog}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {list === null && !error ? <Spinner /> : null}
      {list ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            Expired, or unchanged for {list.staleAfterDays} days.
          </p>
          {list.stale.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No flag is stale.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-1">
              {list.stale.map((flag) => (
                <li key={flag.key} className="text-sm">
                  {flag.key}{' '}
                  <span className="text-muted-foreground">
                    {flag.reason}, {flag.ageDays} days
                    {flag.killSwitch ? ', kill switch, kept' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {list.misconfigured.length > 0 ? (
            <div className="mt-3 text-sm text-danger">
              <p>Misconfigured:</p>
              <ul className="mt-1 list-disc pl-5">
                {list.misconfigured.map((entry) => (
                  <li key={entry.key}>{entry.problems.join('; ')}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <button
            type="button"
            disabled={busy || archivable.length === 0}
            onClick={cleanUp}
            className={`${ACTION_CLASS} mt-4`}
          >
            Archive stale flags
          </button>
        </>
      ) : null}
    </section>
  );
}

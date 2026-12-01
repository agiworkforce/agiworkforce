'use client';

import {
  OPERATOR_DATA_REGION_PATH,
  OPERATOR_PRODUCT_UPDATES_PATH,
} from '@agiworkforce/cloud-contracts';
import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { PendingRegionMove } from '@/lib/server/data-region';
import type { AnnounceableRelease } from '@/lib/services/product-update-notification-service';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import { adminMutate } from './admin-mutate';

const REGION_ENDPOINT = OPERATOR_DATA_REGION_PATH;
const UPDATES_ENDPOINT = OPERATOR_PRODUCT_UPDATES_PATH;
const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';

/** Finish a workspace's requested data region move, and announce a release note. */
export default function OperationsControlsPanel() {
  const [moves, setMoves] = useState<PendingRegionMove[] | null>(null);
  const [releases, setReleases] = useState<AnnounceableRelease[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirmAction();

  const load = useCallback(async () => {
    try {
      const [region, updates] = await Promise.all([
        requestJson<{ moves: PendingRegionMove[] }>(REGION_ENDPOINT),
        requestJson<{ releases: AnnounceableRelease[] }>(UPDATES_ENDPOINT),
      ]);
      setMoves(region.moves);
      setReleases(updates.releases);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load region moves and release notes.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (work: () => Promise<unknown>, done: string, failed: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await work();
        setNotice(done);
        await load();
      } catch (e) {
        setError(toUserMessage(e, failed));
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const completeMove = (move: PendingRegionMove) =>
    confirm({
      title: `Mark ${move.name}'s move to ${move.to} complete?`,
      description: `Do this only after the runbook's copy into ${move.to} is verified; the console cannot check it. The workspace is recorded in ${move.to} from now on and its request is cleared, so moving back needs a new request from the workspace.`,
      confirmLabel: 'Mark complete',
      destructive: true,
      onConfirm: () =>
        run(
          () =>
            adminMutate(REGION_ENDPOINT, 'POST', {
              organizationId: move.organizationId,
              region: move.to,
            }),
          `${move.name} now lives in ${move.to}.`,
          'The move was not completed.',
        ),
    });

  const announce = (release: AnnounceableRelease) =>
    confirm({
      title: `Announce "${release.headline}"?`,
      description:
        'Every account that turned on product update notifications gets an in-app notice and a push to its phone. A sent push cannot be taken back, and each release can be announced once.',
      confirmLabel: 'Announce',
      destructive: true,
      onConfirm: () =>
        run(
          () => adminMutate(UPDATES_ENDPOINT, 'POST', { release: release.release }),
          `Announcing "${release.headline}".`,
          'The announcement did not start.',
        ),
    });

  return (
    <section aria-label="Operations controls" className="flex flex-col gap-4">
      <h2 className="text-h5">Data regions and announcements</h2>
      {dialog}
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
      {moves === null && !error ? <Spinner /> : null}
      {moves ? (
        <div className={CARD_CLASS}>
          <p className="text-base font-medium">Requested data region moves</p>
          {moves.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No workspace is waiting for a move.
            </p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border">
              {moves.map((move) => (
                <li
                  key={move.organizationId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{move.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {move.from} to {move.to} · requested {formatDateTime(move.requestedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => completeMove(move)}
                    className={ACTION_CLASS}
                  >
                    Mark complete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      {releases ? (
        <div className={CARD_CLASS}>
          <p className="text-base font-medium">Release notes</p>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {releases.map((release) => (
              <li
                key={release.release}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{release.headline}</p>
                  <p className="text-sm text-muted-foreground">
                    {release.date}
                    {release.announcedAt
                      ? ` · announced ${formatDateTime(release.announcedAt)}`
                      : ' · not announced'}
                  </p>
                </div>
                {release.announcedAt ? null : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => announce(release)}
                    className={ACTION_CLASS}
                  >
                    Announce
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

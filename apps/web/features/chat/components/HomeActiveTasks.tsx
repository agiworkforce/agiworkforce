'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { ListChecks } from '@agiworkforce/icons';
import { Button, Spinner } from '@agiworkforce/ui';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import { pollWhileWatched } from '@agiworkforce/client-runtime';
import { isLiveTaskState, isPausableState, useOnlineStatus } from '@agiworkforce/unified-chat';
import { useAuthStore } from '@shared/stores/authentication-store';
import {
  useAccountReadFailed,
  useAccountReading,
  useRereadAccount,
} from '@shared/hooks/use-account-read-retry';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';
import { createWebCloudTasksClient } from '@/features/tasks/services/cloud-tasks-client';
import { TASKS_PAGE_ROUTE } from '../lib/agi-work';
import { START_ROW_CLASS, START_ROW_ICON_CLASS } from './HomeStarters/start-row';

export const HOME_ACTIVE_FETCH_LIMIT = 25;
export const HOME_ACTIVE_VISIBLE_LIMIT = 3;
export const HOME_ACTIVE_POLL_INTERVAL_MS = 15_000;

function runState(run: CloudAgentRun): CloudAgentRun['state'] {
  return run.workState ?? run.state;
}

function isUnfinished(run: CloudAgentRun): boolean {
  return isLiveTaskState(runState(run)) && Boolean(runTitle(run));
}

function runTitle(run: CloudAgentRun): string {
  return run.conversationTitle?.trim() || run.conversationPreview?.trim() || '';
}

function runHref(run: CloudAgentRun): string {
  if (run.conversationId) return conversationHref(run.conversationId);
  return `${TASKS_PAGE_ROUTE}?run=${encodeURIComponent(run.id)}`;
}

/** The work this person left open, one press away; the Tasks page holds the rest. */
export function HomeActiveTasks() {
  const { t } = useTranslation('chat');
  const online = useOnlineStatus();
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const accountFailed = useAccountReadFailed();
  const accountReading = useAccountReading();
  const rereadAccount = useRereadAccount();
  const client = useMemo(() => createWebCloudTasksClient(), []);
  const [runs, setRuns] = useState<readonly CloudAgentRun[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloading, setReloading] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const page = await client.listRuns({ limit: HOME_ACTIVE_FETCH_LIMIT, signal });
        if (signal?.aborted) return;
        setRuns(page.runs.filter(isUnfinished));
        setLoadFailed(false);
      } catch {
        if (!signal?.aborted) setLoadFailed(true);
      }
    },
    [client],
  );

  useEffect(() => {
    if (!userId) return undefined;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, userId]);

  const retry = async () => {
    if (!userId) {
      rereadAccount();
      return;
    }
    setReloading(true);
    await load();
    setReloading(false);
  };

  const hasUnfinished = (runs?.length ?? 0) > 0;
  const selfAdvancing = runs?.some((run) => isPausableState(runState(run))) ?? false;
  useEffect(() => {
    if (!hasUnfinished) return undefined;
    const controller = new AbortController();
    const stop = pollWhileWatched(() => load(controller.signal), {
      intervalMs: HOME_ACTIVE_POLL_INTERVAL_MS,
      selfAdvancing,
    });
    return () => {
      stop();
      controller.abort();
    };
  }, [hasUnfinished, load, selfAdvancing]);

  const label = t('start.unfinished', { defaultValue: 'Unfinished work' });

  if (userId ? loadFailed && !runs : accountFailed) {
    // Without a connection the page already says so, and a retry could not succeed.
    if (online === false) return null;
    const retrying = userId ? reloading : accountReading;
    return (
      <section
        aria-label={label}
        className="flex min-h-8 items-center gap-3 px-2 text-sm text-muted-foreground"
        data-testid="home-active-tasks-error"
      >
        <p className="min-w-0 flex-1">Could not load your active tasks.</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 rounded-md px-3"
          aria-busy={retrying || undefined}
          aria-disabled={retrying || undefined}
          onClick={() => {
            if (!retrying) void retry();
          }}
        >
          {retrying && <Spinner size="sm" aria-hidden="true" />}
          Retry
        </Button>
      </section>
    );
  }

  if (!userId || !runs || !hasUnfinished) return null;

  return (
    <ul aria-label={label} data-testid="home-active-tasks" className="flex flex-col">
      {runs.slice(0, HOME_ACTIVE_VISIBLE_LIMIT).map((run) => (
        <li key={run.id}>
          <Link
            href={runHref(run)}
            className={START_ROW_CLASS}
            data-testid={`home-active-task-${run.id}`}
          >
            <ListChecks className={START_ROW_ICON_CLASS} aria-hidden="true" />
            <span className="min-w-0 truncate">
              {t('start.continue', { title: runTitle(run), defaultValue: 'Continue: {{title}}' })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostBridge, HostUpdateAvailability } from '@agiworkforce/local-runtime-contract';
import { getItem, setItem } from '@shared/utils/localStorage';
import { useReadyUpdate } from '../lib/ready-update';
import { installUpdate, type UpdateInstallFeedback } from '../lib/update-install';
import { PRODUCT_NAMES } from '@agiworkforce/types';

const LAST_CHECK_KEY = 'agi-desktop-update-last-check:v1';
const DISMISSED_VERSION_KEY = 'agi-desktop-update-dismissed-version:v1';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1_000;

function InstallFeedback({
  feedback,
  fallback,
}: {
  feedback: UpdateInstallFeedback | null;
  fallback: string;
}) {
  if (feedback?.kind === 'error') {
    return (
      <p role="alert" className="text-xs text-destructive-text">
        {feedback.message}
      </p>
    );
  }
  return <p className="text-xs text-muted-foreground">{feedback?.message ?? fallback}</p>;
}

export function DesktopUpdateNotice({ host }: { host: HostBridge }) {
  const [update, setUpdate] = useState<HostUpdateAvailability | null>(null);
  const [ready, setReady] = useState<{ version: string | null } | null>(null);
  const [feedback, setFeedback] = useState<UpdateInstallFeedback | null>(null);
  const readyGeneration = useRef(0);

  useEffect(() => {
    let retired = false;
    readyGeneration.current += 1;
    setReady(null);
    setUpdate(null);
    setFeedback(null);
    const unsubscribe = host.onRuntimeEvent((event) => {
      if (retired || event.kind !== 'update-ready') return;
      readyGeneration.current += 1;
      setReady({ version: event.version || null });
      setUpdate(null);
      setFeedback(null);
    });
    return () => {
      retired = true;
      readyGeneration.current += 1;
      unsubscribe();
    };
  }, [host]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const check = async () => {
      const generation = readyGeneration.current;
      setItem(LAST_CHECK_KEY, Date.now());
      try {
        const result = await host.checkForUpdate();
        if (cancelled || generation !== readyGeneration.current) return;
        // The manual Settings row owns update-check errors and retry.
        if (result.failure !== undefined) return;
        if (result.readyToInstall) {
          setReady({
            version:
              result.stagedVersion === undefined ? result.version || null : result.stagedVersion,
          });
          setUpdate(null);
        } else if (
          result.available &&
          !result.downloading &&
          !result.waitingForNetwork &&
          getItem<string | null>(DISMISSED_VERSION_KEY, null) !== result.version
        ) {
          setUpdate(result);
        } else {
          setUpdate(null);
        }
      } catch {
        // An older shell rejects a check it could not make.
      }
    };

    const elapsed = Date.now() - getItem<number>(LAST_CHECK_KEY, 0);
    const firstDelay = Math.max(0, CHECK_INTERVAL_MS - elapsed);
    timer = setTimeout(() => {
      void check();
      timer = setInterval(() => void check(), CHECK_INTERVAL_MS);
    }, firstDelay);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [host]);

  const install = useCallback(
    async (restart: boolean) => {
      setFeedback(null);
      setFeedback(await installUpdate(host, restart));
    },
    [host],
  );

  const canRestart = host.restartToUpdate !== undefined;
  const restartIsReady = ready !== null && canRestart;
  const shownInList = useReadyUpdate((state) => state.rows > 0) && restartIsReady;

  useEffect(() => {
    if (!restartIsReady) return undefined;
    useReadyUpdate.setState({ restart: () => void install(true) });
    return () => useReadyUpdate.setState({ restart: null, feedback: null });
  }, [install, restartIsReady]);

  useEffect(() => {
    if (restartIsReady) useReadyUpdate.setState({ feedback });
  }, [feedback, restartIsReady]);

  if (shownInList) return null;

  if (ready) {
    return (
      <aside
        role="status"
        aria-live="polite"
        className="pointer-events-auto flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-foreground shadow-lg"
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {`${PRODUCT_NAMES.desktop}${ready.version ? ` ${ready.version}` : ' update'} is ready to install`}
          </p>
          <InstallFeedback
            feedback={feedback}
            fallback={
              canRestart
                ? 'Restart to finish updating.'
                : 'Download the signed macOS installer to finish updating.'
            }
          />
        </div>
        <button
          type="button"
          className="shrink-0 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          onClick={() => void install(canRestart)}
        >
          {canRestart ? 'Relaunch to update' : 'Download installer'}
        </button>
        <button
          type="button"
          className="shrink-0 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => {
            setFeedback(null);
            setReady(null);
          }}
        >
          Later
        </button>
      </aside>
    );
  }

  if (!update) return null;

  return (
    <aside
      role="status"
      aria-live="polite"
      className="pointer-events-auto flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-foreground shadow-lg"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          {PRODUCT_NAMES.desktop} {update.version} is available
        </p>
        <InstallFeedback
          feedback={feedback}
          fallback="Download the signed macOS installer when you are ready."
        />
      </div>
      <button
        type="button"
        className="shrink-0 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
        onClick={() => void install(false)}
      >
        Download installer
      </button>
      <button
        type="button"
        className="shrink-0 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => {
          setItem(DISMISSED_VERSION_KEY, update.version);
          setFeedback(null);
          setUpdate(null);
        }}
      >
        Later
      </button>
    </aside>
  );
}

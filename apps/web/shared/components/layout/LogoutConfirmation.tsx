'use client';

import { useEffect } from 'react';
import { translateUi, useConfirmAction } from '@agiworkforce/ui';
import { showLogOutProgress } from '@shared/hooks/useLogOut';
import { logger } from '@shared/lib/logger';

type LogOut = () => unknown;
type AskBeforeLogout = (loss: string, logOut: LogOut) => void;

const CHECK_LIMIT_MS = 10_000;
const CHECK_LOAD_DELAY_MS = 2_000;

let askBeforeLogout: AskBeforeLogout | null = null;

/** Not part of the page: every page has the account menu, few have artifacts. */
const loadCheck = () => import('@/features/chat/lib/unsaved-artifact-work');

async function unsavedWork(): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { artifactWorkLostOnLogOut } = await Promise.race([
      loadCheck(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The check did not load.')), CHECK_LIMIT_MS);
      }),
    ]);
    return artifactWorkLostOnLogOut();
  } catch (error) {
    logger.error('Could not check for unsaved artifact changes before logging out:', error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Logs out at once when nothing is lost, and otherwise asks first, naming what would be erased. */
export async function confirmLogout(logOut: LogOut): Promise<void> {
  const done = showLogOutProgress();
  try {
    const loss = await unsavedWork();
    if (loss === null || askBeforeLogout === null) await logOut();
    else askBeforeLogout(loss, logOut);
  } finally {
    done();
  }
}

/** Mounted once for the app: the account menu that asks has closed by the time the answer comes. */
export function LogoutConfirmation() {
  const { confirm, dialog } = useConfirmAction();
  useEffect(() => {
    const ask: AskBeforeLogout = (loss, logOut) =>
      confirm({
        title: translateUi('common', 'logOutLosesWorkTitle', 'Log out and lose unsaved changes?'),
        description: loss,
        confirmLabel: translateUi('common', 'logOutAnyway', 'Log out anyway'),
        cancelLabel: translateUi('common', 'cancel', 'Cancel'),
        onConfirm: logOut,
      });
    askBeforeLogout = ask;
    return () => {
      if (askBeforeLogout === ask) askBeforeLogout = null;
    };
  }, [confirm]);
  // Here before it is needed: on a slow or lost connection a log out would wait for it, or go on
  // without asking.
  useEffect(() => {
    const load = () => void loadCheck().catch(() => undefined);
    if (typeof window.requestIdleCallback !== 'function') {
      const timer = setTimeout(load, CHECK_LOAD_DELAY_MS);
      return () => clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(load);
    return () => window.cancelIdleCallback(handle);
  }, []);
  return dialog;
}

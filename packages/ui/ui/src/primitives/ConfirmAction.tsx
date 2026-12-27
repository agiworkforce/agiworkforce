'use client';

import * as React from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './AlertDialog';
import { cn } from '../cn';
import { focusedOpener } from './focusReturn';

export interface ConfirmActionRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => unknown | Promise<unknown>;
  onCancel?: () => void;
  getRestoreTarget?: () => HTMLElement | null;
}

interface PendingConfirm extends ConfirmActionRequest {
  key: number;
}

export function reportUncaughtConfirmError(error: unknown): void {
  queueMicrotask(() => {
    throw error;
  });
}

/**
 * One confirmation surface for irreversible actions. Before this, ten
 * destructive controls across settings, workspace and chat fired their
 * mutation straight from onClick, so a single mis-click revoked access,
 * unlinked a device or deleted a file with no way back.
 */
export function useConfirmAction({
  lang,
  dir,
}: Pick<React.HTMLAttributes<HTMLElement>, 'lang' | 'dir'> = {}): {
  confirm: (request: ConfirmActionRequest) => void;
  /** Takes the question away unanswered, when what it asked no longer holds. */
  dismiss: () => void;
  dialog: React.ReactElement | null;
} {
  const dialogOwnerId = React.useId();
  const [pending, setPending] = React.useState<PendingConfirm | null>(null);
  const [busy, setBusy] = React.useState(false);
  const nextKey = React.useRef(0);
  const pendingKeyRef = React.useRef<number | null>(null);
  const openerRef = React.useRef<HTMLElement | null>(null);

  // Read at the moment of the request, not when the dialog mounts. A confirm
  // raised from a menu item mounts a frame later, by which time the menu panel
  // is gone and the page has moved focus on: measured from a conversation row's
  // Delete, Cancel dropped the reader onto <body> instead of the row's trigger.
  const confirm = React.useCallback((request: ConfirmActionRequest) => {
    openerRef.current = focusedOpener();
    nextKey.current += 1;
    pendingKeyRef.current = nextKey.current;
    setBusy(false);
    setPending({ ...request, key: nextKey.current });
  }, []);

  const close = React.useCallback((key: number) => {
    if (pendingKeyRef.current !== key) return;
    pendingKeyRef.current = null;
    setPending(null);
    setBusy(false);
  }, []);

  const dismiss = React.useCallback(() => {
    if (pendingKeyRef.current !== null) close(pendingKeyRef.current);
  }, [close]);

  const run = React.useCallback(async () => {
    if (!pending || pendingKeyRef.current !== pending.key) return;
    setBusy(true);
    try {
      await pending.onConfirm();
    } finally {
      close(pending.key);
    }
  }, [pending, close]);

  const runAndReport = React.useCallback(() => {
    void run().catch(reportUncaughtConfirmError);
  }, [run]);

  const dialog = pending ? (
    <AlertDialog
      key={`${dialogOwnerId}:${pending.key}`}
      open
      onOpenChange={(open) => {
        if (open || busy || pendingKeyRef.current !== pending.key) return;
        pending.onCancel?.();
        close(pending.key);
      }}
    >
      <AlertDialogContent
        lang={lang}
        dir={dir}
        opener={openerRef.current}
        getRestoreTarget={pending.getRestoreTarget}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{pending.title}</AlertDialogTitle>
          <AlertDialogDescription>{pending.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{pending.cancelLabel ?? 'Cancel'}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              runAndReport();
            }}
            className={cn(
              pending.destructive !== false &&
                'bg-destructive text-destructive-foreground hover:bg-destructive/90',
            )}
          >
            {busy ? 'Working…' : (pending.confirmLabel ?? 'Confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ) : null;

  return { confirm, dismiss, dialog };
}

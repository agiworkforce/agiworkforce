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

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'default' | 'destructive';
  onConfirm: () => void;
  onCancel?: () => void;
  lang?: string;
  dir?: string;
}

function ConfirmDialogImpl({
  open,
  onOpenChange,
  title,
  description,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'default',
  onConfirm,
  onCancel,
  lang,
  dir,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent lang={lang} dir={dir}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            onClick={() => {
              onCancel?.();
              onOpenChange(false);
            }}
          >
            {cancelText}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
            className={
              variant === 'destructive'
                ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : ''
            }
          >
            {confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const ConfirmDialog = React.memo(ConfirmDialogImpl, (prev, next) => {
  if (!prev.open && !next.open) return true;
  return (
    prev.open === next.open &&
    prev.onOpenChange === next.onOpenChange &&
    prev.title === next.title &&
    prev.description === next.description &&
    prev.confirmText === next.confirmText &&
    prev.cancelText === next.cancelText &&
    prev.variant === next.variant &&
    prev.onConfirm === next.onConfirm &&
    prev.onCancel === next.onCancel &&
    prev.lang === next.lang &&
    prev.dir === next.dir
  );
});

export function useConfirm() {
  const [state, setState] = React.useState<{
    open: boolean;
    title: string;
    description: string;
    confirmText: string;
    cancelText: string;
    variant: 'default' | 'destructive';
  }>({
    open: false,
    title: '',
    description: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    variant: 'default',
  });
  const resolverRef = React.useRef<((value: boolean) => void) | null>(null);
  const resolvingRef = React.useRef(false);

  const confirm = React.useCallback(
    (options: {
      title: string;
      description: string;
      confirmText?: string;
      cancelText?: string;
      variant?: 'default' | 'destructive';
    }) => {
      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
        setState({
          open: true,
          title: options.title,
          description: options.description,
          confirmText: options.confirmText ?? 'Confirm',
          cancelText: options.cancelText ?? 'Cancel',
          variant: options.variant ?? 'default',
        });
      });
    },
    [],
  );

  const finalize = React.useCallback((result: boolean) => {
    resolvingRef.current = true;
    resolverRef.current?.(result);
    resolverRef.current = null;
    setState((prev) => ({ ...prev, open: false }));
  }, []);

  const handleConfirm = React.useCallback(() => {
    finalize(true);
  }, [finalize]);

  const handleCancel = React.useCallback(() => {
    finalize(false);
  }, [finalize]);

  const handleOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) {
        if (resolvingRef.current) {
          resolvingRef.current = false;
          return;
        }
        handleCancel();
      }
    },
    [handleCancel],
  );

  const dialog = (
    <ConfirmDialog
      open={state.open}
      onOpenChange={handleOpenChange}
      title={state.title}
      description={state.description}
      confirmText={state.confirmText}
      cancelText={state.cancelText}
      variant={state.variant}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
    />
  );

  return { confirm, dialog };
}

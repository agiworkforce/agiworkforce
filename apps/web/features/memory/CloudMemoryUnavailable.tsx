'use client';

import { cn } from '@agiworkforce/ui';
import { useAccountWorkspaces } from '@/features/workspaces/hooks/use-workspaces';

const NOT_READY = 'Cloud memory is unavailable until your account and workspace are ready.';
const OUT_OF_DATE = 'Cloud memory is unavailable. Reload this page to confirm your workspace.';

export function CloudMemoryUnavailable({
  className,
  onTryAgain,
}: {
  className?: string;
  onTryAgain?: () => void;
}) {
  const workspace = useAccountWorkspaces();
  return (
    <div
      className={cn('flex flex-wrap items-center justify-between gap-3 text-sm', className)}
      role="status"
    >
      <span>{workspace.requiresReload ? OUT_OF_DATE : NOT_READY}</span>
      {workspace.readFailed ? (
        <button
          type="button"
          onClick={onTryAgain ?? (() => void workspace.refetch())}
          className="shrink-0 underline underline-offset-4"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}

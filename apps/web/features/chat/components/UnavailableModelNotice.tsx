'use client';

import { AlertTriangle, X } from 'lucide-react';
import type { ModelSubstitution } from '@shared/stores/model-store';

interface UnavailableModelNoticeProps {
  substitution: ModelSubstitution | null;
  onUseSuccessor: (modelId: string) => void;
  onDismiss: () => void;
}

export function UnavailableModelNotice({
  substitution,
  onUseSuccessor,
  onDismiss,
}: UnavailableModelNoticeProps) {
  if (!substitution) return null;
  const { successorId, successorName } = substitution;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="unavailable-model-notice"
      data-requested-model={substitution.requestedId}
      data-resolved-model={substitution.resolvedId}
      className="mb-2 flex items-center gap-3 rounded-xl border border-warning-fill/30 bg-warning-fill/10 px-4 py-2.5 text-sm"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning-text" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-warning-text">{substitution.text}</p>
      {successorId && successorName ? (
        <button
          type="button"
          onClick={() => onUseSuccessor(successorId)}
          className="shrink-0 rounded-md px-2 py-1 font-medium text-warning-text transition-colors hover:bg-warning-fill/10"
        >
          Use {successorName}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss retired model notice"
        className="rounded-md p-1 text-warning-text transition-colors hover:bg-warning-fill/10 dark:hover:text-white"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

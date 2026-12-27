'use client';

import { CircleAlert } from '@agiworkforce/icons';
import { NoticeCard } from '@agiworkforce/ui';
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
    <NoticeCard
      role="status"
      data-testid="unavailable-model-notice"
      data-requested-model={substitution.requestedId}
      data-resolved-model={substitution.resolvedId}
      icon={CircleAlert}
      title={substitution.text}
      actions={
        successorId && successorName
          ? [{ label: `Use ${successorName}`, onChoose: () => onUseSuccessor(successorId) }]
          : []
      }
      onDismiss={onDismiss}
      dismissLabel="Dismiss model notice"
      className="mb-2"
    />
  );
}

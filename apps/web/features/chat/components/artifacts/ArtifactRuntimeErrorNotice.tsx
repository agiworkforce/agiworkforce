'use client';

import { AlertTriangle, Wrench } from 'lucide-react';

import { Button } from '@agiworkforce/ui';
import { artifactRuntimeErrorStatus, type ArtifactRuntimeError } from '@agiworkforce/types';

export interface ArtifactRuntimeErrorNoticeProps {
  error: ArtifactRuntimeError;
  /** Absent when this view cannot send a turn, such as an older version. */
  onFix?: () => void;
}

/**
 * The page is still shown, since part of it may work: this says it hit an
 * error, names the error, and offers to have it fixed in the conversation.
 */
export function ArtifactRuntimeErrorNotice({ error, onFix }: ArtifactRuntimeErrorNoticeProps) {
  const status = artifactRuntimeErrorStatus(error);
  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-2 border-b px-4 py-2"
      style={{
        borderColor: 'var(--chat-warning-border)',
        background: 'var(--chat-warning-bg)',
        color: 'var(--chat-warning-fg)',
      }}
      data-testid="artifact-runtime-error"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-xs" title={status}>
        {status}
      </span>
      {onFix ? (
        <Button variant="outline" size="sm" onClick={onFix}>
          <Wrench className="me-1 h-3.5 w-3.5" aria-hidden="true" />
          Fix
        </Button>
      ) : null}
    </div>
  );
}

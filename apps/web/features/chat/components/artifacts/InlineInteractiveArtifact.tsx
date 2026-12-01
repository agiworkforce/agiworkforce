'use client';

import { useCallback, useMemo, useState } from 'react';
import { PanelRightOpen } from 'lucide-react';
import { Spinner } from '@agiworkforce/ui';
import type { ArtifactRuntimeError } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { useMounted } from '@shared/hooks/useMounted';
import { SandboxedIframe } from '../SandboxedIframe';
import type { ArtifactData } from './ArtifactPreview';
import { ARTIFACT_ICON_BUTTON_CLASS } from './ArtifactCard';
import { ArtifactRuntimeErrorNotice } from './ArtifactRuntimeErrorNotice';
import { artifactTitle } from './ArtifactLabels';
import { buildArtifactPreviewDocument, buildArtifactRenderPayload } from './artifact-render';

export const OPEN_IN_PANEL_LABEL = 'Open in panel';

export function InlineInteractiveArtifact({
  artifact,
  onOpen,
  className,
}: {
  artifact: ArtifactData;
  onOpen: (opener: HTMLElement) => void;
  className?: string;
}) {
  const mounted = useMounted();
  const title = artifactTitle(artifact);
  const payload = useMemo(
    () => (mounted ? buildArtifactRenderPayload(artifact.type, artifact.content) : null),
    [mounted, artifact.type, artifact.content],
  );
  const fallbackSrcDoc = useMemo(
    () => (mounted ? buildArtifactPreviewDocument(artifact.type, artifact.content) : ''),
    [mounted, artifact.type, artifact.content],
  );

  const [runtimeErrorReport, setRuntimeErrorReport] = useState<{
    payload: unknown;
    error: ArtifactRuntimeError;
  } | null>(null);
  const reportRuntimeError = useCallback(
    (error: ArtifactRuntimeError) => setRuntimeErrorReport({ payload, error }),
    [payload],
  );
  const runtimeError = runtimeErrorReport?.payload === payload ? runtimeErrorReport.error : null;

  return (
    <figure
      data-testid="inline-interactive-artifact"
      className={cn(
        'm-0 w-full max-w-full overflow-hidden rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)] sm:max-w-xl',
        className,
      )}
    >
      <figcaption className="flex min-h-11 items-center justify-between gap-2 border-b border-[var(--chat-border)] ps-3 pe-1">
        <span className="min-w-0 truncate text-sm text-foreground">{title}</span>
        <button
          type="button"
          onClick={(event) => onOpen(event.currentTarget)}
          className={ARTIFACT_ICON_BUTTON_CLASS}
          aria-label={`${OPEN_IN_PANEL_LABEL}: ${title}`}
          title={OPEN_IN_PANEL_LABEL}
        >
          <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
        </button>
      </figcaption>
      {runtimeError ? <ArtifactRuntimeErrorNotice error={runtimeError} /> : null}
      <div className="h-[min(28rem,70vh)] w-full bg-[var(--plate-fill)]">
        {payload ? (
          <SandboxedIframe
            payload={payload}
            fallbackSrcDoc={fallbackSrcDoc}
            title={title}
            className="h-full w-full border-0"
            onRuntimeError={reportRuntimeError}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Spinner size="sm" aria-hidden="true" />
          </div>
        )}
      </div>
    </figure>
  );
}

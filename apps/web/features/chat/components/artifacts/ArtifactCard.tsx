'use client';

import { useCallback, useId } from 'react';
import { Download, Globe2 } from 'lucide-react';
import { toast } from 'sonner';
import { artifactKindLabel } from '@agiworkforce/artifacts';
import { summarizeGeneratedFileBundle } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import { toUserMessage } from '@/lib/user-error-message';
import { SITE_VISIBILITY_LABELS } from '@features/sites/lib/site-format';
import { usePublishedSite } from '@features/sites/stores/published-sites-store';
import { downloadArtifactFile } from '../../utils/downloadArtifacts';
import { ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE } from '../messages/messageActionRow';
import type { ArtifactData } from './ArtifactPreview';
import { canRenderLivePreview } from './artifact-render';
import {
  ARTIFACT_KIND_LABEL,
  TypeIcon,
  artifactExtensionLabel,
  artifactTitle,
} from './ArtifactLabels';

export const OPEN_ARTIFACT_LABEL = 'Open artifact';
export const ARTIFACT_DOWNLOAD_ACTION = 'Download';
export const PUBLISHED_LABEL = 'Published';
const OPEN_SITE_LABEL = 'Open the published site for';
const DETAIL_SEPARATOR = ', ';
const CLOUD_PRIVACY_MODE = 'managed';

export const ARTIFACT_ICON_BUTTON_CLASS = cn(
  ACTION_BUTTON_SIZE,
  ACTION_BUTTON_TONE,
  'inline-flex shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-[var(--chat-surface-hover)]',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
);

export function useArtifactDownload(artifact: ArtifactData): () => Promise<void> {
  return useCallback(async () => {
    try {
      await downloadArtifactFile({
        title: artifactTitle(artifact),
        content: artifact.content,
        language: artifact.language ?? null,
        type: artifact.type,
        generatedFile: artifact.generatedFile
          ? {
              uri: artifact.generatedFile.uri,
              fileName: artifact.generatedFile.fileName,
              mimeType: artifact.generatedFile.mimeType ?? null,
            }
          : null,
      });
    } catch (error) {
      toast.error(toUserMessage(error, 'Could not download this artifact'));
    }
  }, [artifact]);
}

function typeLine(artifact: ArtifactData): string {
  const runsAsArtifact =
    !artifact.generatedFile && (canRenderLivePreview(artifact.type) || artifact.type === 'mermaid');
  if (runsAsArtifact) return ARTIFACT_KIND_LABEL;
  const summary =
    artifact.computeSession || artifact.generatedFile || artifact.artifactManifest
      ? summarizeGeneratedFileBundle({
          computeSession: artifact.computeSession,
          generatedFile: artifact.generatedFile,
          artifactManifest: artifact.artifactManifest,
          fallbackFileName: artifact.title,
          fallbackKind: artifact.generatedFile?.kind ?? artifact.language ?? artifact.type,
          fallbackMimeType: artifact.generatedFile?.mimeType,
          fallbackUri: artifact.generatedFile?.uri,
          fallbackStatus: artifact.computeSession?.status,
        })
      : null;
  const outsideCloud = summary?.privacyMode && summary.privacyMode !== CLOUD_PRIVACY_MODE;
  return [
    `${artifactKindLabel(artifact.type)}${DETAIL_SEPARATOR}${artifactExtensionLabel(artifact)}`,
    outsideCloud ? summary?.privacyShortLabel : null,
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);
}

const REVEALED_ACTION_CLASS =
  'relative z-[var(--z-content-raised)] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none';

/**
 * The leaders' file row: icon, name and one short type line. The whole row opens
 * the file in the panel, which has its own close; download shows on hover and
 * focus, and always on touch.
 */
export function ArtifactCard({
  artifact,
  shownInPanel,
  onOpen,
  grouped = false,
}: {
  artifact: ArtifactData;
  shownInPanel: boolean;
  onOpen: (opener: HTMLElement) => void;
  grouped?: boolean;
}) {
  const title = artifactTitle(artifact);
  const subtitleId = useId();
  const download = useArtifactDownload(artifact);
  const published = usePublishedSite(artifact.id);
  const subtitle = [
    typeLine(artifact),
    published
      ? `${PUBLISHED_LABEL}${DETAIL_SEPARATOR}${SITE_VISIBILITY_LABELS[published.visibility]}`
      : null,
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);

  return (
    <div
      className={cn(
        'group relative flex w-full min-w-0 items-center gap-3 py-2.5 pe-2 ps-3 transition-colors hover:bg-[var(--chat-surface-hover)] motion-reduce:transition-none',
        grouped
          ? 'rounded-none'
          : 'rounded-lg border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] sm:max-w-md',
      )}
      data-testid="artifact-card"
      data-in-panel={shownInPanel ? 'true' : undefined}
    >
      <button
        type="button"
        onClick={(event) => onOpen(event.currentTarget)}
        className={cn(
          'absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          grouped ? 'rounded-none' : 'rounded-lg',
        )}
        aria-label={`${OPEN_ARTIFACT_LABEL}: ${title}`}
        aria-describedby={subtitleId}
        aria-current={shownInPanel ? 'true' : undefined}
      />
      <TypeIcon
        type={artifact.type}
        language={artifact.language}
        className="pointer-events-none h-5 w-5 shrink-0 text-muted-foreground"
      />
      <span className="pointer-events-none flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium leading-5 text-foreground">{title}</span>
        <span id={subtitleId} className="truncate text-xs leading-4 text-muted-foreground">
          {subtitle}
        </span>
      </span>
      {published && (
        <a
          href={published.sitePath}
          className={cn(ARTIFACT_ICON_BUTTON_CLASS, REVEALED_ACTION_CLASS)}
          aria-label={`${OPEN_SITE_LABEL} ${title}`}
          title={`${PUBLISHED_LABEL}${DETAIL_SEPARATOR}${SITE_VISIBILITY_LABELS[published.visibility]}`}
        >
          <Globe2 className="h-4 w-4" aria-hidden="true" />
        </a>
      )}
      <button
        type="button"
        onClick={() => void download()}
        className={cn(ARTIFACT_ICON_BUTTON_CLASS, REVEALED_ACTION_CLASS)}
        aria-label={`${ARTIFACT_DOWNLOAD_ACTION} ${title}`}
        title={ARTIFACT_DOWNLOAD_ACTION}
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

'use client';

import { useCallback, useMemo } from 'react';
import { Download } from '@agiworkforce/icons';
import { useUiTranslation } from '@agiworkforce/ui';
import { toast } from 'sonner';
import {
  formatDeliverableCategoryLabel,
  formatGeneratedFileByteCount,
  resolveGeneratedFileKind,
} from '@agiworkforce/types';
import type { Message } from '@shared/stores/web-chat-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useProjectStore } from '@features/projects';
import { toUserMessage } from '@/lib/user-error-message';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { downloadArtifactFile, downloadGeneratedFile } from '../../utils/downloadArtifacts';
import { TypeIcon, artifactTypeDisplayLabel } from '../artifacts/ArtifactLabels';
import type { ArtifactData } from '../artifacts/ArtifactPreview';
import { safeOpenTarget } from '@shared/lib/safe-open-target';
import { cn } from '@shared/lib/utils';
import { PANEL_ROW_CLASS } from '../side-panel/PanelRow';
import { buildTaskDockSummary, type TaskDockOutput, type TaskDockSummary } from './taskDockSummary';

export function useTaskDockSummary(messages: Message[]): TaskDockSummary {
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const artifacts = useArtifactsStore((state) =>
    activeConversationId
      ? state
          .getConversationArtifacts(activeConversationId)
          .filter((artifact) => !artifact.onlyOpened)
      : [],
  );
  const projectId = useChatStore(
    (state) =>
      state.conversations.find((conversation) => conversation.id === state.activeConversationId)
        ?.projectId ?? null,
  );
  const projectName = useProjectStore(
    (state) => state.projects.find((project) => project.id === projectId)?.name ?? null,
  );
  return useMemo(
    () => buildTaskDockSummary({ messages, artifacts, projectName }),
    [artifacts, messages, projectName],
  );
}

function fileKind(output: TaskDockOutput): string {
  return output.kind && output.kind !== 'other'
    ? output.kind
    : resolveGeneratedFileKind(output.name, output.mimeType ?? '');
}

function kindLabel(output: TaskDockOutput): string {
  if (output.mimeType || output.kind) return formatDeliverableCategoryLabel(fileKind(output));
  return artifactTypeDisplayLabel({
    type: (output.artifactType as ArtifactData['type'] | undefined) ?? 'document',
    ...(output.artifactLanguage ? { language: output.artifactLanguage } : {}),
  });
}

function useOutputActions(onOpened?: () => void) {
  const knownArtifacts = useArtifactsStore((state) => state.artifacts);
  const selectArtifact = useArtifactsStore((state) => state.selectArtifact);
  const setArtifactPanelOpen = useArtifactsStore((state) => state.setPanelOpen);

  const openOutput = useCallback(
    (output: TaskDockOutput) => {
      const artifactAvailable =
        output.artifactId && knownArtifacts.some((artifact) => artifact.id === output.artifactId);
      if (output.artifactId && artifactAvailable) {
        selectArtifact(output.artifactId);
        setArtifactPanelOpen(true);
        onOpened?.();
        return;
      }
      const target = output.uri ? safeOpenTarget(output.uri) : null;
      if (target) {
        window.open(target, '_blank', 'noopener,noreferrer');
        onOpened?.();
      }
    },
    [knownArtifacts, onOpened, selectArtifact, setArtifactPanelOpen],
  );

  const downloadOutput = useCallback(async (output: TaskDockOutput) => {
    try {
      if (output.uri) {
        await downloadGeneratedFile(output.uri, output.name, output.mimeType);
        return;
      }
      if (output.artifactContent !== undefined) {
        await downloadArtifactFile({
          title: output.name,
          content: output.artifactContent,
          language: output.artifactLanguage,
          type: output.artifactType,
        });
      }
    } catch (error) {
      toast.error(toUserMessage(error, 'Could not download this output'));
    }
  }, []);

  return { openOutput, downloadOutput };
}

/** The files this chat made, one line each: a press opens the file as a tab. */
export function OutputsList({
  outputs,
  onOpened,
}: {
  outputs: readonly TaskDockOutput[];
  onOpened?: () => void;
}) {
  const { t } = useUiTranslation('chat');
  const { openOutput, downloadOutput } = useOutputActions(onOpened);
  return (
    <ul>
      {outputs.map((output) => {
        const canOpen = Boolean(output.artifactId || (output.uri && safeOpenTarget(output.uri)));
        const canDownload = Boolean(output.uri || output.artifactContent !== undefined);
        const size = formatGeneratedFileByteCount(output.byteCount);
        const title = size ? `${output.name}, ${size}` : output.name;
        const row = (
          <>
            <TypeIcon
              type={(output.artifactType ?? fileKind(output)) as ArtifactData['type']}
              className="h-4 w-4 text-[var(--chat-text-muted)]"
            />
            <span dir="auto" className="fade-end min-w-0 flex-1">
              {output.name}
            </span>
            <span
              className={cn(
                'shrink-0 text-[13px] text-[var(--chat-text-muted)]',
                canDownload &&
                  'group-focus-within/file:invisible group-hover/file:invisible pointer-coarse:me-9',
              )}
            >
              {kindLabel(output)}
            </span>
          </>
        );
        return (
          <li key={output.id} className="group/file relative">
            {canOpen ? (
              <button
                type="button"
                onClick={() => openOutput(output)}
                className={PANEL_ROW_CLASS}
                title={title}
                aria-label={t('overview.openFile', 'Open {{name}}', { name: output.name })}
              >
                {row}
              </button>
            ) : (
              <div className={cn(PANEL_ROW_CLASS, 'hover:bg-transparent')} title={title}>
                {row}
              </div>
            )}
            {canDownload ? (
              <button
                type="button"
                onClick={() => void downloadOutput(output)}
                className="absolute end-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--chat-text-muted)] opacity-0 hover:bg-[var(--chat-surface-selected)] hover:text-[var(--chat-text-primary)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] group-focus-within/file:opacity-100 group-hover/file:opacity-100 pointer-coarse:h-9 pointer-coarse:w-9 pointer-coarse:opacity-100"
                aria-label={t('overview.downloadFile', 'Download {{name}}', { name: output.name })}
                title={t('overview.download', 'Download')}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

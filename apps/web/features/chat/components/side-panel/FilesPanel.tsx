'use client';

import { useState } from 'react';
import { Download } from '@agiworkforce/icons';
import { useUiTranslation } from '@agiworkforce/ui';
import { toast } from 'sonner';
import { ArtifactPrivacyNotice } from '@/features/onboarding/components/ArtifactPrivacyNotice';
import { SourcesPanel } from '@/features/projects/components/SourcesPanel';
import type { ProjectSourceAccess } from '@/features/projects/lib/project-source-access';
import { toUserMessage } from '@/lib/user-error-message';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { conversationHoldsLocalTurns } from '../../lib/local-origin';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { downloadAllArtifacts } from '../../utils/downloadArtifacts';
import { NewArtifactMenu } from '../artifacts/templates/NewArtifactMenu';
import { OutputsList, useTaskDockSummary } from '../work-session/OutputsList';
import { HeaderIconButton } from './HeaderIconButton';
import { PanelHeading } from './PanelRow';
import { PanelSearch } from './PanelSearch';

export interface PanelProject {
  id: string;
  name: string;
  access: ProjectSourceAccess;
}

/** Everything this chat made, and the files its project lends it. */
export function FilesPanel({
  messages,
  project,
  onRequestEdits,
}: {
  messages: Message[];
  project: PanelProject | null;
  onRequestEdits?: (prompt: string) => boolean;
}) {
  const { t } = useUiTranslation('chat');
  const conversationId = useChatStore((state) => state.activeConversationId);
  const temporary = useChatStore((state) =>
    state.conversations.some((entry) => entry.id === conversationId && entry.isTemporary === true),
  );
  const { cloudSyncError, cloudSyncStatus, getConversationArtifacts, persistenceDegraded } =
    useArtifactsStore();
  const { outputs } = useTaskDockSummary(messages);
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const shown = words
    ? outputs.filter((output) => output.name.toLowerCase().includes(words))
    : outputs;
  const downloadable = conversationId
    ? getConversationArtifacts(conversationId).filter((artifact) => !artifact.onlyOpened)
    : [];
  const empty = outputs.length === 0;
  const newFile = { conversationId, ...(onRequestEdits ? { onRequestEdits } : {}) };
  const problem = persistenceDegraded
    ? t(
        'files.notSaved',
        'Files are not being saved, because this browser has no room left. They go away when you close this tab.',
      )
    : cloudSyncStatus === 'error'
      ? (cloudSyncError ?? t('files.savingFailed', 'Saving failed. AGI tries again.'))
      : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="files-panel">
      {problem ? (
        <p role="status" className="shrink-0 px-4 pt-3 text-[13px] text-danger-text">
          {problem}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 [scrollbar-width:thin] [&>*]:mx-auto [&>*]:max-w-[46rem]">
        {empty ? null : (
          <div className="flex items-center gap-1 pt-3">
            <div className="min-w-0 flex-1">
              <PanelSearch
                label={t('sidePanel.searchFiles', 'Search files')}
                value={query}
                onChange={setQuery}
              />
            </div>
            {downloadable.length > 1 ? (
              <HeaderIconButton
                icon={Download}
                label={t('files.downloadAll', 'Download all')}
                onClick={() =>
                  toast.promise(downloadAllArtifacts(downloadable), {
                    loading: t('files.preparing', 'Preparing the download'),
                    success: t('files.ready', 'Download ready'),
                    error: (error) =>
                      toUserMessage(error, t('files.failed', 'The files could not be downloaded.')),
                  })
                }
              />
            ) : null}
            <NewArtifactMenu {...newFile} />
          </div>
        )}
        <PanelHeading>{t('overview.files', 'Files made')}</PanelHeading>
        {shown.length > 0 ? (
          <OutputsList outputs={shown} />
        ) : (
          <p className="px-2 text-[13px] text-[var(--chat-text-muted)]">
            {words
              ? t('sidePanel.noFileFound', 'No file of this chat has that name.')
              : t('files.none', 'Files that AGI makes in this chat show up here.')}
          </p>
        )}
        {empty && conversationId ? (
          <div className="px-2 pt-3">
            <NewArtifactMenu {...newFile} buttonLabel={t('files.newDocument', 'New document')} />
          </div>
        ) : null}
        {project ? (
          <>
            <PanelHeading>
              {t('files.project', 'Files of {{name}}', { name: project.name })}
            </PanelHeading>
            <div className="px-2">
              <SourcesPanel projectId={project.id} access={project.access} />
            </div>
          </>
        ) : null}
      </div>
      {!empty && !temporary && !conversationHoldsLocalTurns(messages) ? (
        <ArtifactPrivacyNotice className="m-3 shrink-0" />
      ) : null}
    </div>
  );
}

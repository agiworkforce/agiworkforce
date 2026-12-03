'use client';

import { useCallback } from 'react';
import { FolderDown } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@shared/lib/utils';
import { toUserMessage } from '@/lib/user-error-message';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { downloadAllArtifacts } from '../../utils/downloadArtifacts';
import type { ArtifactData } from './ArtifactPreview';
import { ArtifactCard } from './ArtifactCard';
import { rememberArtifactOpener } from './artifact-panel-focus';
import { InlineInteractiveArtifact } from './InlineInteractiveArtifact';
import { rendersInline } from './artifact-inline';

const DOWNLOAD_ALL_ACTION = 'Download all';
const MAX_VISIBLE = 3;

interface InlineArtifactCardsProps {
  artifacts: ArtifactData[];
  onOpen?: (artifactId: string) => void;
  className?: string;
}

function useOpenArtifact(onOpen?: (artifactId: string) => void) {
  const selectArtifact = useArtifactsStore((state) => state.selectArtifact);
  const setPanelOpen = useArtifactsStore((state) => state.setPanelOpen);
  return useCallback(
    (id: string, opener?: HTMLElement) => {
      if (opener) rememberArtifactOpener(opener);
      selectArtifact(id);
      setPanelOpen(true);
      onOpen?.(id);
    },
    [selectArtifact, setPanelOpen, onOpen],
  );
}

export function InlineArtifactCards({ artifacts, onOpen, className }: InlineArtifactCardsProps) {
  const framed = artifacts.filter(rendersInline);
  const cards = artifacts.filter((artifact) => !rendersInline(artifact));
  const openArtifact = useOpenArtifact(onOpen);

  return (
    <>
      {framed.map((artifact) => (
        <InlineInteractiveArtifact
          key={artifact.id}
          artifact={artifact}
          onOpen={(opener) => openArtifact(artifact.id, opener)}
          className={cn('mt-3', className)}
        />
      ))}
      <ArtifactCardList artifacts={cards} onOpen={onOpen} className={className} />
    </>
  );
}

function ArtifactCardList({ artifacts, onOpen, className }: InlineArtifactCardsProps) {
  const panelOpen = useArtifactsStore((state) => state.panelOpen);
  const selectedArtifactId = useArtifactsStore((state) => state.selectedArtifactId);
  const openArtifact = useOpenArtifact(onOpen);

  if (artifacts.length === 0) return null;

  const visible = artifacts.slice(0, MAX_VISIBLE);
  const overflow = artifacts.length - visible.length;
  const firstHidden = artifacts[MAX_VISIBLE];
  const grouped = artifacts.length > 1;

  return (
    <div className={cn('mt-3 flex flex-col gap-2', className)}>
      {/* Download all sits after the list: a list may hold only list items. */}
      <div
        className={cn(
          'flex flex-col',
          grouped
            ? 'w-full divide-y divide-[var(--chat-border)] overflow-hidden rounded-2xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-elevated)] sm:max-w-md'
            : 'gap-2',
        )}
        role="list"
        aria-label="Artifacts"
      >
        {visible.map((artifact) => (
          <div key={artifact.id} role="listitem">
            <ArtifactCard
              artifact={artifact}
              grouped={grouped}
              shownInPanel={panelOpen && selectedArtifactId === artifact.id}
              onOpen={(opener) => openArtifact(artifact.id, opener)}
            />
          </div>
        ))}
        {overflow > 0 && firstHidden && (
          <div role="listitem">
            <button
              type="button"
              onClick={(event) => openArtifact(firstHidden.id, event.currentTarget)}
              className="flex min-h-9 w-full items-center justify-center py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:min-h-11"
              aria-label={`View ${overflow} more artifacts`}
            >
              +{overflow} more
            </button>
          </div>
        )}
      </div>
      {artifacts.length > 1 && (
        <button
          type="button"
          onClick={() => {
            toast.promise(downloadAllArtifacts(artifacts), {
              loading: 'Preparing artifact download…',
              success: 'Artifact download ready',
              error: (error) => toUserMessage(error, 'Could not download artifacts'),
            });
          }}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[var(--chat-border-strong)] px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <FolderDown className="h-3.5 w-3.5" aria-hidden="true" />
          {DOWNLOAD_ALL_ACTION}
        </button>
      )}
    </div>
  );
}

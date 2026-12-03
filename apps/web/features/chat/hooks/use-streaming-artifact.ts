'use client';

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import {
  computeDerivedArtifactId,
  detectArtifactType,
  extractArtifactTitle,
  type TrailingUnclosedBlock,
} from '@agiworkforce/artifacts';
import { useStreamingArtifactStore } from '../stores/streaming-artifact-store';
import { useArtifactsStore } from '../stores/artifacts-store';
import type { ArtifactData } from '../components/artifacts/ArtifactPreview';
import { fitsInline } from '../components/artifacts/artifact-inline';

const GENERATING_ARTIFACT_TITLE = 'Generating artifact';
export const INTERRUPTED_ARTIFACT_TITLE = 'Stopped artifact';

interface UseStreamingArtifactSyncParams {
  messageId: string;
  conversationId?: string;
  isStreaming: boolean;
  /**
   * The message's trailing UNCLOSED fence, derived whether or not the turn is
   * still running. Its presence after streaming ends is what says the artifact
   * never finished; a turn that closed its fence has none.
   */
  block: TrailingUnclosedBlock | null;
  /**
   * The turn ended without finishing and this hook never watched it: a message
   * saved as stopped or truncated and opened cold. Its open fence is then all
   * that is left of the artifact, so the partial card is rebuilt from it.
   */
  settledPartial?: boolean;
}

interface StreamedArtifactSnapshot {
  ordinal: number;
  type: ArtifactData['type'];
  language: string;
  title: string | null;
  content: string;
}

export function useStreamingArtifactSync({
  messageId,
  conversationId,
  isStreaming,
  block,
  settledPartial = false,
}: UseStreamingArtifactSyncParams): void {
  const openedForRef = useRef<string | null>(null);
  const panelOpenedForRef = useRef<string | null>(null);
  const autoOpenDismissedRef = useRef(false);
  const streamedRef = useRef<StreamedArtifactSnapshot | null>(null);

  useEffect(() => {
    autoOpenDismissedRef.current = false;
    openedForRef.current = null;
    panelOpenedForRef.current = null;
    streamedRef.current = null;
  }, [messageId]);

  useEffect(() => {
    const store = useStreamingArtifactStore.getState();

    if (!isStreaming || !block) {
      const streamed = streamedRef.current;
      let notice: string | undefined;
      // Either the fence closed, whichever side of the turn ending that
      // happened on, or the turn ended with it open. Only the second is worth
      // keeping, and the snapshot is spent either way.
      streamedRef.current = null;
      // The turn ended with a fence this hook watched open and never saw close,
      // or a settled partial turn opened cold with its fence still open. The
      // settled id can already belong to saved work. Only retain a new
      // artifact; deriving the id here also handles a temporary conversation
      // that settled under its real id at the end of the turn.
      const coldPartial = Boolean(block) && !streamed && settledPartial;
      if (block && (streamed || coldPartial)) {
        const source = streamed ?? coldSnapshot(block);
        const artifacts = useArtifactsStore.getState();
        const id = computeDerivedArtifactId(conversationId, messageId, source.ordinal);
        const retained = artifacts.retainPartialArtifact({
          id,
          type: source.type,
          title: source.title ?? INTERRUPTED_ARTIFACT_TITLE,
          language: source.language,
          content: source.content,
          messageId,
          conversationId,
          interrupted: true,
        });
        if (retained === 'unchanged') {
          artifacts.markArtifactInterrupted(id);
        } else if (coldPartial && retained === 'preserved') {
          const stored = artifacts.getMessageArtifacts(messageId).find((item) => item.id === id);
          if (stored && isUneditedPartial(stored.content, versionCount(id), source.content)) {
            artifacts.markArtifactInterrupted(id);
          }
        }
        if (streamed && retained === 'preserved') {
          notice = 'New partial output was not saved over the existing artifact.';
        } else if (streamed && retained === 'blocked') {
          notice = 'New partial output was not saved.';
        }
      }
      store.clearStreamingArtifact(messageId);
      if (notice) toast.message(notice);
      return;
    }

    const artifactId = computeDerivedArtifactId(conversationId, messageId, block.ordinal);
    const type = detectArtifactType(block.language, block.content) as ArtifactData['type'];
    const title = extractArtifactTitle(block.content, block.language) ?? null;

    streamedRef.current = {
      ordinal: block.ordinal,
      type,
      language: block.language,
      title,
      content: block.content,
    };

    store.setStreamingArtifact({
      artifactId,
      messageId,
      conversationId,
      type,
      language: block.language,
      title: title ?? GENERATING_ARTIFACT_TITLE,
      content: block.content,
    });

    const artifacts = useArtifactsStore.getState();
    if (openedForRef.current !== artifactId) {
      if (
        openedForRef.current !== null &&
        panelOpenedForRef.current === openedForRef.current &&
        !artifacts.panelOpen
      ) {
        autoOpenDismissedRef.current = true;
      }
      openedForRef.current = artifactId;
      panelOpenedForRef.current = null;
      artifacts.selectArtifact(artifactId);
    }
    if (
      panelOpenedForRef.current !== artifactId &&
      !autoOpenDismissedRef.current &&
      !fitsInline(type, block.content)
    ) {
      panelOpenedForRef.current = artifactId;
      artifacts.autoOpenPanel();
    }
  }, [messageId, conversationId, isStreaming, block, settledPartial]);

  useEffect(() => {
    return () => {
      useStreamingArtifactStore.getState().clearStreamingArtifact(messageId);
    };
  }, [messageId]);
}

function versionCount(id: string): number {
  return useArtifactsStore.getState().getArtifactVersions(id).length;
}

export function isUneditedPartial(
  storedContent: string,
  storedVersionCount: number,
  blockContent: string,
): boolean {
  if (storedVersionCount > 1) return false;
  const stored = storedContent.trimEnd();
  const block = blockContent.trimEnd();
  return stored.startsWith(block) || block.startsWith(stored);
}

function coldSnapshot(block: TrailingUnclosedBlock): StreamedArtifactSnapshot {
  return {
    ordinal: block.ordinal,
    type: detectArtifactType(block.language, block.content) as ArtifactData['type'],
    language: block.language,
    title: extractArtifactTitle(block.content, block.language) ?? null,
    content: block.content,
  };
}

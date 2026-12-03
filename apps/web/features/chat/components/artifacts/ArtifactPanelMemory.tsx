'use client';

import { useCallback } from 'react';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useArtifactPanelMemory } from './useArtifactPanelMemory';

export function ArtifactPanelMemory(): null {
  const { getConversationArtifacts, panelOpen } = useArtifactsStore();
  const conversationId = useChatStore((s) => s.activeConversationId);
  const reopen = useCallback(() => useArtifactsStore.getState().autoOpenPanel(), []);
  useArtifactPanelMemory({
    conversationId,
    panelOpen,
    artifactCount: conversationId ? getConversationArtifacts(conversationId).length : 0,
    reopen,
  });
  return null;
}

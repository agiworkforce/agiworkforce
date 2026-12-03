import { useEffect, useRef } from 'react';
import { rememberArtifactPanel, wasArtifactPanelOpen } from '../../lib/artifact-panel-memory';

export function useArtifactPanelMemory(params: {
  conversationId: string | null;
  panelOpen: boolean;
  artifactCount: number;
  reopen: () => void;
}): void {
  const { conversationId, panelOpen, artifactCount, reopen } = params;
  const settledConversationRef = useRef<string | null>(null);
  const reopenedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!conversationId) {
      settledConversationRef.current = null;
      return;
    }
    if (settledConversationRef.current !== conversationId) {
      settledConversationRef.current = conversationId;
      if (panelOpen) rememberArtifactPanel(conversationId, true);
      return;
    }
    rememberArtifactPanel(conversationId, panelOpen);
  }, [conversationId, panelOpen]);

  useEffect(() => {
    if (!conversationId || artifactCount === 0 || panelOpen) return;
    if (reopenedRef.current === conversationId) return;
    reopenedRef.current = conversationId;
    if (wasArtifactPanelOpen(conversationId)) reopen();
  }, [conversationId, artifactCount, panelOpen, reopen]);
}

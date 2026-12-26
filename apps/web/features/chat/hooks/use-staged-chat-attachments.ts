'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { RequestAuthority } from '@/lib/identity/request-authority';
import {
  releaseStagedChatAttachment,
  retryStagedChatAttachment,
  stageChatAttachment,
  stagedChatAttachmentStatus,
  stagedChatAttachmentsRevision,
  subscribeStagedChatAttachments,
  type ChatAttachmentStageContext,
  type StagedChatAttachmentStatus,
} from '@features/chat/services/chat-attachment-upload';

export interface ChatAttachmentStageTarget {
  context: ChatAttachmentStageContext;
  authority: RequestAuthority;
}

/** Null while the draft's files must stay on this device (a local model or a local chat). */
export type ResolveChatAttachmentStaging = () => ChatAttachmentStageTarget | null;

export interface StagedChatAttachments {
  statuses: Array<StagedChatAttachmentStatus | undefined>;
  uploading: boolean;
  failed: boolean;
  retry: (index: number) => void;
  release: (file: File) => Promise<void>;
}

const IN_FLIGHT_PHASES = new Set<StagedChatAttachmentStatus['phase']>([
  'preparing',
  'uploading',
  'verifying',
]);

/**
 * Uploads each draft file as soon as it is attached, as ChatGPT and Claude do,
 * so a failure shows on its chip before Send. When the draft may no longer
 * leave the device, or the files stop being chat attachments, what was stored
 * for them is discarded.
 */
export function useStagedChatAttachments(
  files: readonly File[],
  resolveStaging: ResolveChatAttachmentStaging | undefined,
  enabled: boolean,
): StagedChatAttachments {
  useSyncExternalStore(
    subscribeStagedChatAttachments,
    stagedChatAttachmentsRevision,
    stagedChatAttachmentsRevision,
  );

  useEffect(() => {
    if (!resolveStaging) return;
    const target = enabled ? resolveStaging() : null;
    for (const file of files) {
      if (target) stageChatAttachment(file, target.context, target.authority);
      else if (stagedChatAttachmentStatus(file)) {
        void releaseStagedChatAttachment(file).catch(() => undefined);
      }
    }
  }, [enabled, files, resolveStaging]);

  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(
    () => () => {
      for (const file of filesRef.current) {
        void releaseStagedChatAttachment(file).catch(() => undefined);
      }
    },
    [],
  );

  const statuses = files.map((file) => stagedChatAttachmentStatus(file) ?? undefined);

  const retry = useCallback(
    (index: number) => {
      const file = files[index];
      const target = enabled ? resolveStaging?.() : null;
      if (!file || !target) return;
      retryStagedChatAttachment(file, target.context, target.authority);
    },
    [enabled, files, resolveStaging],
  );

  return {
    statuses,
    uploading: statuses.some(
      (status) => status !== undefined && IN_FLIGHT_PHASES.has(status.phase),
    ),
    failed: statuses.some((status) => status?.phase === 'failed'),
    retry,
    release: releaseStagedChatAttachment,
  };
}

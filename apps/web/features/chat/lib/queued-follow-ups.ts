import type { ComposerSendMeta } from '../components/Composer/ChatComposerNew';
import type { StoredQueuedMessage } from '../components/Composer/composer-draft-storage';

export type QueuedFollowUpArgs = [
  content: string,
  attachments: File[] | undefined,
  skillId: string | undefined,
  meta: ComposerSendMeta | undefined,
];

/** A message written while a reply runs, waiting for that reply to end. */
export interface QueuedFollowUp {
  id: string;
  args: QueuedFollowUpArgs;
  toolsLabel: string | null;
  steerId?: string;
  invertFollowUp: boolean;
  /** The message of the council it was written behind. It waits until that council has settled. */
  awaits?: string;
  /**
   * Only the person sends it: it is being edited, it lost its files to a
   * reload, or another tab may hold the same message.
   */
  held?: boolean;
  /** Names of files a reload dropped from it. */
  lostFiles?: string[];
  /** Read back after a reload, so the composer's controls no longer describe it. */
  restored?: boolean;
}

export function toStoredQueuedMessage(queued: QueuedFollowUp): StoredQueuedMessage {
  const [text, attachments, skillId, meta] = queued.args;
  const files = attachments?.map((file) => file.name) ?? queued.lostFiles ?? [];
  return {
    id: queued.id,
    text,
    ...(files.length > 0 ? { files } : {}),
    ...(skillId ? { skillId } : {}),
    ...(meta ? { meta } : {}),
    ...(queued.toolsLabel ? { toolsLabel: queued.toolsLabel } : {}),
    ...(queued.steerId ? { steerId: queued.steerId } : {}),
    ...(queued.invertFollowUp ? { invertFollowUp: true } : {}),
    ...(queued.awaits ? { awaits: queued.awaits } : {}),
    ...(queued.held ? { held: true } : {}),
  };
}

export function restoreQueuedFollowUp(stored: StoredQueuedMessage): QueuedFollowUp {
  const lostFiles = stored.files ?? [];
  return {
    id: stored.id,
    args: [stored.text, undefined, stored.skillId, stored.meta as ComposerSendMeta | undefined],
    toolsLabel: stored.toolsLabel ?? null,
    ...(stored.steerId ? { steerId: stored.steerId } : {}),
    invertFollowUp: stored.invertFollowUp ?? false,
    ...(stored.awaits ? { awaits: stored.awaits } : {}),
    ...(stored.held || lostFiles.length > 0 ? { held: true } : {}),
    ...(lostFiles.length > 0 ? { lostFiles } : {}),
    restored: true,
  };
}

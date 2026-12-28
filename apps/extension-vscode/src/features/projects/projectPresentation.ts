import {
  managedCloudProjectAccess,
  type ManagedCloudProject,
  type ManagedCloudProjectAccess,
  type ManagedCloudProjectKnowledgeFile,
} from '@agiworkforce/cloud-contracts';
import { currentLocale, t, tPlural } from '../../l10n';
import {
  accountRefusalMessage,
  connectionFailureMessage,
  UNEXPLAINED_REFUSAL_SENTENCE,
} from '../../utils/accountRefusal';
import { formatPast } from '../../utils/format';

const PROJECT_FAILURE_REASON_MAX_LENGTH = 240;

const SHARED_WITH_ME = {
  owner: null,
  editor: 'project.sharedCanEdit',
  viewer: 'project.sharedViewOnly',
} as const satisfies Record<ManagedCloudProjectAccess, string | null>;

export function projectTitle(project: ManagedCloudProject): string {
  return project.name.trim() || 'Untitled project';
}

export function projectIcon(project: ManagedCloudProject): string {
  return project.isArchived === true ? 'archive' : 'folder';
}

export function byteLabel(byteCount: number): string {
  if (byteCount < 1_024) return `${byteCount} B`;
  const kilobytes = byteCount / 1_024;
  if (kilobytes < 1_024) return `${Math.round(kilobytes)} KB`;
  return `${(kilobytes / 1_024).toFixed(1)} MB`;
}

export function projectDescription(project: ManagedCloudProject): string {
  const parts: string[] = [];
  const shared = SHARED_WITH_ME[managedCloudProjectAccess(project)];
  if (shared !== null) parts.push(t(shared));
  if (project.isArchived === true) parts.push(t('project.archived'));
  parts.push(tPlural('project.files', project.knowledgeFileCount ?? 0));
  parts.push(tPlural('project.chats', project.conversationCount ?? 0));
  if (project.lastUsedAt !== null && project.lastUsedAt !== undefined) {
    parts.push(
      t('project.lastUsed', { date: formatPast(project.lastUsedAt, Date.now(), currentLocale()) }),
    );
  }
  return parts.join(', ');
}

export function projectTooltipLines(project: ManagedCloudProject): string[] {
  const lines = [projectTitle(project), projectDescription(project)];
  const description = project.description?.trim();
  if (description !== undefined && description !== '') lines.push(description);
  const instructions = project.instructions?.trim();
  if (instructions !== undefined && instructions !== '') {
    lines.push(`Instructions: ${instructions}`);
  }
  if (project.defaultModelId !== null && project.defaultModelId !== undefined) {
    lines.push(`Default model: ${project.defaultModelId}`);
  }
  lines.push(`Created ${formatPast(project.createdAt)}`);
  return lines;
}

export function projectContextValue(project: ManagedCloudProject): string {
  const owned = managedCloudProjectAccess(project) === 'owner' ? 'project' : 'projectShared';
  return project.isArchived === true ? `${owned}Archived` : owned;
}

export function knowledgeFileLabel(file: ManagedCloudProjectKnowledgeFile): string {
  return file.fileName;
}

export function knowledgeFileDetail(file: ManagedCloudProjectKnowledgeFile): string {
  return [byteLabel(file.byteCount), file.mimeType, `added ${formatPast(file.addedAt)}`].join(', ');
}

export function projectDeleteConsequence(project: ManagedCloudProject): string {
  return [
    t('project.deleteEverywhere', { title: projectTitle(project) }),
    tPlural('project.deleteKnowledge', project.knowledgeFileCount ?? 0),
    tPlural('project.keepConversations', project.conversationCount ?? 0),
    t('project.pauseSchedules'),
  ].join('\n');
}

export function describeProjectFailure(error: unknown): string {
  const refusal = accountRefusalMessage(error);
  if (refusal) return refusal;
  const offline = connectionFailureMessage(error);
  if (offline) return offline;
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 401) return 'your AGI Cloud session expired, sign in again';
  if (status === 403) return UNEXPLAINED_REFUSAL_SENTENCE;
  if (status === 404) return 'this project no longer exists';
  if (status === 429) return 'AGI Cloud is rate limiting this account, try again shortly';
  const raw = error instanceof Error ? error.message.trim() : String(error).trim();
  if (raw === '') return 'AGI Cloud gave no reason';
  return raw.length <= PROJECT_FAILURE_REASON_MAX_LENGTH
    ? raw
    : `${raw.slice(0, PROJECT_FAILURE_REASON_MAX_LENGTH - 1)}…`;
}

export function isRecoverableProjectFailure(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return status !== 403 && status !== 404;
}

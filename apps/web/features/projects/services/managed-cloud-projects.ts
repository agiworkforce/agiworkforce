'use client';

import {
  createManagedCloudProjectsClient,
  type ManagedCloudProject,
  type ManagedCloudProjectCreateRequest,
  type ManagedCloudProjectListQuery,
  type ManagedCloudProjectUpdateRequest,
} from '@agiworkforce/cloud-contracts';
import type { Project } from '@agiworkforce/unified-chat';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { fetchRefreshingSession } from '@/lib/identity/session-fetch';
import { forgetComposerScope } from '@/features/chat/components/Composer/composer-scope-handover';
import { projectComposerScope } from '@/features/projects/lib/project-chat-defaults';

const client = createManagedCloudProjectsClient({
  fetchImpl: (input, init) => fetchRefreshingSession(input, init),
  credentials: 'same-origin',
  getHeaders: ({ mutation }) => (mutation ? addCsrfHeaders() : {}),
});

function toWebProject(project: ManagedCloudProject): Project {
  return {
    id: project.id,
    ownerUserId: project.ownerUserId,
    organizationId: project.organizationId,
    name: project.name,
    description: project.description ?? undefined,
    instructions: project.instructions ?? undefined,
    color: project.color ?? undefined,
    isArchived: project.isArchived,
    usesGlobalMemory: project.usesGlobalMemory,
    usesAccountInstructions: project.usesAccountInstructions,
    usesAccountStyle: project.usesAccountStyle,
    starred: Boolean((project.metadata as Record<string, unknown> | null)?.['starred']),
    iconEmoji: project.iconEmoji ?? undefined,
    accentColor: project.accentColor ?? undefined,
    defaultPrivacyMode: project.defaultPrivacyMode,
    defaultProviderMode: project.defaultProviderMode,
    allowedSurfaces: project.allowedSurfaces,
    defaultModelId: project.defaultModelId,
    chatDefaults: project.chatDefaults ?? {},
    knowledgeFileCount: project.knowledgeFileCount,
    conversationCount: project.conversationCount,
    memberCount: project.memberCount,
    lastUsedAt: project.lastUsedAt,
    importedFrom: project.importedFrom,
    metadata: project.metadata,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    isOrgShared: project.isOrgShared,
    sharedAccess: project.sharedAccess ?? null,
    space: project.space ?? null,
  };
}

export const webManagedCloudProjects = {
  async listProjects(query?: ManagedCloudProjectListQuery): Promise<Project[]> {
    return (await client.listProjects(query)).map(toWebProject);
  },
  async getProject(projectId: string): Promise<Project> {
    return toWebProject(await client.getProject(projectId));
  },
  async createProject(input: ManagedCloudProjectCreateRequest): Promise<Project> {
    return toWebProject(await client.createProject(input));
  },
  async updateProject(
    projectId: string,
    input: ManagedCloudProjectUpdateRequest,
  ): Promise<Project> {
    return toWebProject(await client.updateProject(projectId, input));
  },
  async duplicateProject(
    projectId: string,
  ): Promise<{ project: Project; copiedKnowledgeFiles: number }> {
    const copy = await client.duplicateProject(projectId);
    return { ...copy, project: toWebProject(copy.project) };
  },
  async deleteProject(projectId: string): Promise<void> {
    await client.deleteProject(projectId);
    forgetComposerScope(projectComposerScope(projectId));
  },
};

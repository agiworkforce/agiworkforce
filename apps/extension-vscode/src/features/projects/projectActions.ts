import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import {
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  managedCloudProjectAccess,
  type ManagedCloudConversation,
  type ManagedCloudProject,
  type ManagedCloudProjectKnowledgeFile,
  type ManagedCloudProjectUpdateRequest,
} from '@agiworkforce/cloud-contracts';
import { noticeText } from '../../platform/noticeText';
import { Config } from '../../platform/config';
import { formatPast } from '../../utils/format';
import {
  modelDisplayLabel,
  normalizeSelectableConfiguredModelId,
} from '../model-picker/modelConstants';
import {
  describeProjectFailure,
  isRecoverableProjectFailure,
  knowledgeFileDetail,
  knowledgeFileLabel,
  projectDeleteConsequence,
  projectDescription,
  projectTitle,
} from './projectPresentation';
import {
  clearActiveCloudProject,
  getActiveCloudProject,
  setActiveCloudProject,
  type ActiveCloudProject,
} from './activeProject';
import type { ProjectsWorkspace } from './projectsClient';

export const CREATE_PROJECT_COMMAND = 'agi-workforce.createProject';
export const DELETE_PROJECT_COMMAND = 'agi-workforce.deleteProject';
export const USE_PROJECT_IN_CHAT_COMMAND = 'agi-workforce.useProjectInChat';
export const CLEAR_ACTIVE_PROJECT_COMMAND = 'agi-workforce.clearActiveProject';

const DELETE_CONFIRMATION = 'Delete project';
const RETRY_ACTION = 'Retry';
const SWITCH_TO_PROJECT_MODEL = 'Choose the model';
const PROJECT_CONVERSATION_PAGE_LIMIT = 10;

export interface ProjectActionHost {
  onChanged: () => void;
}

export type ProjectDetailAction =
  | 'use-in-chat'
  | 'edit-name'
  | 'edit-description'
  | 'edit-instructions'
  | 'edit-default-model'
  | 'open-web'
  | 'open-conversation'
  | 'delete';

export interface ProjectDetailItem extends vscode.QuickPickItem {
  action?: ProjectDetailAction;
  conversationId?: string;
}

export function projectConversationWebUrl(conversationId: string, webOrigin: string): string {
  return `${webOrigin}/chat/${encodeURIComponent(conversationId)}?from=vscode-extension`;
}

export function projectWebUrl(projectId: string, webOrigin: string): string {
  return `${webOrigin}/projects/${encodeURIComponent(projectId)}?from=vscode-extension`;
}

export function projectsWebUrl(webOrigin: string): string {
  return `${webOrigin}/projects?from=vscode-extension`;
}

export function buildProjectDetailItems(input: {
  project: ManagedCloudProject;
  knowledgeFiles: readonly ManagedCloudProjectKnowledgeFile[];
  conversations: readonly ManagedCloudConversation[];
  knowledgeError?: string;
  conversationsError?: string;
  isActive: boolean;
  /** Why turns do not carry this project although it is applied here; absent when they do. */
  pausedReason?: string;
}): ProjectDetailItem[] {
  const items: ProjectDetailItem[] = [];
  const access = managedCloudProjectAccess(input.project);

  const description = input.project.description?.trim();
  const instructions = input.project.instructions?.trim();
  if (
    (description !== undefined && description !== '') ||
    (instructions !== undefined && instructions !== '')
  ) {
    items.push({ label: 'About', kind: vscode.QuickPickItemKind.Separator });
    if (description !== undefined && description !== '') {
      items.push({ label: `$(info) ${description}` });
    }
    if (instructions !== undefined && instructions !== '') {
      items.push({ label: '$(note) Instructions', detail: instructions });
    }
  }

  items.push({ label: 'Knowledge files', kind: vscode.QuickPickItemKind.Separator });
  if (input.knowledgeError !== undefined) {
    items.push({ label: `$(warning) ${input.knowledgeError}` });
  } else if (input.knowledgeFiles.length === 0) {
    items.push({ label: '$(circle-slash) No knowledge files in this project' });
  } else {
    for (const file of input.knowledgeFiles) {
      items.push({
        label: `$(file) ${knowledgeFileLabel(file)}`,
        description: knowledgeFileDetail(file),
      });
    }
  }

  items.push({ label: 'Recent conversations', kind: vscode.QuickPickItemKind.Separator });
  if (input.conversationsError !== undefined) {
    items.push({ label: `$(warning) ${input.conversationsError}` });
  } else if (input.conversations.length === 0) {
    items.push({ label: '$(circle-slash) No conversations in this project yet' });
  } else {
    for (const conversation of input.conversations) {
      items.push({
        label: `$(comment-discussion) ${conversation.title.trim() || 'Untitled conversation'}`,
        description: formatPast(conversation.updatedAt),
        action: 'open-conversation',
        conversationId: conversation.id,
      });
    }
  }

  items.push({ label: 'Actions', kind: vscode.QuickPickItemKind.Separator });
  const paused = input.isActive && input.pausedReason !== undefined;
  items.push({
    label: paused
      ? '$(debug-pause) Applied here, paused'
      : input.isActive
        ? '$(check) Used in this chat'
        : '$(rocket) Use in this chat',
    description: input.isActive
      ? 'Select to stop using it'
      : 'Adds this project and its instructions to VS Code turns',
    ...(paused ? { detail: input.pausedReason } : {}),
    action: 'use-in-chat',
  });
  if (access !== 'viewer') {
    items.push({ label: 'Edit', kind: vscode.QuickPickItemKind.Separator });
    items.push(
      {
        label: '$(edit) Rename',
        description: projectTitle(input.project),
        action: 'edit-name',
      },
      {
        label: '$(note) Description',
        description: input.project.description?.trim() || 'Not set',
        action: 'edit-description',
      },
      {
        label: '$(law) Instructions',
        description: input.project.instructions?.trim() ? 'Set' : 'Not set',
        action: 'edit-instructions',
      },
      {
        label: '$(symbol-namespace) Default model',
        description: input.project.defaultModelId
          ? modelDisplayLabel(input.project.defaultModelId)
          : 'Not set',
        action: 'edit-default-model',
      },
    );
  }
  items.push({
    label: '$(link-external) Open on web',
    ...(access === 'viewer' ? {} : { description: 'Knowledge files are added and removed there' }),
    action: 'open-web',
  });
  if (access === 'owner') items.push({ label: '$(trash) Delete project', action: 'delete' });
  return items;
}

async function readProjectDetail(
  workspace: ProjectsWorkspace,
  projectId: string,
): Promise<{
  project: ManagedCloudProject;
  knowledgeFiles: ManagedCloudProjectKnowledgeFile[];
  conversations: ManagedCloudConversation[];
  knowledgeError?: string;
  conversationsError?: string;
}> {
  const project = await workspace.projects.getProject(projectId);
  const [knowledge, conversations] = await Promise.all([
    workspace.knowledge
      .listKnowledgeFiles(projectId)
      .then((files) => ({ files }))
      .catch((error: unknown) => ({ error: describeProjectFailure(error) })),
    workspace.chat
      .listConversations({ projectId, limit: PROJECT_CONVERSATION_PAGE_LIMIT })
      .then((page) => ({ conversations: page.conversations }))
      .catch((error: unknown) => ({ error: describeProjectFailure(error) })),
  ]);

  return {
    project,
    knowledgeFiles: 'files' in knowledge ? knowledge.files : [],
    conversations: 'conversations' in conversations ? conversations.conversations : [],
    ...('error' in knowledge ? { knowledgeError: knowledge.error } : {}),
    ...('error' in conversations ? { conversationsError: conversations.error } : {}),
  };
}

export interface ProjectDetailHost extends ProjectActionHost {
  webOrigin: string;
  workspaceState: Pick<vscode.Memento, 'get' | 'update'>;
  /**
   * Says why a project that was just applied does not reach chats yet, and
   * resolves true when it did. Applying must not claim the project is in use
   * while chats run as another account than the one it belongs to.
   */
  explainIfPaused?: (applied: ActiveCloudProject) => Promise<boolean>;
  /** Why turns do not carry the applied project now, in the person's language; undefined when they do. */
  pausedReason?: (applied: ActiveCloudProject) => Promise<string | undefined>;
}

export async function showProjectDetail(
  workspace: ProjectsWorkspace,
  projectId: string,
  host: ProjectDetailHost,
): Promise<void> {
  const active = getActiveCloudProject(host.workspaceState);
  const appliedHere = active?.id === projectId ? active : undefined;
  let detail: Awaited<ReturnType<typeof readProjectDetail>>;
  let pausedReason: string | undefined;
  try {
    // The reason can wait for the account comparison, so that wait stays under this notice.
    [detail, pausedReason] = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: opening project…`,
      },
      () =>
        Promise.all([
          readProjectDetail(workspace, projectId),
          appliedHere === undefined ? undefined : host.pausedReason?.(appliedHere),
        ]),
    );
  } catch (error) {
    void vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: this project could not be opened, ${describeProjectFailure(error)}`,
      ),
    );
    return;
  }

  const picked = await vscode.window.showQuickPick(
    buildProjectDetailItems({
      ...detail,
      isActive: appliedHere !== undefined,
      ...(pausedReason === undefined ? {} : { pausedReason }),
    }),
    {
      title: projectTitle(detail.project),
      placeHolder: projectDescription(detail.project),
    },
  );
  if (picked?.action === undefined) return;

  if (picked.action === 'open-web') {
    await vscode.env.openExternal(
      vscode.Uri.parse(projectWebUrl(detail.project.id, host.webOrigin)),
    );
    return;
  }

  if (picked.action === 'open-conversation') {
    if (picked.conversationId !== undefined) {
      await vscode.env.openExternal(
        vscode.Uri.parse(projectConversationWebUrl(picked.conversationId, host.webOrigin)),
      );
    }
    return;
  }

  if (picked.action === 'use-in-chat') {
    await applyProjectToChat(detail.project, host);
    return;
  }

  if (
    picked.action === 'edit-name' ||
    picked.action === 'edit-description' ||
    picked.action === 'edit-instructions' ||
    picked.action === 'edit-default-model'
  ) {
    await editProject(workspace, detail.project, picked.action, host);
    return;
  }

  await deleteProjectInteractively(workspace, detail.project, host);
}

export async function projectEdit(
  project: ManagedCloudProject,
  action: 'edit-name' | 'edit-description' | 'edit-instructions' | 'edit-default-model',
): Promise<ManagedCloudProjectUpdateRequest | undefined> {
  if (action === 'edit-name') {
    const name = await vscode.window.showInputBox({
      title: `${PRODUCT_NAMES.code}, Rename project`,
      value: projectTitle(project),
      ignoreFocusOut: true,
      validateInput: (value) => {
        const trimmed = value.trim();
        if (trimmed === '') return 'A project needs a name.';
        return trimmed.length > PROJECT_NAME_MAX_LENGTH
          ? `Keep the name under ${PROJECT_NAME_MAX_LENGTH} characters.`
          : undefined;
      },
    });
    return name === undefined ? undefined : { name: name.trim() };
  }
  if (action === 'edit-description') {
    const description = await vscode.window.showInputBox({
      title: `${PRODUCT_NAMES.code}, Project description`,
      prompt: 'What this project is for. Leave empty to remove it.',
      value: project.description ?? '',
      ignoreFocusOut: true,
      validateInput: (value) =>
        value.length > PROJECT_DESCRIPTION_MAX_LENGTH
          ? `Keep the description under ${PROJECT_DESCRIPTION_MAX_LENGTH} characters.`
          : undefined,
    });
    return description === undefined ? undefined : { description: description.trim() || null };
  }
  if (action === 'edit-instructions') {
    const instructions = await vscode.window.showInputBox({
      title: `${PRODUCT_NAMES.code}, Project instructions`,
      prompt: 'Applied to every chat in this project, on every client. Leave empty to remove them.',
      value: project.instructions ?? '',
      ignoreFocusOut: true,
      validateInput: (value) =>
        value.length > PROJECT_INSTRUCTIONS_MAX_LENGTH
          ? `Keep instructions under ${PROJECT_INSTRUCTIONS_MAX_LENGTH} characters.`
          : undefined,
    });
    return instructions === undefined ? undefined : { instructions: instructions.trim() || null };
  }
  const configured = Config.model();
  const current = normalizeSelectableConfiguredModelId(configured);
  const choice = await vscode.window.showQuickPick(
    [
      ...(current === null
        ? []
        : [
            {
              label: `$(check) Use ${modelDisplayLabel(current)}`,
              description: 'Your default model',
              value: current as string | null,
            },
          ]),
      { label: '$(close) No default model', value: null },
    ],
    {
      title: `${PRODUCT_NAMES.code}, Project default model`,
      ...(current === null
        ? {
            placeHolder: `Your default model, ${modelDisplayLabel(configured)}, is a Local model, so it is not offered as this project's default.`,
          }
        : {}),
    },
  );
  return choice === undefined ? undefined : { defaultModelId: choice.value };
}

async function editProject(
  workspace: ProjectsWorkspace,
  project: ManagedCloudProject,
  action: 'edit-name' | 'edit-description' | 'edit-instructions' | 'edit-default-model',
  host: ProjectDetailHost,
): Promise<void> {
  const update = await projectEdit(project, action);
  if (update === undefined) return;
  try {
    const updated = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: saving project…`,
      },
      () => workspace.projects.updateProject(project.id, update),
    );
    if (getActiveCloudProject(host.workspaceState)?.id === updated.id) {
      await setActiveCloudProject(host.workspaceState, {
        id: updated.id,
        name: projectTitle(updated),
        instructions: updated.instructions ?? '',
      });
    }
    void vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: "${projectTitle(updated)}" was saved to your account, on every client.`,
      ),
    );
  } catch (error) {
    void vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: the project was not saved, ${describeProjectFailure(error)}`,
      ),
    );
  } finally {
    host.onChanged();
  }
}

export async function applyProjectToChat(
  project: ManagedCloudProject,
  host: ProjectDetailHost,
): Promise<void> {
  const active = getActiveCloudProject(host.workspaceState);
  if (active?.id === project.id) {
    await clearActiveCloudProject(host.workspaceState);
    void vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: turns in this workspace no longer use "${projectTitle(project)}".`,
      ),
    );
    host.onChanged();
    return;
  }

  const instructions = project.instructions?.trim() ?? '';
  const stored = await setActiveCloudProject(host.workspaceState, {
    id: project.id,
    name: projectTitle(project),
    instructions,
  });
  host.onChanged();
  if (await host.explainIfPaused?.(stored)) return;
  const applied =
    instructions === ''
      ? `${PRODUCT_NAMES.code}: turns in this workspace now name "${projectTitle(project)}". It has no instructions to apply.`
      : `${PRODUCT_NAMES.code}: turns in this workspace now apply "${projectTitle(project)}" and its instructions.`;
  const defaultModel = project.defaultModelId;
  if (!defaultModel || defaultModel === normalizeSelectableConfiguredModelId(Config.model())) {
    void vscode.window.showInformationMessage(noticeText(applied));
    return;
  }
  const choice = await vscode.window.showInformationMessage(
    noticeText(`${applied} Its default model is ${modelDisplayLabel(defaultModel)}.`),
    SWITCH_TO_PROJECT_MODEL,
  );
  if (choice === SWITCH_TO_PROJECT_MODEL) {
    await vscode.commands.executeCommand('agi-workforce.selectModel');
  }
}

export async function createProjectInteractively(
  workspace: ProjectsWorkspace,
  host: ProjectActionHost,
): Promise<ManagedCloudProject | undefined> {
  const name = await vscode.window.showInputBox({
    title: `${PRODUCT_NAMES.code}, New Project`,
    prompt:
      'A project keeps instructions, knowledge files and chats together. It is created on your AGI Cloud account and appears in the web app, the CLI and mobile.',
    placeHolder: 'Example: Payments service',
    ignoreFocusOut: true,
    validateInput: (value) => {
      const trimmed = value.trim();
      if (trimmed === '') return 'A project needs a name.';
      if (trimmed.length > PROJECT_NAME_MAX_LENGTH) {
        return `Keep the name under ${PROJECT_NAME_MAX_LENGTH} characters.`;
      }
      return undefined;
    },
  });
  if (name === undefined || name.trim() === '') return undefined;

  const instructions = await vscode.window.showInputBox({
    title: `${PRODUCT_NAMES.code}, Instructions for "${name.trim()}"`,
    prompt:
      'Applied to every chat in this project, on every client. Leave empty to add them later on the web.',
    placeHolder: 'Example: Prefer TypeScript, and always show the migration before the code.',
    ignoreFocusOut: true,
    validateInput: (value) =>
      value.length > PROJECT_INSTRUCTIONS_MAX_LENGTH
        ? `Keep instructions under ${PROJECT_INSTRUCTIONS_MAX_LENGTH} characters.`
        : undefined,
  });
  if (instructions === undefined) return undefined;

  try {
    const created = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: creating project…`,
      },
      () =>
        workspace.projects.createProject({
          name: name.trim(),
          ...(instructions.trim() === '' ? {} : { instructions: instructions.trim() }),
        }),
    );
    void vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: "${projectTitle(created)}" is on your account, on every client.`,
      ),
    );
    return created;
  } catch (error) {
    void vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: the project was not created, ${describeProjectFailure(error)}`,
      ),
    );
    return undefined;
  } finally {
    host.onChanged();
  }
}

export async function deleteProjectInteractively(
  workspace: ProjectsWorkspace,
  project: ManagedCloudProject,
  host: ProjectDetailHost,
): Promise<void> {
  const confirmed = await vscode.window.showWarningMessage(
    `Delete "${projectTitle(project)}"?`,
    { modal: true, detail: projectDeleteConsequence(project) },
    DELETE_CONFIRMATION,
  );
  if (confirmed !== DELETE_CONFIRMATION) return;

  try {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `${PRODUCT_NAMES.code}: deleting project…`,
      },
      () => workspace.projects.deleteProject(project.id),
    );
    if (getActiveCloudProject(host.workspaceState)?.id === project.id) {
      await clearActiveCloudProject(host.workspaceState);
    }
    void vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: "${projectTitle(project)}" was deleted from your account.`,
      ),
    );
  } catch (error) {
    const message = `${PRODUCT_NAMES.code}: the project was not deleted, ${describeProjectFailure(error)}`;
    const answer = isRecoverableProjectFailure(error)
      ? await vscode.window.showErrorMessage(noticeText(message), RETRY_ACTION)
      : await vscode.window.showErrorMessage(noticeText(message));
    if (answer === RETRY_ACTION) {
      await deleteProjectInteractively(workspace, project, host);
      return;
    }
  } finally {
    host.onChanged();
  }
}

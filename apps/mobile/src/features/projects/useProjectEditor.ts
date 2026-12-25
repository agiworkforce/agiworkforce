import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { syncNow } from '@/services/cloudSyncEngine';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useAuthStore } from '@/src/features/auth/store';
import { useProjectStore } from '@/src/features/projects/store';
import { confirmDiscardChanges } from '@/src/shared/hooks/useUnsavedChangesGuard';
import {
  accountScopedUiStateKey,
  captureAccountScopedUiState,
  isAccountScopedUiStateCurrent,
  type AccountScopedUiState,
} from '@/src/features/auth/services/accountScopedUiState';
import { subscribeCloudAccountEpochChange } from '@/src/features/auth/services/cloudAccountSession';

export interface EditableProject {
  id: string;
  name: string;
  description: string;
  instructions: string;
}

export type NewProjectMemoryScope = 'default' | 'projectOnly';

export interface ProjectEditor {
  /** False while the signed-in account is not yet the cloud owner; guarded actions do nothing until then. */
  scopeReady: boolean;
  visible: boolean;
  editingProject: EditableProject | null;
  isCloud: boolean;
  formName: string;
  setFormName: (value: string) => void;
  formDescription: string;
  setFormDescription: (value: string) => void;
  formInstructions: string;
  setFormInstructions: (value: string) => void;
  selectedTemplateId: string;
  setSelectedTemplateId: (value: string) => void;
  memoryScope: NewProjectMemoryScope;
  setMemoryScope: (value: NewProjectMemoryScope) => void;
  openCreate: () => void;
  openEdit: (project: EditableProject, scope?: AccountScopedUiState | null) => void;
  close: () => void;
  requestClose: () => void;
  save: () => void;
  isScopeCurrent: (scope: AccountScopedUiState | null | undefined) => boolean;
  currentScope: () => AccountScopedUiState | null;
}

interface EditorFields {
  name: string;
  description: string;
  instructions: string;
  templateId: string;
  memoryScope: NewProjectMemoryScope;
}

const EMPTY_FIELDS: EditorFields = {
  name: '',
  description: '',
  instructions: '',
  templateId: 'blank',
  memoryScope: 'default',
};

export function useProjectEditor(
  onScopeChange?: () => void,
  onCreated?: (projectId: string) => void,
): ProjectEditor {
  const appMode = useChatAppModeStore((s) => s.appMode);
  const isCloud = appMode === 'cloud';
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const createProject = useProjectStore((s) => s.createProject);
  const updateProject = useProjectStore((s) => s.updateProject);

  const [visible, setVisible] = useState(false);
  const [editingProject, setEditingProject] = useState<EditableProject | null>(null);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formInstructions, setFormInstructions] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('blank');
  const [memoryScope, setMemoryScope] = useState<NewProjectMemoryScope>('default');
  const activeScopeRef = useRef<AccountScopedUiState | null>(null);
  const activeScopeKeyRef = useRef<string | null>(null);
  const editorScopeRef = useRef<AccountScopedUiState | null>(null);
  const openedWithRef = useRef<EditorFields>(EMPTY_FIELDS);

  const close = useCallback(() => {
    editorScopeRef.current = null;
    setVisible(false);
    setEditingProject(null);
    setFormName('');
    setFormDescription('');
    setFormInstructions('');
    setSelectedTemplateId('blank');
    setMemoryScope('default');
  }, []);

  // The cloud owner is activated after sign-in restores, often after this screen mounts, and that
  // activation does not change clerkUserId; without following it the editor keeps the empty scope
  // captured at mount and every guarded control on the screen does nothing.
  const scopeKey = useSyncExternalStore(subscribeCloudAccountEpochChange, () =>
    accountScopedUiStateKey(captureAccountScopedUiState(isCloud ? 'cloud' : 'local')),
  );

  const scopeReady = captureAccountScopedUiState(isCloud ? 'cloud' : 'local') !== null;

  useLayoutEffect(() => {
    const nextScope = captureAccountScopedUiState(isCloud ? 'cloud' : 'local');
    const nextKey = accountScopedUiStateKey(nextScope);
    if (activeScopeKeyRef.current !== nextKey) {
      close();
      onScopeChange?.();
    }
    activeScopeRef.current = nextScope;
    activeScopeKeyRef.current = nextKey;
  }, [clerkUserId, close, isCloud, onScopeChange, scopeKey]);

  const isScopeCurrent = useCallback(
    (scope: AccountScopedUiState | null | undefined) =>
      isAccountScopedUiStateCurrent(
        scope,
        useChatAppModeStore.getState().appMode === 'cloud' ? 'cloud' : 'local',
      ),
    [],
  );

  const currentScope = useCallback(() => activeScopeRef.current, []);

  const openCreate = useCallback(() => {
    const scope = activeScopeRef.current;
    if (!isScopeCurrent(scope)) return;
    editorScopeRef.current = scope;
    openedWithRef.current = EMPTY_FIELDS;
    setEditingProject(null);
    setFormName('');
    setFormDescription('');
    setFormInstructions('');
    setSelectedTemplateId('blank');
    setMemoryScope('default');
    setVisible(true);
  }, [isScopeCurrent]);

  const openEdit = useCallback(
    (project: EditableProject, scope = activeScopeRef.current) => {
      if (!isScopeCurrent(scope)) return;
      editorScopeRef.current = scope;
      openedWithRef.current = {
        name: project.name,
        description: project.description,
        instructions: project.instructions,
        templateId: 'blank',
        memoryScope: 'default',
      };
      setEditingProject(project);
      setFormName(project.name);
      setFormDescription(project.description);
      setFormInstructions(project.instructions);
      setSelectedTemplateId('blank');
      setMemoryScope('default');
      setVisible(true);
    },
    [isScopeCurrent],
  );

  const requestClose = useCallback(() => {
    const openedWith = openedWithRef.current;
    const changed =
      formName !== openedWith.name ||
      formDescription !== openedWith.description ||
      formInstructions !== openedWith.instructions ||
      selectedTemplateId !== openedWith.templateId ||
      memoryScope !== openedWith.memoryScope;
    if (changed) {
      confirmDiscardChanges(close);
      return;
    }
    close();
  }, [close, formDescription, formInstructions, formName, memoryScope, selectedTemplateId]);

  const save = useCallback(() => {
    if (!isScopeCurrent(editorScopeRef.current)) {
      close();
      return;
    }
    const trimmedName = formName.trim();
    if (!trimmedName) return;

    if (editingProject) {
      updateProject(editingProject.id, {
        name: trimmedName,
        description: formDescription.trim(),
        instructions: formInstructions.trim(),
      });
    } else {
      const projectOnly = isCloud && memoryScope === 'projectOnly';
      const projectId = createProject(
        trimmedName,
        formDescription.trim(),
        formInstructions.trim(),
        projectOnly ? { usesGlobalMemory: false } : undefined,
      );
      if (projectOnly) void syncNow().catch(() => undefined);
      onCreated?.(projectId);
    }
    close();
  }, [
    close,
    createProject,
    editingProject,
    formDescription,
    formInstructions,
    formName,
    isCloud,
    isScopeCurrent,
    memoryScope,
    onCreated,
    updateProject,
  ]);

  return {
    scopeReady,
    visible,
    editingProject,
    isCloud,
    formName,
    setFormName,
    formDescription,
    setFormDescription,
    formInstructions,
    setFormInstructions,
    selectedTemplateId,
    setSelectedTemplateId,
    memoryScope,
    setMemoryScope,
    openCreate,
    openEdit,
    close,
    requestClose,
    save,
    isScopeCurrent,
    currentScope,
  };
}

'use client';

import { LibraryBig, Upload } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { toUserMessage } from '../lib/network-error';
import { useConfirmAction } from '../primitives/ConfirmAction';
import { isDirectoryActionConfirmation, isDirectoryActionNotice } from './action-notice';
import { AddMarketplaceDialog } from './AddMarketplaceDialog';
import {
  ADD_MARKETPLACE_ACTION_ID,
  ADD_MARKETPLACE_LABEL,
  BROWSE_SKILLS_ACTION_ID,
  BROWSE_SKILLS_DESCRIPTION,
  BROWSE_SKILLS_LABEL,
  CREATE_PLUGIN_ACTION_ID,
  CREATE_PLUGIN_LABEL,
  DIRECTORY_TRUST_COPY,
  GENERIC_ERROR_COPY,
  INSTALL_CONFIRM_CANCEL_LABEL,
  UPLOAD_PLUGIN_ACCEPT,
  UPLOAD_PLUGIN_ACTION_ID,
  UPLOAD_PLUGIN_FAILED_COPY,
  UPLOAD_PLUGIN_INTRO,
  UPLOAD_PLUGIN_LABEL,
  UPLOAD_SKILL_ACCEPT,
  UPLOAD_SKILL_ACTION_ID,
  UPLOAD_SKILL_DESCRIPTION,
  UPLOAD_SKILL_FAILED_COPY,
  UPLOAD_SKILL_INTRO,
  UPLOAD_SKILL_LABEL,
} from './constants';
import { CreatePluginDialog } from './CreatePluginDialog';
import { UploadFileDialog } from './UploadFileDialog';
import type { DirectoryAdapter, DirectoryManageAction, DirectorySectionKey } from './types';

export type GuardedDirectoryWork = () => Promise<string | void> | string | void;

export interface GuardedDirectoryActions {
  busyId: string | null;
  actionError: string | null;
  actionNotice: string | null;
  setActionError: (value: string | null) => void;
  setActionNotice: (value: string | null) => void;
  runGuarded: (id: string, work: GuardedDirectoryWork) => Promise<void>;
  confirm: ReturnType<typeof useConfirmAction>['confirm'];
  confirmDialog: ReactNode;
}

/**
 * Runs one directory mutation at a time for a row, reporting its notice or
 * error, and turns a confirmation the adapter throws into a confirm dialog
 * that reruns the same work once the person agrees.
 */
export function useGuardedDirectoryAction(): GuardedDirectoryActions {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const guardedRef = useRef<(id: string, work: GuardedDirectoryWork) => Promise<void>>(
    async () => {},
  );
  const runGuarded = useCallback(
    async (id: string, work: GuardedDirectoryWork) => {
      setBusyId(id);
      setActionError(null);
      setActionNotice(null);
      try {
        const notice = await work();
        if (notice) setActionNotice(notice);
      } catch (caught: unknown) {
        if (isDirectoryActionConfirmation(caught)) {
          confirm({
            title: caught.title,
            description: caught.message,
            confirmLabel: caught.confirmLabel,
            cancelLabel: INSTALL_CONFIRM_CANCEL_LABEL,
            destructive: true,
            onConfirm: () => guardedRef.current(id, caught.run),
          });
        } else if (isDirectoryActionNotice(caught)) {
          setActionNotice(toUserMessage(caught, GENERIC_ERROR_COPY));
        } else {
          setActionError(toUserMessage(caught, GENERIC_ERROR_COPY));
        }
      } finally {
        setBusyId(null);
      }
    },
    [confirm],
  );
  guardedRef.current = runGuarded;
  return {
    busyId,
    actionError,
    actionNotice,
    setActionError,
    setActionNotice,
    runGuarded,
    confirm,
    confirmDialog,
  };
}

export interface DirectoryAddActions {
  actions: DirectoryManageAction[];
  openMarketplace?: () => void;
  dialogs: ReactNode;
}

/**
 * The ways a person adds something to one directory section, with the dialogs
 * they open. Shared by the section panel and the combined Plugins view so the
 * two offer the same Add menu without keeping two copies of it.
 */
export function useDirectoryAddActions({
  adapter,
  section,
  onBrowseSkills,
}: {
  adapter: DirectoryAdapter;
  section: DirectorySectionKey;
  onBrowseSkills?: () => void;
}): DirectoryAddActions {
  const [marketplaceOpen, setMarketplaceOpen] = useState(false);
  const [uploadPluginOpen, setUploadPluginOpen] = useState(false);
  const [createPluginOpen, setCreatePluginOpen] = useState(false);
  const [uploadSkillOpen, setUploadSkillOpen] = useState(false);

  const showAddMarketplace = section === 'plugins' && adapter.addMarketplace !== undefined;
  const manageActions = adapter[section]?.manage?.actions ?? [];

  const leading: DirectoryManageAction[] = [];
  if (showAddMarketplace) {
    leading.push({
      id: ADD_MARKETPLACE_ACTION_ID,
      label: ADD_MARKETPLACE_LABEL,
      onSelect: () => setMarketplaceOpen(true),
    });
  }
  if (section === 'plugins' && adapter.uploadPluginArchive) {
    leading.push({
      id: UPLOAD_PLUGIN_ACTION_ID,
      label: UPLOAD_PLUGIN_LABEL,
      onSelect: () => setUploadPluginOpen(true),
    });
  }
  if (section === 'plugins' && adapter.createPlugin) {
    leading.push({
      id: CREATE_PLUGIN_ACTION_ID,
      label: CREATE_PLUGIN_LABEL,
      onSelect: () => setCreatePluginOpen(true),
    });
  }
  const trailing: DirectoryManageAction[] = [];
  if (section === 'skills' && adapter.uploadSkillFile) {
    trailing.push({
      id: UPLOAD_SKILL_ACTION_ID,
      label: UPLOAD_SKILL_LABEL,
      description: UPLOAD_SKILL_DESCRIPTION,
      icon: Upload,
      onSelect: () => setUploadSkillOpen(true),
    });
  }
  if (section === 'skills' && onBrowseSkills && manageActions.length + trailing.length > 0) {
    trailing.push({
      id: BROWSE_SKILLS_ACTION_ID,
      label: BROWSE_SKILLS_LABEL,
      description: BROWSE_SKILLS_DESCRIPTION,
      icon: LibraryBig,
      onSelect: onBrowseSkills,
    });
  }

  const dialogs = (
    <>
      {section === 'plugins' && adapter.uploadPluginArchive ? (
        <UploadFileDialog
          open={uploadPluginOpen}
          title={UPLOAD_PLUGIN_LABEL}
          description={UPLOAD_PLUGIN_INTRO}
          accept={UPLOAD_PLUGIN_ACCEPT}
          failureCopy={UPLOAD_PLUGIN_FAILED_COPY}
          trustNotice={DIRECTORY_TRUST_COPY}
          onClose={() => {
            setUploadPluginOpen(false);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={adapter.uploadPluginArchive}
        />
      ) : null}
      {section === 'plugins' && adapter.createPlugin ? (
        <CreatePluginDialog
          open={createPluginOpen}
          onClose={() => {
            setCreatePluginOpen(false);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={adapter.createPlugin}
        />
      ) : null}
      {section === 'skills' && adapter.uploadSkillFile ? (
        <UploadFileDialog
          open={uploadSkillOpen}
          title={UPLOAD_SKILL_LABEL}
          description={UPLOAD_SKILL_INTRO}
          accept={UPLOAD_SKILL_ACCEPT}
          failureCopy={UPLOAD_SKILL_FAILED_COPY}
          trustNotice={DIRECTORY_TRUST_COPY}
          onClose={() => {
            setUploadSkillOpen(false);
            void adapter.loadSection?.('skills');
          }}
          onSubmit={adapter.uploadSkillFile}
        />
      ) : null}
      {showAddMarketplace && adapter.addMarketplace ? (
        <AddMarketplaceDialog
          open={marketplaceOpen}
          onClose={() => {
            setMarketplaceOpen(false);
            void adapter.loadSection?.('plugins');
          }}
          onSubmit={adapter.addMarketplace}
          {...(adapter.removeMarketplace ? { onRemove: adapter.removeMarketplace } : {})}
        />
      ) : null}
    </>
  );

  return {
    actions: [...leading, ...manageActions, ...trailing],
    ...(showAddMarketplace ? { openMarketplace: () => setMarketplaceOpen(true) } : {}),
    dialogs,
  };
}

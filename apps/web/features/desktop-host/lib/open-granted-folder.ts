'use client';

import { toast } from 'sonner';
import { DesktopRuntimeError, type WorkspaceRoot } from '@agiworkforce/local-runtime-contract';
import { toUserMessage } from '@/lib/user-error-message';
import { pickWorkspaceRoot } from './runtime-client';

const NOT_APPROVED = 'That folder was not approved.';

/**
 * File > Open Folder. The shell already owns the directory dialog and the
 * grant; this is what the public window runs when that menu item is chosen.
 * Cancelling the dialog leaves the window as it was.
 */
export async function openGrantedFolder(): Promise<WorkspaceRoot | null> {
  try {
    const root = await pickWorkspaceRoot('folder');
    toast(`Folder open: ${root.name}`);
    return root;
  } catch (error) {
    if (error instanceof DesktopRuntimeError && error.code === 'cancelled') return null;
    toast.error(toUserMessage(error, NOT_APPROVED));
    return null;
  }
}

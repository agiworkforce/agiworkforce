import { create } from 'zustand';
import { isDesktopHost } from '@/features/desktop-host/lib/host';

/**
 * False in the desktop shell, which refuses the browser's file-system
 * permission. Folders there are approved through the shell itself and attached
 * from "a local folder", so this picker would only ever fail.
 */
export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window && !isDesktopHost();
}

declare global {
  interface Window {
    showDirectoryPicker?: (opts?: {
      mode?: 'read' | 'readwrite';
      id?: string;
      startIn?: string;
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

export interface CoworkFolderState {
  handle: FileSystemDirectoryHandle | null;
  folderName: string | null;
}

export interface CoworkFolderActions {
  pickFolder: () => Promise<void>;
  clearFolder: () => void;
  /** A folder one account picked is never offered to the next. */
  resetOnLogout: () => void;
}

export type CoworkFolderStore = CoworkFolderState & CoworkFolderActions;

export const useCoworkFolderStore = create<CoworkFolderStore>()((set) => ({
  handle: null,
  folderName: null,

  pickFolder: async () => {
    if (!supportsDirectoryPicker()) return;
    try {
      const handle = await window.showDirectoryPicker!({ mode: 'read' });
      set({ handle, folderName: handle.name });
    } catch {
      return;
    }
  },

  clearFolder: () => set({ handle: null, folderName: null }),

  resetOnLogout: () => set({ handle: null, folderName: null }),
}));

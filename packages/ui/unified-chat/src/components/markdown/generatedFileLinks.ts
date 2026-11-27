import { createContext, useContext } from 'react';
import type { GeneratedFileEntry } from '../../lib/types';

export type GeneratedFileLink = Pick<GeneratedFileEntry, 'id' | 'fileName' | 'uri'>;

const NO_GENERATED_FILE_LINKS: readonly GeneratedFileLink[] = [];

/** The files the message being rendered produced, so its answer can link to them. */
export const GeneratedFileLinksContext =
  createContext<readonly GeneratedFileLink[]>(NO_GENERATED_FILE_LINKS);

export function useGeneratedFileLinks(): readonly GeneratedFileLink[] {
  return useContext(GeneratedFileLinksContext);
}

const SANDBOX_LINK_SCHEME = 'sandbox:';

function decodedPath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * The file a `sandbox:/home/user/<name>` link names. Models write that path for
 * a file they saved; the sandbox is gone by the time anyone clicks, so the link
 * only works as the stored copy. A turn that rebuilt a file under the same name
 * links its last copy, the one the answer describes.
 */
export function generatedFileForSandboxLink(
  url: string,
  files: readonly GeneratedFileLink[],
): GeneratedFileLink | null {
  if (!url.toLowerCase().startsWith(SANDBOX_LINK_SCHEME)) return null;
  const name = decodedPath(url.slice(SANDBOX_LINK_SCHEME.length)).split('/').pop() ?? '';
  if (!name) return null;
  for (let index = files.length - 1; index >= 0; index -= 1) {
    const file = files[index];
    if (file && file.fileName === name) return file;
  }
  return null;
}

interface LinkAstNode {
  type: string;
  url?: string;
  children?: LinkAstNode[];
}

/**
 * Runs before the sanitizer, which drops a `sandbox:` href as an unknown
 * protocol. A link that names no stored file is left for it to drop.
 */
export function remarkGeneratedFileLinks(options: { files: readonly GeneratedFileLink[] }) {
  return (tree: LinkAstNode) => {
    const pending = [tree];
    while (pending.length > 0) {
      const node = pending.pop();
      if (!node) continue;
      if ((node.type === 'link' || node.type === 'definition') && typeof node.url === 'string') {
        const file = generatedFileForSandboxLink(node.url, options.files);
        if (file) node.url = file.uri;
      }
      if (node.children) pending.push(...node.children);
    }
  };
}

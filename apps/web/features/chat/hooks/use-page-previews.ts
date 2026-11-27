'use client';

import { useEffect, useState } from 'react';
import {
  FilePagePreviewManifestSchema,
  filePagePreviewsPath,
  type FilePagePreviewManifest,
} from '@agiworkforce/cloud-contracts';

export type PagePreviewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'none'; sandboxMade: boolean }
  | { status: 'ready'; manifest: FilePagePreviewManifest };

const manifests = new Map<string, Promise<FilePagePreviewManifest | null>>();

export function resetPagePreviewCache(): void {
  manifests.clear();
}

function loadManifest(fileId: string): Promise<FilePagePreviewManifest | null> {
  const held = manifests.get(fileId);
  if (held) return held;
  const pending = fetch(filePagePreviewsPath(fileId), { credentials: 'same-origin' })
    .then(async (response) => {
      if (!response.ok) return null;
      const parsed = FilePagePreviewManifestSchema.safeParse(await response.json());
      return parsed.success ? parsed.data : null;
    })
    .catch(() => null);
  manifests.set(fileId, pending);
  void pending.then((manifest) => {
    if (manifest === null && manifests.get(fileId) === pending) manifests.delete(fileId);
  });
  return pending;
}

export function usePagePreviews(fileId: string | null): PagePreviewState {
  const [loaded, setLoaded] = useState<{
    fileId: string;
    manifest: FilePagePreviewManifest | null;
  } | null>(null);

  useEffect(() => {
    if (fileId === null) return;
    let cancelled = false;
    void loadManifest(fileId).then((manifest) => {
      if (!cancelled) setLoaded({ fileId, manifest });
    });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  if (fileId === null) return { status: 'idle' };
  if (loaded?.fileId !== fileId) return { status: 'loading' };
  if (loaded.manifest && loaded.manifest.pages.length > 0) {
    return { status: 'ready', manifest: loaded.manifest };
  }
  return { status: 'none', sandboxMade: loaded.manifest?.sandboxMade ?? false };
}

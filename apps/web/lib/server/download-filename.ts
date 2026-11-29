const EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'application/pdf': 'pdf',
};

/**
 * The name a download is saved under. A generated image or video has no
 * uploaded name, so it is named for what it is and when it was made, and any
 * name without an extension gets the one its MIME type implies, so the saved
 * file opens in the right app.
 */
export function downloadFilename(asset: {
  id: string;
  kind: string;
  mimeType: string;
  createdAt?: string | null;
  metadata: Record<string, unknown>;
}): string {
  const given = asset.metadata['filename'];
  const extension = EXTENSION_BY_MIME[asset.mimeType.split(';')[0]?.trim().toLowerCase() ?? ''];
  const day = asset.createdAt ? asset.createdAt.slice(0, 10) : null;
  const base =
    typeof given === 'string' && given.trim()
      ? given.trim()
      : [asset.kind === 'file' ? 'file' : asset.kind, day, asset.id.slice(0, 8)]
          .filter(Boolean)
          .join('-');
  const safe = base.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120);
  return extension && !/\.[a-z0-9]{2,5}$/i.test(safe) ? `${safe}.${extension}` : safe;
}

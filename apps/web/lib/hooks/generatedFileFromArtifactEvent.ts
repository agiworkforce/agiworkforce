import type { GeneratedFileMetadataEntry } from '@shared/stores/web-chat-store';

const KIND_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: 'pdf',
  docx: 'docx',
  xlsx: 'xlsx',
  pptx: 'pptx',
  csv: 'csv',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown',
  html: 'html',
  htm: 'html',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  zip: 'archive',
  tar: 'archive',
  gz: 'archive',
};

export interface ArtifactProducedFields {
  artifactId: string;
  name: string;
  mimeType: string;
  uri: string;
  sizeBytes?: number | undefined;
}

export function generatedFileFromArtifactEvent(
  event: ArtifactProducedFields,
): GeneratedFileMetadataEntry {
  const extension = event.name.toLowerCase().split('.').pop() ?? '';
  return {
    id: event.artifactId,
    fileName: event.name,
    mimeType: event.mimeType,
    uri: event.uri,
    byteCount: event.sizeBytes ?? 0,
    kind: KIND_BY_EXTENSION[extension] ?? 'other',
  };
}

export function mergeProducedFile(
  files: readonly GeneratedFileMetadataEntry[] | undefined,
  produced: GeneratedFileMetadataEntry,
): GeneratedFileMetadataEntry[] {
  const current = files ?? [];
  return current.some((file) => file.id === produced.id) ? [...current] : [...current, produced];
}

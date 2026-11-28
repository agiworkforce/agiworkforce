import { z } from 'zod';

const FILE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_NUMBER_PATTERN = /^[1-9][0-9]{0,2}$/;

export const FILE_PAGE_PREVIEW_MIME_TYPES: readonly string[] = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

export const FILE_PAGE_PREVIEW_CONTENT_TYPE = 'image/webp';

export const FilePagePreviewsPathParamsSchema = z.object({
  id: z.string().regex(FILE_ID_PATTERN),
});

export const FilePagePreviewPathParamsSchema = z.object({
  id: z.string().regex(FILE_ID_PATTERN),
  page: z.string().regex(PAGE_NUMBER_PATTERN).transform(Number),
});

export const FilePagePreviewManifestSchema = z.object({
  pages: z.array(
    z.object({
      page: z.number().int().min(1),
      width: z.number().int().min(1),
      height: z.number().int().min(1),
    }),
  ),
  totalPages: z.number().int().min(0),
  sandboxMade: z.boolean(),
});
export type FilePagePreviewManifest = z.infer<typeof FilePagePreviewManifestSchema>;

export function filePagePreviewsPath(fileId: string): string {
  return `/api/files/${encodeURIComponent(fileId)}/pages`;
}

export function filePagePreviewPath(fileId: string, page: number): string {
  return `${filePagePreviewsPath(fileId)}/${page}`;
}

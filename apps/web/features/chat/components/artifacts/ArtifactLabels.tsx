import {
  Code2,
  FileCode,
  FileSpreadsheet,
  FileText,
  Globe,
  Image as ImageIcon,
  Mail,
  Presentation,
} from 'lucide-react';
import { isTabularArtifact } from '../../lib/tabular-artifact';
import { formatDeliverableFormatLabel } from '@agiworkforce/types';
import { cn } from '@shared/lib/utils';
import type { ArtifactData } from './ArtifactPreview';

export const ARTIFACT_KIND_LABEL = 'Artifact';
export const UNTITLED_ARTIFACT_TITLE = 'Untitled';

const EXTENSION_LABEL: Record<string, string> = {
  markdown: 'MD',
  md: 'MD',
  javascript: 'JS',
  typescript: 'TS',
  python: 'PY',
  html: 'HTML',
  svg: 'SVG',
  csv: 'CSV',
  json: 'JSON',
  document: 'DOC',
  mermaid: 'Mermaid',
};

export function artifactExtensionLabel(
  artifact: Pick<ArtifactData, 'language' | 'type' | 'generatedFile'>,
): string {
  const file = artifact.generatedFile;
  const fileFormat = file
    ? formatDeliverableFormatLabel({
        kind: file.kind,
        fileName: file.fileName,
        mimeType: file.mimeType,
      })
    : undefined;
  if (fileFormat) return fileFormat;
  const raw = (artifact.language || artifact.type || '').toLowerCase();
  const mapped = EXTENSION_LABEL[raw];
  if (mapped) return mapped;
  return (raw || 'file').toUpperCase().slice(0, 6);
}

// Header label for an artifact's kind. Short format codes read as acronyms
// (CSV, TS, PDF); word types read in sentence case ("Spreadsheet", not
// "SPREADSHEET"), matching the rest of the interface.
const TYPE_DISPLAY_LABEL: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  markdown: 'Markdown',
  mermaid: 'Mermaid diagram',
};
const ACRONYM_MAX_CHARS = 4;

export function artifactTypeDisplayLabel(
  artifact: Pick<ArtifactData, 'language' | 'type'>,
): string {
  const raw = (
    artifact.type === 'code' || artifact.type === 'document'
      ? (artifact.language ?? artifact.type)
      : artifact.type
  )
    .trim()
    .toLowerCase();
  if (!raw) return 'File';
  const mapped = TYPE_DISPLAY_LABEL[raw];
  if (mapped) return mapped;
  if (raw.length <= ACRONYM_MAX_CHARS && /^[a-z0-9]+$/.test(raw)) return raw.toUpperCase();
  const words = raw.replace(/[_-]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function artifactTitle(artifact: Pick<ArtifactData, 'title'>): string {
  return artifact.title?.trim() || UNTITLED_ARTIFACT_TITLE;
}

const FILE_EXTENSION_FOR_TYPE: Partial<Record<ArtifactData['type'], string>> = {
  html: 'html',
  react: 'jsx',
  svg: 'svg',
  mermaid: 'mmd',
  document: 'md',
  csv: 'csv',
  email: 'txt',
};
const DEFAULT_FILE_STEM = 'artifact';
const MAX_FILE_STEM_CHARS = 60;
const HAS_EXTENSION = /\.[a-z0-9]{1,8}$/i;

export function artifactFileName(
  artifact: Pick<ArtifactData, 'title' | 'type' | 'language'> & {
    generatedFile?: { fileName?: string } | undefined;
  },
): string {
  if (artifact.generatedFile?.fileName) return artifact.generatedFile.fileName;
  const title = artifact.title?.trim() ?? '';
  if (title && HAS_EXTENSION.test(title)) return title;
  const stem =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_FILE_STEM_CHARS)
      .replace(/-+$/g, '') || DEFAULT_FILE_STEM;
  const extension =
    FILE_EXTENSION_FOR_TYPE[artifact.type] ??
    (artifact.language && artifact.language !== 'text' ? artifact.language : 'txt');
  return `${stem}.${extension}`;
}

export function TypeIcon({
  type,
  language,
  className,
}: {
  type: ArtifactData['type'];
  language?: string | undefined;
  className?: string;
}) {
  const cls = cn('shrink-0', className);
  switch (isTabularArtifact({ type, language }) ? 'csv' : type) {
    case 'html':
      return <Globe className={cls} aria-hidden="true" />;
    case 'react':
      return <Code2 className={cls} aria-hidden="true" />;
    case 'svg':
    case 'image':
      return <ImageIcon className={cls} aria-hidden="true" />;
    case 'mermaid':
      return <FileCode className={cls} aria-hidden="true" />;
    case 'csv':
      return <FileSpreadsheet className={cls} aria-hidden="true" />;
    case 'presentation':
      return <Presentation className={cls} aria-hidden="true" />;
    case 'email':
      return <Mail className={cls} aria-hidden="true" />;
    default:
      return <FileText className={cls} aria-hidden="true" />;
  }
}

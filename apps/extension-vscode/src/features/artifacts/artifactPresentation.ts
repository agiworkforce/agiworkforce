import type {
  ManagedCloudArtifactIndexEntry,
  ManagedCloudPublishedArtifact,
  ManagedCloudPublishedArtifactVisibility,
} from '@agiworkforce/cloud-contracts';
import {
  accountRefusalMessage,
  connectionFailureMessage,
  UNEXPLAINED_REFUSAL_SENTENCE,
} from '../../utils/accountRefusal';
import { formatTimestamp } from '../../utils/format';

const ARTIFACT_FAILURE_REASON_MAX_LENGTH = 240;

const ARTIFACT_TYPE_ICONS: Record<string, string> = {
  html: 'browser',
  react: 'symbol-namespace',
  svg: 'symbol-color',
  mermaid: 'type-hierarchy',
  code: 'file-code',
};

/**
 * Fence languages that do not already spell a VS Code language id. Anything
 * absent is passed through, which is what `setTextDocumentLanguage` expects.
 */
const EDITOR_LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascriptreact',
  ts: 'typescript',
  tsx: 'typescriptreact',
  react: 'typescriptreact',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  yml: 'yaml',
  md: 'markdown',
  htm: 'html',
  'c++': 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  golang: 'go',
  kt: 'kotlin',
  text: 'plaintext',
  txt: 'plaintext',
};

const ARTIFACT_TYPE_LANGUAGES: Record<string, string> = {
  html: 'html',
  react: 'typescriptreact',
  svg: 'xml',
  mermaid: 'markdown',
};

const ARTIFACT_EXTENSIONS: Record<string, string> = {
  javascript: 'js',
  javascriptreact: 'jsx',
  typescript: 'ts',
  typescriptreact: 'tsx',
  python: 'py',
  ruby: 'rb',
  rust: 'rs',
  shellscript: 'sh',
  markdown: 'md',
  plaintext: 'txt',
  csharp: 'cs',
  kotlin: 'kt',
  yaml: 'yaml',
  html: 'html',
  xml: 'svg',
  json: 'json',
  css: 'css',
  go: 'go',
  java: 'java',
  cpp: 'cpp',
  sql: 'sql',
};

export function artifactTitle(artifact: ManagedCloudArtifactIndexEntry): string {
  return artifact.title?.trim() || `Untitled ${artifact.type}`;
}

export function artifactIcon(artifact: ManagedCloudArtifactIndexEntry): string {
  return ARTIFACT_TYPE_ICONS[artifact.type] ?? 'file-code';
}

export function artifactEditorLanguage(artifact: ManagedCloudArtifactIndexEntry): string {
  const fence = artifact.language?.trim().toLowerCase();
  if (fence !== undefined && fence !== '' && fence !== 'text') {
    return EDITOR_LANGUAGE_ALIASES[fence] ?? fence;
  }
  return ARTIFACT_TYPE_LANGUAGES[artifact.type] ?? 'plaintext';
}

export function artifactFileExtension(artifact: ManagedCloudArtifactIndexEntry): string {
  const language = artifactEditorLanguage(artifact);
  return ARTIFACT_EXTENSIONS[language] ?? 'txt';
}

export function artifactFileName(artifact: ManagedCloudArtifactIndexEntry): string {
  const base = artifactTitle(artifact)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 60)
    .toLowerCase();
  return `${base === '' ? 'artifact' : base}.${artifactFileExtension(artifact)}`;
}

const PUBLISHED_LABELS: Record<ManagedCloudPublishedArtifactVisibility, string> = {
  public: 'published publicly',
  organization: 'shared with your workspace',
  invited: 'shared with invited people',
};

const PUBLISHED_EXPLANATIONS: Record<ManagedCloudPublishedArtifactVisibility, string> = {
  public: 'A published copy of this artifact has a public link anyone can open.',
  organization: 'A published copy of this artifact opens only for people in your workspace.',
  invited: 'A published copy of this artifact opens only for the people it was shared with.',
};

export function artifactDescription(
  artifact: ManagedCloudArtifactIndexEntry,
  published: Pick<ManagedCloudPublishedArtifact, 'visibility'> | undefined,
): string {
  const parts = [artifact.type];
  if (artifact.language !== null && artifact.language !== '') parts.push(artifact.language);
  parts.push(formatTimestamp(artifact.createdAt));
  if (published !== undefined) parts.push(PUBLISHED_LABELS[published.visibility]);
  return parts.join(' · ');
}

export function artifactTooltipLines(
  artifact: ManagedCloudArtifactIndexEntry,
  published: Pick<ManagedCloudPublishedArtifact, 'visibility'> | undefined,
): string[] {
  const lines = [
    artifactTitle(artifact),
    artifactDescription(artifact, published),
    `Opens read-only, re-derived from the message that produced it`,
  ];
  if (published !== undefined) lines.push(PUBLISHED_EXPLANATIONS[published.visibility]);
  return lines;
}

export function artifactContextValue(published: boolean): string {
  return published ? 'artifactPublished' : 'artifact';
}

export function describeArtifactFailure(error: unknown): string {
  const refusal = accountRefusalMessage(error);
  if (refusal) return refusal;
  const offline = connectionFailureMessage(error);
  if (offline) return offline;
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 401) return 'your AGI Cloud session expired, sign in again';
  if (status === 403) return UNEXPLAINED_REFUSAL_SENTENCE;
  if (status === 404) return 'the conversation that produced it no longer exists';
  if (status === 429) return 'AGI Cloud is rate limiting this account, try again shortly';
  if (status === 503) return 'AGI Cloud is not available right now, try again shortly';
  const raw = error instanceof Error ? error.message.trim() : String(error).trim();
  if (raw === '') return 'AGI Cloud gave no reason';
  return raw.length <= ARTIFACT_FAILURE_REASON_MAX_LENGTH
    ? raw
    : `${raw.slice(0, ARTIFACT_FAILURE_REASON_MAX_LENGTH - 1)}…`;
}

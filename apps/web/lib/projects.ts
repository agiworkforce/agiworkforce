import {
  ProjectChatDefaultsSchema,
  type ManagedCloudProject,
  type ProjectChatDefaults,
} from '@agiworkforce/cloud-contracts';
import {
  SYNCED_APP_SURFACES,
  type ProjectAccentColor,
  type ProjectImportSource,
  type ProjectKnowledgeFile,
} from '@agiworkforce/types';
import { HEALTH_SPACE_KIND } from '@/lib/health-space';
import { toIsoTimestamp } from '@/lib/server/iso-timestamps';

const ACCENT_COLORS: readonly ProjectAccentColor[] = [
  'emerald',
  'sky',
  'amber',
  'rose',
  'violet',
  'zinc',
];
const IMPORT_SOURCES: readonly ProjectImportSource[] = ['claude', 'openai', 'manual'];

const SURFACES: readonly ManagedCloudProject['allowedSurfaces'][number][] = [
  ...SYNCED_APP_SURFACES,
];

const DEFAULT_ALLOWED_SURFACES: ManagedCloudProject['allowedSurfaces'][number][] = [
  ...SYNCED_APP_SURFACES,
];

export interface MappedProject {
  id: string;
  ownerUserId: string;
  organizationId: string | null;
  name: string;
  description: string | null;
  instructions: string | null;
  color: string | null;
  isArchived: boolean;
  usesGlobalMemory: boolean;
  usesAccountInstructions: boolean;
  usesAccountStyle: boolean;
  metadata: Record<string, unknown> | null;
  defaultPrivacyMode: ManagedCloudProject['defaultPrivacyMode'];
  defaultProviderMode: ManagedCloudProject['defaultProviderMode'];
  allowedSurfaces: ManagedCloudProject['allowedSurfaces'][number][];
  defaultModelId: string | null;
  chatDefaults: ProjectChatDefaults;
  conversationCount: number;
  lastUsedAt: string | null;
  iconEmoji: string | null;
  accentColor: ProjectAccentColor | null;
  importedFrom: ProjectImportSource | null;
  createdAt: string;
  updatedAt: string;
  isOrgShared: boolean;
  sharedAccess: 'read' | 'write' | null;
  space: 'health' | null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asTimestamp(value: unknown): string | null {
  return value instanceof Date || typeof value === 'string' ? toIsoTimestamp(value) : null;
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** user_projects_managed_privacy_check holds every cloud project to managed. */
function asPrivacyMode(_value: unknown): ManagedCloudProject['defaultPrivacyMode'] {
  return 'managed';
}

function asProviderMode(value: unknown): ManagedCloudProject['defaultProviderMode'] {
  return value === 'ManagedNative' ? 'ManagedNative' : 'ManagedGateway';
}

function asAccentColor(value: unknown): ProjectAccentColor | null {
  return typeof value === 'string' && (ACCENT_COLORS as readonly string[]).includes(value)
    ? (value as ProjectAccentColor)
    : null;
}

function asImportSource(value: unknown): ProjectImportSource | null {
  return typeof value === 'string' && (IMPORT_SOURCES as readonly string[]).includes(value)
    ? (value as ProjectImportSource)
    : null;
}

function asAllowedSurfaces(value: unknown): ManagedCloudProject['allowedSurfaces'][number][] {
  if (!Array.isArray(value)) return [...DEFAULT_ALLOWED_SURFACES];
  const filtered = value.filter(
    (s): s is ManagedCloudProject['allowedSurfaces'][number] =>
      typeof s === 'string' && (SURFACES as readonly string[]).includes(s),
  );
  return filtered.length > 0 ? filtered : [...DEFAULT_ALLOWED_SURFACES];
}

function asMetadata(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asChatDefaults(value: unknown): ProjectChatDefaults {
  const stored = asMetadata(value) ?? {};
  const parsed = ProjectChatDefaultsSchema.safeParse({
    codeExecution: stored['codeExecution'],
    research: stored['research'],
    skillName: stored['skillName'],
  });
  return parsed.success ? parsed.data : {};
}

export const DEFAULT_PROJECT_COLOR = '#3b82f6';

/** The route that serves a project source's bytes; `/text` under it serves its preview. */
export function projectKnowledgeFilePath(projectId: string, fileId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/knowledge-files/${encodeURIComponent(fileId)}`;
}

export function mapKnowledgeFileRow(row: Record<string, unknown>): ProjectKnowledgeFile {
  return {
    id: String(row['id'] ?? ''),
    projectId: String(row['project_id'] ?? ''),
    fileName: String(row['file_name'] ?? ''),
    mimeType: String(row['mime_type'] ?? ''),
    byteCount: typeof row['byte_count'] === 'number' ? row['byte_count'] : 0,
    checksumSha256: String(row['checksum_sha256'] ?? ''),
    summary: asString(row['summary']),
    sourceSurface:
      typeof row['source_surface'] === 'string'
        ? (row['source_surface'] as ManagedCloudProject['allowedSurfaces'][number])
        : 'web',
    addedByUserId: asString(row['added_by_user_id']),
    addedAt: asTimestamp(row['added_at']) ?? '',
    retentionExpiresAt: asTimestamp(row['retention_expires_at']),
    deletedAt: asTimestamp(row['deleted_at']),
    storageUri: String(row['storage_uri'] ?? ''),
  };
}

export function mapProjectRow(row: Record<string, unknown>): MappedProject {
  return {
    id: String(row['id'] ?? ''),
    ownerUserId: String(row['user_id'] ?? ''),
    organizationId: asString(row['organization_id']),
    name: String(row['name'] ?? ''),
    description: asString(row['description']),
    instructions: asString(row['instructions']),
    color: asString(row['color']),
    isArchived: asBool(row['is_archived'], false),
    // Absent before 0135 and for any row the select does not carry it on:
    // default true, which is the pre-0135 behaviour.
    usesGlobalMemory: asBool(row['uses_global_memory'], true),
    usesAccountInstructions: asBool(row['uses_account_instructions'], true),
    usesAccountStyle: asBool(row['uses_account_style'], true),
    metadata: asMetadata(row['metadata']),
    defaultPrivacyMode: asPrivacyMode(row['default_privacy_mode']),
    defaultProviderMode: asProviderMode(row['default_provider_mode']),
    allowedSurfaces: asAllowedSurfaces(row['allowed_surfaces']),
    defaultModelId: asString(row['default_model_id']),
    chatDefaults: asChatDefaults(row['chat_defaults']),
    conversationCount:
      typeof row['conversation_count'] === 'number' ? row['conversation_count'] : 0,
    lastUsedAt: asTimestamp(row['last_used_at']),
    iconEmoji: asString(row['icon_emoji']),
    accentColor: asAccentColor(row['accent_color']),
    importedFrom: asImportSource(row['imported_from']),
    createdAt: asTimestamp(row['created_at']) ?? '',
    updatedAt: asTimestamp(row['updated_at']) ?? '',
    isOrgShared: asBool(row['is_org_shared'], false),
    sharedAccess:
      row['shared_access'] === 'write' ? 'write' : row['shared_access'] === 'read' ? 'read' : null,
    space: row['space_kind'] === HEALTH_SPACE_KIND ? 'health' : null,
  };
}

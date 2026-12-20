import { NextRequest, NextResponse } from 'next/server';

import { buildWorkspaceFeatureGateResponse } from '@/lib/managed-compute-gate';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { readJsonBody } from '@/lib/read-json-body';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import {
  isPluginMarketplaceContentHash,
  ManagedSkillsResponseSchema,
  PLUGIN_UPLOAD_ACKNOWLEDGED_SCAN_FIELD,
} from '@agiworkforce/cloud-contracts';
import { SkillDraftBodySchema } from './skill-draft-schema';
import { parseUploadedSkillDraft, type SkillDraft } from '@agiworkforce/skills';
import { PayloadCeilingExceededError } from '@/lib/payload-ceiling';
import {
  PluginArchiveError,
  readSingleSkillFromArchive,
} from '@/features/plugins/server/directory/archive';
import {
  PLUGIN_UPLOAD_FILE_FIELD,
  SKILL_UPLOAD_NOT_UTF8_MESSAGE,
  SKILL_UPLOAD_UNREADABLE_MESSAGE,
  UPLOAD_NOT_AN_ARCHIVE_MESSAGE,
} from '@/features/plugins/server/directory/constants';
import {
  namesSkillArchive,
  skillArchiveFolder,
  skillUploadFolderMismatchMessage,
} from './skill-upload-rules';
import {
  dedupeByFirstClaimedName,
  findManagedDirectorySkillByName,
  isPluginOwnedSkill,
  getManagedSkillDirectoryForPlugins,
  invalidateManagedSkillCatalogCache,
  managedSkillTitle,
  SkillCatalogUnavailableError,
} from '@/lib/services/skill-catalog-service';
import {
  getSkillInstallOverrides,
  resolveInstalledManagedSkills,
} from '@/lib/services/skill-install-service';
import { readSkillInstallTotals } from '@/features/skills/server/skill-install-totals';
import {
  createUserSkill,
  listUserSkills,
  toUserSkillSummary,
  type UserSkillFileInput,
  type UserSkillUpload,
} from '@/lib/services/user-skill-service';
import {
  requireUserSkillAuthoring,
  userSkillAuthoringEnabled,
} from '@/lib/services/user-skill-authoring';
import { listPermittedPluginIds, resolvePluginUse } from '@/lib/services/workspace-plugin-access';
import { listInstalledDirectorySkills } from '@/features/plugins/server/directory/installed-skills';
import { loadSkillOrigins } from '@/lib/services/skill-origin-service';
import { scanUploadBytes } from '@/lib/security/upload-scan';
import {
  refuseUnsafeArchiveEntries,
  refuseUnsafeWholeUpload,
} from '@/lib/security/upload-scan-whole';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { recordWorkspaceAuditEvent } from '@/lib/workspace-audit';

export const runtime = 'nodejs';

const CATALOG_PARAM = 'catalog';
const CATALOG_ALL = 'all';
const MULTIPART_CONTENT_TYPE = 'multipart/form-data';
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const ZIP_MIME = 'application/zip';
const MARKDOWN_MIME = 'text/markdown';
const MAX_LISTED_REQUIREMENTS = 20;

function isZipArchive(bytes: Uint8Array): boolean {
  return ZIP_MAGIC.every((byte, index) => bytes[index] === byte);
}

interface UploadedSkillDraft {
  draft: SkillDraft;
  upload: UserSkillUpload;
  omittedFiles: string[];
}

async function readUploadedSkillDraft(request: NextRequest): Promise<UploadedSkillDraft> {
  let form: FormData;
  try {
    form = (await request.formData()) as unknown as FormData;
  } catch (error) {
    if (error instanceof PayloadCeilingExceededError) throw error;
    throw createError.validation(SKILL_UPLOAD_UNREADABLE_MESSAGE);
  }
  const file = form.get(PLUGIN_UPLOAD_FILE_FIELD);
  if (!file || typeof file === 'string') {
    throw createError.validation(SKILL_UPLOAD_UNREADABLE_MESSAGE);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileName = 'name' in file && typeof file.name === 'string' ? file.name : undefined;
  const mimeType = isZipArchive(bytes) ? ZIP_MIME : MARKDOWN_MIME;
  await refuseUnsafeWholeUpload(
    await scanUploadBytes(bytes, mimeType, { leadsObject: true, filename: fileName }),
    bytes,
    { fileName: fileName ?? '', mimeType },
  );

  let source: string;
  let folder: string | null = null;
  let files: UserSkillFileInput[] = [];
  let omittedFiles: string[] = [];
  if (isZipArchive(bytes)) {
    try {
      const skill = await readSingleSkillFromArchive(bytes);
      const layout = skillArchiveFolder(skill.archivePath);
      if ('problem' in layout) throw createError.validation(layout.problem);
      folder = layout.folder;
      await refuseUnsafeArchiveEntries([
        { path: skill.archivePath, content: skill.content },
        ...skill.files,
      ]);
      source = skill.content;
      files = skill.files;
      omittedFiles = skill.omittedFiles;
    } catch (error) {
      if (error instanceof PluginArchiveError) throw createError.validation(error.message);
      throw error;
    }
  } else if (namesSkillArchive(fileName)) {
    throw createError.validation(UPLOAD_NOT_AN_ARCHIVE_MESSAGE);
  } else {
    try {
      source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw createError.validation(SKILL_UPLOAD_NOT_UTF8_MESSAGE);
    }
  }

  const parsed = parseUploadedSkillDraft(source);
  if (!parsed.ok) throw createError.validation(parsed.errors.join(' '));
  if (folder !== null && folder !== parsed.draft.name) {
    throw createError.validation(skillUploadFolderMismatchMessage(folder, parsed.draft.name));
  }
  const acknowledgedScans = form
    .getAll(PLUGIN_UPLOAD_ACKNOWLEDGED_SCAN_FIELD)
    .filter((value): value is string => isPluginMarketplaceContentHash(value));
  return { draft: parsed.draft, upload: { files, acknowledgedScans }, omittedFiles };
}

async function handleListSkills(request: NextRequest) {
  const rateLimit = await withRateLimit(request, 'skills-catalog-read');
  if (rateLimit) return rateLimit;
  const { db, userId, organizationId } = await getUserScopedDb(request);
  const wholeCatalog = new URL(request.url).searchParams.get(CATALOG_PARAM) === CATALOG_ALL;
  const pluginUse = await resolvePluginUse(db, { userId, organizationId });
  let skills;
  let overrides: ReadonlyMap<string, boolean> | undefined;
  try {
    const enabledPluginIds = await listPermittedPluginIds(db, pluginUse);
    const directory = await getManagedSkillDirectoryForPlugins(enabledPluginIds);
    if (wholeCatalog) {
      skills = directory;
    } else {
      overrides = await getSkillInstallOverrides(db, userId);
      skills = await resolveInstalledManagedSkills(db, userId, directory, overrides);
    }
  } catch (error) {
    if (error instanceof SkillCatalogUnavailableError) {
      throw createError.internal('Failed to load skills');
    }
    throw error;
  }
  const canAuthorSkills = userSkillAuthoringEnabled();
  const userSkills = canAuthorSkills ? await listUserSkills(db, userId) : [];
  const directorySkills = await listInstalledDirectorySkills(db, pluginUse);
  const listed = dedupeByFirstClaimedName([...skills, ...directorySkills]);
  const fromDirectory = new Set(directorySkills.map((skill) => skill.name));
  // Why each Skill is listed, so a coding surface can leave out the ones the
  // catalog includes for everyone and the account never chose.
  const installedByOf = (skill: (typeof listed)[number]) =>
    isPluginOwnedSkill(skill)
      ? ('plugin' as const)
      : fromDirectory.has(skill.name) || overrides?.get(skill.name) === true
        ? ('user' as const)
        : ('default' as const);
  const originOf = await loadSkillOrigins(db, userId, listed);
  const installTotals = await readSkillInstallTotals(
    db,
    listed.map((s) => s.name),
  );
  let body;
  try {
    body = ManagedSkillsResponseSchema.parse({
      skills: dedupeByFirstClaimedName([
        ...listed.map((s) => ({
          origin: originOf(s),
          installedBy: installedByOf(s),
          name: s.name,
          ...(managedSkillTitle(s) ? { title: managedSkillTitle(s) } : {}),
          description: s.description,
          source: s.source,
          lifecycle: s.frontmatter['draft'] === true ? 'draft' : 'included',
          downloadable: s.source === 'bundled' && s.frontmatter['draft'] !== true,
          ...(installTotals.has(s.name) ? { installs: installTotals.get(s.name) } : {}),
          ...(s.treeHash === undefined ? {} : { treeHash: s.treeHash }),
          // Straight from the bundle's frontmatter. Omitted when the skill has
          // none, so the column can say "unknown" instead of showing a version
          // this route made up.
          ...(typeof s.frontmatter['version'] === 'string' && s.frontmatter['version'].trim()
            ? { version: s.frontmatter['version'].trim() }
            : {}),
          ...(s.metadata.requires?.tools?.length
            ? { requiredTools: s.metadata.requires.tools }
            : {}),
          ...(s.metadata.requires?.mcp?.length
            ? { requiredConnectors: s.metadata.requires.mcp.slice(0, MAX_LISTED_REQUIREMENTS) }
            : {}),
        })),
        ...userSkills.map((skill) => ({ ...skill, installedBy: 'user' as const })),
      ]),
    });
  } catch (error) {
    invalidateManagedSkillCatalogCache();
    throw error;
  }
  return NextResponse.json({ ...body, canAuthorSkills });
}

async function handleCreateSkill(request: NextRequest) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimit = await withRateLimit(request, 'chat-conversation');
  if (rateLimit) return rateLimit;
  requireUserSkillAuthoring();

  const { db, userId } = await getUserScopedDb(request);
  const featureGate = await buildWorkspaceFeatureGateResponse(
    userId,
    request,
    'skills',
    authenticatedRequestSurface(request),
  );
  if (featureGate) return featureGate;
  const uploaded = (request.headers.get('content-type') ?? '').includes(MULTIPART_CONTENT_TYPE);

  let draft: SkillDraft;
  let upload: UploadedSkillDraft | null = null;
  if (uploaded) {
    upload = await readUploadedSkillDraft(request);
    draft = upload.draft;
  } else {
    const parsed = SkillDraftBodySchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw createError.validation('Invalid skill draft', parsed.error.issues);
    }
    draft = parsed.data;
  }

  const existingManaged = await findManagedDirectorySkillByName(draft.name);
  if (existingManaged) {
    throw createError.conflict(`"${draft.name}" is already a built-in skill name.`);
  }

  const created = await createUserSkill(db, userId, draft, upload?.upload);
  await recordWorkspaceAuditEvent(db, request, {
    userId,
    eventType: 'skill_installed',
    detail: {
      resourceType: 'skill',
      resourceId: draft.name,
      source: uploaded ? 'uploaded' : 'authored',
    },
  });
  return NextResponse.json(
    {
      skill: toUserSkillSummary(created),
      ...(upload && upload.omittedFiles.length > 0 ? { omittedFiles: upload.omittedFiles } : {}),
    },
    { status: 201 },
  );
}

export const GET = withCorsRoute(withAdmittedRateLimitHeaders(withErrorHandler(handleListSkills)));
export const POST = withCorsRoute(withErrorHandler(handleCreateSkill));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}

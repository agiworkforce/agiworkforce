import { z } from 'zod';

// The shape a managed skill summary is written against. A host that meets a
// higher one refuses the manifest rather than running half of it.
export const MANAGED_SKILL_SCHEMA_VERSION = 1;
export const MANAGED_SKILL_MIN_SCHEMA_VERSION = 1;

export const MANAGED_SKILL_SOURCES = [
  'bundled',
  'managed-local',
  'personal',
  'project',
  'workspace',
  'extra',
] as const;

export const MANAGED_SKILL_LIFECYCLES = ['included', 'draft'] as const;
export const MANAGED_OFFICE_FILE_TOOL_NAME = 'create_office_file';

export const CHAT_OUTPUT_FORMATS = ['docx', 'pptx', 'xlsx'] as const;
export type ChatOutputFormat = (typeof CHAT_OUTPUT_FORMATS)[number];
export const CHAT_OUTPUT_FORMAT_LABEL: Readonly<Record<ChatOutputFormat, string>> = {
  docx: 'Document',
  pptx: 'Presentation',
  xlsx: 'Spreadsheet',
};

export const ManagedSkillSourceSchema = z.enum(MANAGED_SKILL_SOURCES);
export const ManagedSkillLifecycleSchema = z.enum(MANAGED_SKILL_LIFECYCLES);

export const MANAGED_SKILL_ORIGIN_KINDS = [
  'personal',
  'catalog',
  'repository',
  'upload',
  'authored',
  'workspace',
] as const;

/**
 * Why a Skill is in an account's list: `default` when the catalog includes it
 * for everyone and the account never chose it, `user` when the account
 * installed or wrote it, `plugin` when a plugin the account enabled brings it.
 * A coding surface syncs the chosen ones only; the web lists all three.
 */
export const MANAGED_SKILL_INSTALL_REASONS = ['default', 'user', 'plugin'] as const;
export const ManagedSkillInstalledBySchema = z.enum(MANAGED_SKILL_INSTALL_REASONS);
export type ManagedSkillInstalledBy = z.infer<typeof ManagedSkillInstalledBySchema>;

export const ManagedSkillOriginSchema = z.object({
  kind: z.enum(MANAGED_SKILL_ORIGIN_KINDS),
  pluginId: z.string().trim().min(1).max(200).optional(),
  pluginName: z.string().trim().min(1).max(200).optional(),
  marketplace: z.string().trim().min(1).max(200).optional(),
  addedAt: z.string().trim().min(1).max(40).optional(),
});

export const MANAGED_SKILL_TITLE_MAX_CHARS = 200;
export const ManagedSkillTitleSchema = z.string().trim().min(1).max(MANAGED_SKILL_TITLE_MAX_CHARS);

export const ManagedSkillSummarySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    title: ManagedSkillTitleSchema.optional(),
    description: z.string().trim(),
    source: ManagedSkillSourceSchema,
    lifecycle: ManagedSkillLifecycleSchema,
    downloadable: z.boolean(),
    /**
     * Version from the bundle's own SKILL.md frontmatter. Optional because a
     * skill without one must render as unknown rather than as a number this
     * layer invented.
     */
    version: z.string().trim().max(40).optional(),
    /**
     * True only for a skill this account authored through the web editor.
     * Absent (not false) for every other surface, so a consumer that never
     * heard of editing renders exactly as before.
     */
    editable: z.boolean().optional(),
    requiredTools: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    requiredConnectors: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    origin: ManagedSkillOriginSchema.optional().catch(undefined),
    /** Absent from servers older than this field; a consumer treats that as `user`. */
    installedBy: ManagedSkillInstalledBySchema.optional().catch(undefined),
    /**
     * Accounts that installed this skill, measured from install records.
     * Absent when none did, so a consumer never renders a zero or a guess.
     */
    installs: z.number().int().positive().optional().catch(undefined),
    updatedAt: z.string().trim().min(1).max(40).optional().catch(undefined),
    /**
     * Hash of the whole skill package, so a client that already holds this
     * exact package can keep it instead of downloading it again.
     */
    treeHash: z.string().trim().min(1).max(200).optional().catch(undefined),
  })
  .superRefine((skill, context) => {
    if (skill.downloadable && (skill.source !== 'bundled' || skill.lifecycle !== 'included')) {
      context.addIssue({
        code: 'custom',
        path: ['downloadable'],
        message: 'Only included bundled Skills may be downloaded',
      });
    }
  });

export const ManagedSkillsResponseSchema = z.object({
  skills: z.array(ManagedSkillSummarySchema),
});

export const ManagedSkillFilePreviewResponseSchema = z.object({
  file: z.object({
    path: z.string().min(1),
    size: z.number().int().nonnegative(),
    content: z.string(),
  }),
});

export type ManagedSkillSource = z.infer<typeof ManagedSkillSourceSchema>;
export type ManagedSkillLifecycle = z.infer<typeof ManagedSkillLifecycleSchema>;
export type ManagedSkillOrigin = z.infer<typeof ManagedSkillOriginSchema>;
export type ManagedSkillSummary = z.infer<typeof ManagedSkillSummarySchema>;
export type ManagedSkillsResponse = z.infer<typeof ManagedSkillsResponseSchema>;
export type ManagedSkillFilePreviewResponse = z.infer<typeof ManagedSkillFilePreviewResponseSchema>;

export function parseManagedSkillsResponse(data: unknown): ManagedSkillsResponse {
  return ManagedSkillsResponseSchema.parse(data);
}

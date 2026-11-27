/**
 * @agiworkforce/skills
 *
 * Skill loader for AGI Workforce, reads markdown + YAML-frontmatter skill
 * files and resolves precedence across multiple layers.
 *
 * Skill format (one file per skill, OpenClaw-compatible):
 *
 * ```markdown
 * ---
 * name: diffs
 * description: Use the diffs tool to produce real, shareable diffs.
 * ---
 *
 * When you need to show edits as a real diff, prefer the `diffs` tool...
 * ```
 *
 * Precedence (highest wins): extra > workspace > project > personal > managed-local > bundled.
 *
 * Pure: no plugin runtime, no global state. Runs in Node (uses `node:fs`).
 *
 * @packageDocumentation
 */

export type { Skill, SkillLayer, SkillMetadata, SkillSource } from './types';
export {
  filterSkillsForProductAudience,
  parseSkillAudienceManifest,
  skillAudience,
  skillManifestId,
  DEVELOPER_SKILL_AUDIENCE,
  PRODUCT_SKILL_AUDIENCE,
  SKILL_AUDIENCES,
  SKILL_MANIFEST_FILE_NAME,
} from './audience';
export type { SkillAudience, SkillAudienceManifest } from './audience';
export { parseFrontmatter } from './frontmatter';
export type { ParsedFrontmatter } from './frontmatter';
export {
  computeSkillTreeHash,
  hashSkillContent,
  readSkillVersion,
  SKILL_CONTENT_HASH_PREFIX,
  SKILL_HASH_ALGORITHM,
  SKILL_TREE_HASH_PREFIX,
} from './integrity';
export { loadSkillsFromDir, loadSkillsFromLayers, readSkillMetadata } from './loader';
export { mergeSkills } from './merge';
export {
  createSkillToolDefinition,
  describeSkillUnavailability,
  executeSkillTool,
  executeSkillToolWithFiles,
  formatAutoLoadedSkill,
  formatSkillIndex,
  formatSkillsForToolPrompt,
  skillAlreadyLoadedResult,
  skillBodyOpening,
  skillCatalogEntryLength,
  skillIndexDescription,
  skillIndexLine,
  DEFAULT_SKILL_TOOL_MAX_OUTPUT_BYTES,
  SKILL_INDEX_CHARACTER_BUDGET,
  SKILL_INDEX_DESCRIPTION_MAX_CHARS,
  SKILL_FILE_INVENTORY_LIMIT,
  SKILL_TOOL_NAME,
} from './tool';
export type {
  FormatSkillsForToolPromptOptions,
  SkillFileBytesOutcome,
  SkillFileInventoryEntry,
  SkillFileReadOutcome,
  SkillRequirementKind,
  SkillToolDefinition,
  SkillToolFileAccess,
  SkillToolResult,
  SkillToolResultCode,
  SkillToolRuntimeContext,
  SkillUnavailability,
  SkillWithFileAccess,
} from './tool';
export {
  matchSkillsForPrompt,
  DEFAULT_SKILL_RELEVANCE_LIMIT,
  DEFAULT_SKILL_RELEVANCE_MINIMUM_SCORE,
} from './relevance';
export type { MatchSkillsForPromptOptions, SkillRelevanceMatch } from './relevance';
export {
  buildSkillMarkdown,
  parseSkillDraftFromMarkdown,
  parseUploadedSkillDraft,
  unexpectedSkillFrontmatterKeys,
  unexpectedSkillFrontmatterKeysMessage,
  validateSkillDraft,
  SKILL_UPLOAD_STANDARD_FRONTMATTER_KEYS,
  SKILL_UPLOAD_BUNDLED_FRONTMATTER_KEYS,
  SKILL_DRAFT_NAME_PATTERN,
  SKILL_DRAFT_NAME_MAX_LENGTH,
  SKILL_DRAFT_DESCRIPTION_MAX_LENGTH,
  SKILL_DRAFT_BODY_MAX_LENGTH,
} from './validation';
export type { SkillDraft, SkillDraftParseResult, SkillDraftValidationResult } from './validation';

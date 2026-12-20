/**
 * Where a skill came from. `mcp` is a skill a connected MCP server publishes
 * (Skills over MCP): untrusted, tagged with its server, and never allowed to
 * shadow a skill from any other origin.
 */
export type SkillSource =
  'bundled' | 'managed-local' | 'personal' | 'project' | 'workspace' | 'extra' | 'mcp';

export interface SkillMetadata {
  always?: boolean;
  skillKey?: string;
  primaryEnv?: string;
  emoji?: string;
  homepage?: string;
  os?: string[];
  /**
   * File formats this skill builds, lower case without the dot, such as
   * `pptx`. A turn that creates one of these formats loads the skill before
   * the model's first call instead of waiting for it to ask.
   */
  formats?: string[];
  requires?: {
    bins?: string[];
    anyBins?: string[];
    tools?: string[];
    env?: string[];
    config?: string[];
    mcp?: string[];
  };
}

export interface Skill {
  name: string;
  description: string;
  body: string;
  version?: string;
  contentHash: string;
  treeHash?: string;
  filePath: string;
  source: SkillSource;
  metadata: SkillMetadata;
  frontmatter: Record<string, unknown>;
}

export interface SkillLayer {
  rootDir: string;
  source: SkillSource;
}

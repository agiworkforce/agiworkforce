import {
  EXPLICIT_ARTIFACT_MARKERS,
  extractArtifactTitle,
  extractCodeBlocks,
  isExplicitlyRenderableArtifact,
} from '@agiworkforce/artifacts';
import {
  SKILL_INDEX_CHARACTER_BUDGET,
  SKILL_INDEX_DESCRIPTION_MAX_CHARS,
  type Skill,
} from '@agiworkforce/skills';
import { beforeAll, describe, expect, it } from 'vitest';

import {
  getManagedSkillCatalog,
  invalidateManagedSkillCatalogCache,
} from '@/lib/services/skill-catalog-service';

import { selectSkillIndex } from './skill-offer';

const ARTIFACT_DESIGN_SKILL = 'artifact-design';
const MARKER_LINE = /^- Put the artifact marker[^\n]*$/m;
const INLINE_CODE = /`([^`]+)`/g;

let catalog: Skill[];
let artifactDesign: Skill;

beforeAll(async () => {
  invalidateManagedSkillCatalogCache();
  catalog = await getManagedSkillCatalog();
  const found = catalog.find((skill) => skill.name === ARTIFACT_DESIGN_SKILL);
  if (!found) throw new Error(`${ARTIFACT_DESIGN_SKILL} is not in the product skill catalog`);
  artifactDesign = found;
});

describe('product skill index', () => {
  it('lists every product skill inside the index budget', () => {
    const index = selectSkillIndex(catalog);
    expect(index.listed.map((skill) => skill.name).sort()).toEqual(
      catalog.map((skill) => skill.name).sort(),
    );
    expect(index.text).not.toContain('action=list to see all');
    const lines = index.text.split('\n').filter((line) => line.startsWith('- '));
    expect(lines.reduce((sum, line) => sum + line.length + 1, 0)).toBeLessThanOrEqual(
      SKILL_INDEX_CHARACTER_BUDGET,
    );
  });

  it('gives artifact-design a trigger line for the apps, games and pages it is for', () => {
    const line = selectSkillIndex(catalog)
      .text.split('\n')
      .find((entry) => entry.startsWith(`- ${ARTIFACT_DESIGN_SKILL}: `));
    expect(line).toBeDefined();
    const description = line!.slice(`- ${ARTIFACT_DESIGN_SKILL}: `.length);
    expect(description.length).toBeLessThanOrEqual(SKILL_INDEX_DESCRIPTION_MAX_CHARS);
    for (const trigger of ['app', 'game', 'page', 'calculator']) {
      expect(description).toContain(trigger);
    }
  });
});

describe('artifact-design skill content', () => {
  it('names only markers the artifact derivation accepts', () => {
    const line = MARKER_LINE.exec(artifactDesign.body)?.[0];
    expect(line).toBeDefined();
    const named = [...(line ?? '').matchAll(INLINE_CODE)].map((match) => match[1]);
    expect(named.length).toBeGreaterThan(0);
    for (const marker of named) {
      expect(EXPLICIT_ARTIFACT_MARKERS).toContain(marker);
    }
  });

  it('produces blocks the explicit derivation policy renders when followed as written', () => {
    const html = [
      '```html',
      '<!-- @artifact -->',
      '<!doctype html><html><head><title>Desk Calculator</title></head><body></body></html>',
      '```',
    ].join('\n');
    const jsx = [
      '```jsx',
      '// @artifact',
      '// @title: Desk Calculator',
      'function App() { return <main />; }',
      '```',
    ].join('\n');

    for (const source of [html, jsx]) {
      const [block] = extractCodeBlocks(source);
      expect(block).toBeDefined();
      expect(isExplicitlyRenderableArtifact(block!.language, block!.content)).toBe(true);
      expect(extractArtifactTitle(block!.content)).toBe('Desk Calculator');
    }
  });
});

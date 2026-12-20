import { describe, expect, it } from 'vitest';
import type { SkillSummary } from '@agiworkforce/types/protocol';
import { oneLine, projectSkillSuggestions } from '../features/sidebar-webview/startSuggestions';

function skill(
  name: string,
  scope: SkillSummary['scope'],
  extra: Partial<SkillSummary> = {},
): SkillSummary {
  return {
    name,
    description: `Use ${name}.`,
    scope,
    path: `/skills/${name}/SKILL.md`,
    enabled: true,
    consented: true,
    requiredTools: [],
    requiredEnvVars: [],
    missingTools: [],
    missingEnvVars: [],
    ...extra,
  };
}

describe('projectSkillSuggestions', () => {
  it('offers only the skills this repository supplies', () => {
    const shown = projectSkillSuggestions([
      skill('ab-testing', 'user'),
      skill('ads', 'plugin'),
      skill('release-notes', 'project'),
    ]);

    expect(shown.map((entry) => entry.name)).toEqual(['release-notes']);
  });

  it('leaves out a project skill the user turned off or has not allowed', () => {
    expect(
      projectSkillSuggestions([
        skill('off', 'project', { enabled: false }),
        skill('unconsented', 'project', { consented: false }),
      ]),
    ).toEqual([]);
  });
});

describe('oneLine', () => {
  it('keeps the first sentence of a description written for the model', () => {
    expect(
      oneLine(
        'When the user wants to plan an A/B test, use this skill. Also use it for experiments.',
        100,
      ),
    ).toBe('When the user wants to plan an A/B test, use this skill.');
  });

  it('cuts a sentence that is still too long', () => {
    const shown = oneLine(
      'Write a changelog entry that summarises every user visible change in the release',
      40,
    );

    expect(shown.length).toBeLessThanOrEqual(40);
    expect(shown.endsWith('…')).toBe(true);
  });

  it('keeps a short description as it is', () => {
    expect(oneLine('Review a change')).toBe('Review a change');
  });
});

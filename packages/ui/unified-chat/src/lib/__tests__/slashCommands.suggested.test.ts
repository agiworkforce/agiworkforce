import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUGGESTED_SLASH_SKILL_LIMIT, SUGGESTED_SLASH_SKILL_NAMES } from '../slashCommands';

interface LockedSkill {
  audience?: string;
}

function findSkillsLock(): string {
  let directory = process.cwd();
  while (!existsSync(join(directory, 'skills-lock.json'))) {
    const parent = dirname(directory);
    if (parent === directory)
      throw new Error('skills-lock.json not found above the working folder');
    directory = parent;
  }
  return join(directory, 'skills-lock.json');
}

const lock = JSON.parse(readFileSync(findSkillsLock(), 'utf8')) as {
  skills: Record<string, LockedSkill>;
};

describe('SUGGESTED_SLASH_SKILL_NAMES', () => {
  it('lists more names than it shows, so an ineligible skill never empties a row', () => {
    expect(SUGGESTED_SLASH_SKILL_NAMES.length).toBeGreaterThan(SUGGESTED_SLASH_SKILL_LIMIT);
  });

  it('lists each name once', () => {
    expect(new Set(SUGGESTED_SLASH_SKILL_NAMES).size).toBe(SUGGESTED_SLASH_SKILL_NAMES.length);
  });

  it.each(SUGGESTED_SLASH_SKILL_NAMES)('%s is a product skill in skills-lock.json', (name) => {
    expect(lock.skills[name]?.audience).toBe('product');
  });
});

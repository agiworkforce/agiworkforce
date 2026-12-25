import 'server-only';

import { getManagedSkillDirectory } from '@/lib/services/skill-catalog-service';
import { publicSkillSummary } from '../lib/public-skill-summary';

/** What each skill says it does, by the name a pack declares it with. Empty when the skills cannot be read. */
export async function loadSkillFirstWords(): Promise<ReadonlyMap<string, string>> {
  try {
    const skills = await getManagedSkillDirectory();
    return new Map(skills.map((skill) => [skill.name, publicSkillSummary(skill.description)]));
  } catch {
    return new Map();
  }
}

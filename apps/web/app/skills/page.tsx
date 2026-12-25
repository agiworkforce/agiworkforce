import { Suspense } from 'react';

import { SettingsModalRedirect } from '@/features/settings/components/SettingsModalRedirect';
import { buildMetadata } from '@/lib/seo/metadata';
import { getRequestIdentity } from '@/lib/server/identity';
import { getManagedSkillCatalog, managedSkillTitle } from '@/lib/services/skill-catalog-service';
import { reportUnreadableIdentity } from '@/lib/server/unreadable-identity';
import { skillCard } from '@/features/skills/lib/public-skill-summary';
import { SignedOutSkills, type PublicSkill } from './SignedOutSkills';

export const metadata = buildMetadata({
  title: 'AI skills: reusable instructions for a task',
  description:
    'Skills are saved instructions the assistant loads when a task needs them, such as a house style or a review checklist. See the built-in ones and how to add your own.',
  path: '/skills',
});

export const dynamic = 'force-dynamic';

async function isSignedIn(): Promise<boolean> {
  try {
    return (await getRequestIdentity()).isSignedIn;
  } catch (error) {
    reportUnreadableIdentity(error, '/skills');
    return false;
  }
}

async function loadPublicSkills(): Promise<PublicSkill[] | null> {
  try {
    const catalog = await getManagedSkillCatalog();
    return catalog
      .map((skill) => {
        const card = skillCard({
          name: skill.name,
          title: managedSkillTitle(skill),
          description: skill.description,
        });
        return { name: card.title, description: card.summary };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return null;
  }
}

export default async function SkillsPage() {
  if (await isSignedIn()) {
    return (
      <Suspense>
        <SettingsModalRedirect section="skills" />
      </Suspense>
    );
  }

  return <SignedOutSkills skills={await loadPublicSkills()} />;
}

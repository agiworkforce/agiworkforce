import {
  CREATE_ACCOUNT_LABEL,
  webEntryHref,
  webSignInHref,
} from '@/features/marketing/components/system/nav';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { SkillsDesk, type PublicSkill } from '@/features/site/library/SkillsDesk';
import styles from '@/features/site/library/skills.module.css';

export type { PublicSkill };

const SKILLS_PATH = '/skills';
const LISTED_SKILLS_LEDE =
  'Every account starts with the built-in skills below; signing in lets you turn them on or off, install more and write your own.';
const UNLISTED_SKILLS_LEDE =
  'Signing in lets you turn built-in skills on or off, install more and write your own.';

export function SignedOutSkills({ skills }: { skills: readonly PublicSkill[] | null }) {
  const listed = skills !== null && skills.length > 0;

  const words = (
    <div className={styles['words']}>
      <h1 className="s-hero" id="agi-signed-out-title">
        Skills live in your workspace
      </h1>
      <p className="s-lead">
        A skill is a reusable instruction set the assistant loads on demand: a house style, a review
        checklist, a domain glossary. {listed ? LISTED_SKILLS_LEDE : UNLISTED_SKILLS_LEDE}
      </p>
      <div className="s-actions">
        <Action href={webSignInHref(SKILLS_PATH)}>Sign in to use skills</Action>
        <Action href={webEntryHref(SKILLS_PATH)} kind="line">
          {CREATE_ACCOUNT_LABEL}
        </Action>
        <Action href="/plugins" kind="text">
          What plugins can do
        </Action>
      </div>
    </div>
  );
  const title = (
    <h2 className="s-h2" id="agi-skills-directory-title">
      Built-in skills.
    </h2>
  );

  return (
    <SitePage>
      {listed ? (
        <SkillsDesk skills={skills} title={title}>
          {words}
        </SkillsDesk>
      ) : (
        <>
          <section className={`s-wrap ${styles['head']}`} aria-labelledby="agi-signed-out-title">
            {words}
          </section>
          <section
            id="skills-directory"
            className={`s-wrap ${styles['shelf']}`}
            aria-labelledby="agi-skills-directory-title"
          >
            {title}
            <p role="status">
              {skills === null
                ? 'The skill catalogue is temporarily unreachable. Reload in a moment.'
                : 'No built-in skills are published right now.'}
            </p>
          </section>
        </>
      )}
    </SitePage>
  );
}

import { ArrowUp, Plus } from 'lucide-react';
import { buildMetadata } from '@/lib/seo/metadata';
import { RELEASES } from '@/lib/changelog-entries';
import { contactMailto } from '@/lib/legal-constants';
import { Action } from '@/features/site/components/Action';
import { Box } from '@/features/site/components/Box';
import { SitePage } from '@/features/site/components/SitePage';
import { TellUs } from '@/features/site/company/TellUs';
import styles from '@/features/site/company/careers.module.css';

export const metadata = buildMetadata({
  title: 'Careers',
  description:
    'AGI Automation LLC is a small, founder-led company with no open roles right now. How to get in touch if you would like to work here later.',
  path: '/careers',
});

const CAREERS_SUBJECT = 'Careers';
const LATEST_RELEASES = RELEASES.slice(0, 4);

const POSTING = [
  { label: 'Open roles', value: '0' },
  { label: 'Structure', value: 'founder-led' },
  { label: 'Ownership', value: 'independent and privately held' },
] as const;

export default function CareersPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-careers-title">
        <div className={styles['head']}>
          <h1 className="s-hero" id="agi-careers-title">
            Founder-led, no open roles.
          </h1>
          <div className={styles['lead']}>
            <p className="s-lead">
              AGI Automation LLC is small and intentional. We do not have open roles right now. If
              that changes, we will list them here.
            </p>
            <div className="s-actions">
              <a className="s-btn" href={contactMailto(CAREERS_SUBJECT)}>
                Email us about working here
              </a>
              <Action href="/release-notes" kind="line">
                Follow the release notes
              </Action>
            </div>
          </div>
        </div>
        <dl className={styles['posting']}>
          {POSTING.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section
        id="meanwhile"
        className={`s-wrap ${styles['meanwhile']}`}
        aria-labelledby="agi-careers-meanwhile-title"
      >
        <h2 className="s-h1" id="agi-careers-meanwhile-title">
          Three ways onto our radar.
        </h2>
        <div className={`s-boxes ${styles['ways']}`}>
          <TellUs
            subject={CAREERS_SUBJECT}
            name="Stay in touch"
            words="Email us and tell us what you're building. This is an open contact channel with no promised response time."
          />
          <Box
            name="Use the product"
            href="/get-started"
            words="The best way to get on our radar is to build something with AGI: agents, MCP connectors, downstream tooling."
            className={styles['use']}
            whole
          >
            <div className={styles['composer']}>
              <p>Build an MCP server that reads our release calendar.</p>
              <div>
                <Plus />
                <span>Auto</span>
                <i>
                  <ArrowUp />
                </i>
              </div>
            </div>
          </Box>
          <Box
            name="Follow the release notes"
            href="/release-notes"
            words="A dated archive of what shipped, the clearest signal of where the product is going."
            className={styles['follow']}
          >
            <ul className={styles['releases']}>
              {LATEST_RELEASES.map((release) => (
                <li key={release.date}>
                  <time>{release.date}</time>
                  <span>{release.headline}</span>
                </li>
              ))}
            </ul>
          </Box>
        </div>
      </section>
    </SitePage>
  );
}

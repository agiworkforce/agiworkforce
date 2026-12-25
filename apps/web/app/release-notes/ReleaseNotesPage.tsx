import { Plus } from 'lucide-react';
import { PageAnchor, PageLink } from '@shared/components/layout/EmbeddedPage';

import { SitePage } from '@/features/site/components/SitePage';
import { ReleaseLog } from '@/features/site/company/ReleaseLog';
import { byMonth } from '@/features/site/company/release-lines';
import styles from '@/features/site/company/release-notes.module.css';
import { releasePath } from '@/lib/changelog-entries';
import {
  POLICY_PUBLICATION_FLOOR,
  changeStanding,
  policyChangeTitle,
  policyChanges,
} from '@/lib/legal/policy-archive';
import { DOC_MATURITIES, type DocMaturity } from '@/lib/support/doc-metadata';

import { ATOM_MEDIA_TYPE, CHANGELOG_FEED_PATH } from './changelog-feed';
import { EmbeddedVariant } from './EmbeddedVariant';
import {
  FORTHCOMING,
  RELEASE_NOTES,
  releaseStateLine,
  releasedNoteCount,
} from './release-notes-data';
import { RelativeDate } from '@shared/components/RelativeDate';

const MATURITY_FACT_LABELS: Readonly<Record<DocMaturity, string>> = {
  ga: 'Generally available',
  beta: 'In beta',
  alpha: 'In alpha',
};
type Notes = readonly (typeof RELEASE_NOTES)[number][];

function maturityFacts(notes: Notes): string[] {
  return DOC_MATURITIES.flatMap((maturity) => {
    const count = releasedNoteCount(maturity, notes);
    return count > 0 ? [`${MATURITY_FACT_LABELS[maturity]}: ${count}`] : [];
  });
}
const HAS_FORTHCOMING = FORTHCOMING.length > 0;

function heroFacts(notes: Notes): string[] {
  return [
    `Dated releases: ${notes.length}`,
    ...maturityFacts(notes),
    ...(HAS_FORTHCOMING ? [`Forthcoming: ${FORTHCOMING.length}`] : []),
  ];
}

const SHOWN_IN_APP = RELEASE_NOTES.filter((note) => !note.billing);

const LEDE = [
  'Every release states which surfaces it reached and whether it is generally available, in beta or alpha. Work on a surface with no published release is marked not yet released.',
  ...(HAS_FORTHCOMING
    ? [
        'Forthcoming items are listed separately with their target, which stays to be announced until a date is set.',
      ]
    : []),
].join(' ');

const POLICY_MONTHS = byMonth(policyChanges());

function LogOf({ notes, name }: { notes: Notes; name: string }) {
  return (
    <ReleaseLog
      name={name}
      entries={notes.map((note) => ({
        ...note,
        href: releasePath(note),
        state: releaseStateLine(note),
      }))}
    />
  );
}

function Facts({ facts }: { facts: readonly string[] }) {
  return (
    <ul className="s-chips" aria-label="In this record">
      {facts.map((fact) => (
        <li key={fact} className="s-chip" data-raised="">
          {fact}
        </li>
      ))}
    </ul>
  );
}

export function ReleaseNotesPage({ titleId }: { titleId: string }) {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby={titleId}>
        <h1 className="s-hero" id={titleId}>
          What shipped, and when.
        </h1>
        <div className={styles['lead']}>
          <p className="s-lead">
            {LEDE}{' '}
            <PageAnchor
              href={CHANGELOG_FEED_PATH}
              rel="alternate"
              type={ATOM_MEDIA_TYPE}
              className="s-link"
            >
              Subscribe with the Atom feed
            </PageAnchor>
            .
          </p>
          <EmbeddedVariant
            standard={<Facts facts={heroFacts(RELEASE_NOTES)} />}
            embedded={<Facts facts={heroFacts(SHOWN_IN_APP)} />}
          />
        </div>
      </section>

      <section
        id="releases"
        className={`s-wrap ${styles['releases']}`}
        aria-labelledby="agi-release-notes-releases-title"
      >
        <h2 className="s-h1" id="agi-release-notes-releases-title">
          Releases, newest first.
        </h2>
        <EmbeddedVariant
          standard={<LogOf notes={RELEASE_NOTES} name="log" />}
          embedded={<LogOf notes={SHOWN_IN_APP} name="log" />}
        />
      </section>

      {HAS_FORTHCOMING ? (
        <section
          id="forthcoming"
          className="s-mist"
          aria-labelledby="agi-release-notes-forthcoming-title"
        >
          <div className={`s-wrap ${styles['forthcoming']}`}>
            <h2 className="s-h1" id="agi-release-notes-forthcoming-title">
              Forthcoming.
            </h2>
            <ul aria-label="Forthcoming" className="s-plain">
              {FORTHCOMING.map((row) => (
                <li key={row.item}>
                  <strong>{row.item}</strong>
                  <span>{`${row.detail} Target: ${row.target}.`}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section
        id="policy-changes"
        className={`s-wrap ${styles['policies']}`}
        aria-labelledby="agi-release-notes-policy-title"
      >
        <div className={styles['policyWords']}>
          <h2 className="s-h2" id="agi-release-notes-policy-title">
            Policy changes, newest first.
          </h2>
          <p>
            We began keeping dated version histories for our policies on 21 September 2026. Every
            revision after that day that moves a policy&rsquo;s date is listed here with the date
            and what changed, and so is the first version of every policy introduced after that day,
            and so are that day&rsquo;s revisions of the privacy policy, the mobile app&rsquo;s
            terms and privacy policy, the subprocessor list and the trust posture. A correction that
            leaves a policy&rsquo;s date unchanged is not listed. The subprocessor list is one of
            these policies, so a subprocessor added or replaced since 21 September 2026 is listed
            here with the date the list changed. The Atom feed carries these and the releases above.
          </p>
          <p>
            A policy&rsquo;s date is the day its text was settled, not the day it was published on
            this site, which can be later. On {POLICY_PUBLICATION_FLOOR.label} this site was still
            serving versions dated before 21 September 2026, so no version listed here with a date
            before {POLICY_PUBLICATION_FLOOR.label} had been published on this site before that day.
            The window to object to a new subprocessor, set in{' '}
            <PageLink href="/dpa#s-05" className="s-link">
              section 05 of our data processing addendum
            </PageLink>
            , runs from the day the change is first published on{' '}
            <PageLink href="/subprocessors" className="s-link">
              /subprocessors
            </PageLink>
            , not from the date listed here.
          </p>
        </div>
        <div>
          {POLICY_MONTHS.map((month, index) => (
            <details key={month.key} className={styles['policyMonth']} open={index === 0}>
              <summary>
                <h3 id={`policy-${month.key}`}>{month.name}</h3>
                <span>
                  {month.entries.length} {month.entries.length === 1 ? 'change' : 'changes'}
                </span>
                <Plus aria-hidden="true" strokeWidth={1.5} />
              </summary>
              <ul className={styles['policyList']} aria-labelledby={`policy-${month.key}`}>
                {month.entries.map((change) => {
                  const standing = changeStanding(change);
                  return (
                    <li key={`${change.date} ${change.href} ${change.summary}`}>
                      <span className={styles['date']}>
                        <RelativeDate date={change.date} />
                      </span>
                      <div>
                        <PageLink
                          href={change.href}
                          aria-label={`${policyChangeTitle(change)} ${change.date}`}
                        >
                          <strong>{policyChangeTitle(change)}</strong>
                        </PageLink>
                        <p>{change.summary}</p>
                        {standing ? <p className={styles['standing']}>{standing}</p> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
        </div>
      </section>
    </SitePage>
  );
}

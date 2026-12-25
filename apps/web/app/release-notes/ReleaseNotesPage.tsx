import { PageAnchor, PageLink } from '@shared/components/layout/EmbeddedPage';

import { Header } from '@shared/components/layout/Header';
import { releasePath } from '@/lib/changelog-entries';
import {
  POLICY_PUBLICATION_FLOOR,
  changeStanding,
  policyChangeTitle,
  policyChanges,
} from '@/lib/legal/policy-archive';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Ledger,
  Prose,
  Section,
  Stack,
  type LedgerRow,
} from '@/features/marketing/components/system';
import { FactLine, PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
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

const POLICY_CHANGES = policyChanges();

function releaseRows(notes: Notes): LedgerRow[] {
  return notes.map((note) => ({
    label: (
      <Stack gap="tight">
        <RelativeDate date={note.date} />
        <span>{releaseStateLine(note)}</span>
      </Stack>
    ),
    value: (
      <Stack gap="tight">
        <PageLink href={releasePath(note)} className="agi-ds-link">
          <strong>{note.headline}</strong>
        </PageLink>
        {note.body.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </Stack>
    ),
  }));
}

export function ReleaseNotesPage({ titleId }: { titleId: string }) {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id={titleId}
          eyebrow="Release notes"
          title="What shipped, and when."
          lede={
            <>
              {LEDE}{' '}
              <PageAnchor
                href={CHANGELOG_FEED_PATH}
                rel="alternate"
                type={ATOM_MEDIA_TYPE}
                className="agi-ds-link"
              >
                Subscribe with the Atom feed
              </PageAnchor>
              .
            </>
          }
          ctas={[]}
        />

        <EmbeddedVariant
          standard={<FactLine facts={heroFacts(RELEASE_NOTES)} />}
          embedded={<FactLine facts={heroFacts(SHOWN_IN_APP)} />}
        />

        <Section id="releases" labelledBy="agi-release-notes-releases-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-release-notes-releases-title">
              Releases, newest first.
            </h2>
            <EmbeddedVariant
              standard={<Ledger caption="Releases" rows={releaseRows(RELEASE_NOTES)} />}
              embedded={<Ledger caption="Releases" rows={releaseRows(SHOWN_IN_APP)} />}
            />
          </Stack>
        </Section>

        <Section id="policy-changes" labelledBy="agi-release-notes-policy-title" rule ground="2">
          <Stack gap="loose">
            <Stack gap="tight">
              <h2 className="agi-ds-h2" id="agi-release-notes-policy-title">
                Policy changes, newest first.
              </h2>
              <Prose>
                We began keeping dated version histories for our policies on 21 September 2026.
                Every revision after that day that moves a policy&rsquo;s date is listed here with
                the date and what changed, and so is the first version of every policy introduced
                after that day, and so are that day&rsquo;s revisions of the privacy policy, the
                mobile app&rsquo;s terms and privacy policy, the subprocessor list and the trust
                posture. A correction that leaves a policy&rsquo;s date unchanged is not listed. The
                subprocessor list is one of these policies, so a subprocessor added or replaced
                since 21 September 2026 is listed here with the date the list changed. The Atom feed
                carries these and the releases above.
              </Prose>
              <Prose>
                A policy&rsquo;s date is the day its text was settled, not the day it was published
                on this site, which can be later. On {POLICY_PUBLICATION_FLOOR.label} this site was
                still serving versions dated before 21 September 2026, so no version listed here
                with a date before {POLICY_PUBLICATION_FLOOR.label} had been published on this site
                before that day. The window to object to a new subprocessor, set in{' '}
                <PageLink href="/dpa#s-05" className="agi-ds-link">
                  section 05 of our data processing addendum
                </PageLink>
                , runs from the day the change is first published on{' '}
                <PageLink href="/subprocessors" className="agi-ds-link">
                  /subprocessors
                </PageLink>
                , not from the date listed here.
              </Prose>
            </Stack>
            <Ledger
              caption="Policy changes"
              rows={POLICY_CHANGES.map((change) => {
                const standing = changeStanding(change);
                return {
                  label: <RelativeDate date={change.date} />,
                  value: (
                    <Stack gap="tight">
                      <PageLink
                        href={change.href}
                        className="agi-ds-link"
                        aria-label={`${policyChangeTitle(change)} ${change.date}`}
                      >
                        <strong>{policyChangeTitle(change)}</strong>
                      </PageLink>
                      <span>{change.summary}</span>
                      {standing ? <span>{standing}</span> : null}
                    </Stack>
                  ),
                };
              })}
            />
          </Stack>
        </Section>

        {HAS_FORTHCOMING ? (
          <Section id="forthcoming" labelledBy="agi-release-notes-forthcoming-title" rule>
            <Stack gap="loose">
              <h2 className="agi-ds-h2" id="agi-release-notes-forthcoming-title">
                Forthcoming.
              </h2>
              <Ledger
                caption="Forthcoming"
                rows={FORTHCOMING.map((row) => ({
                  label: row.item,
                  value: `${row.detail} Target: ${row.target}.`,
                }))}
              />
            </Stack>
          </Section>
        ) : null}
      </main>
      <MarketingFooter />
    </div>
  );
}

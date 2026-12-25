import { notFound } from 'next/navigation';

import { SitePage } from '@/features/site/components/SitePage';
import { ReleaseLines } from '@/features/site/company/ReleaseLog';
import styles from '@/features/site/company/release-page.module.css';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { releasePath, releaseSlug } from '@/lib/changelog-entries';
import { buildMetadata, searchSummary } from '@/lib/seo/metadata';
import { EmbeddedVariant } from '../EmbeddedVariant';
import { RELEASE_NOTES, releaseStateLine } from '../release-notes-data';
import { RelativeDate } from '@shared/components/RelativeDate';

type PageProps = { params: Promise<{ slug: string }> };

function findRelease(slug: string) {
  return RELEASE_NOTES.find((note) => releaseSlug(note) === slug) ?? null;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return RELEASE_NOTES.map((note) => ({ slug: releaseSlug(note) }));
}

export async function generateMetadata({ params }: PageProps) {
  const note = findRelease((await params).slug);
  if (!note) notFound();
  return buildMetadata({
    title: note.headline,
    description: searchSummary(note.body[0] ?? note.headline),
    path: releasePath(note),
  });
}

type Note = (typeof RELEASE_NOTES)[number];

const SHOWN_IN_APP = RELEASE_NOTES.filter((note) => !note.billing);

function Neighbours({ note, notes }: { note: Note; notes: readonly Note[] }) {
  const at = notes.indexOf(note);
  const newer = notes[at - 1];
  const older = notes[at + 1];
  if (at < 0) return null;
  return (
    <nav className={styles['neighbours']} aria-label="Other releases">
      {older ? (
        <PageLink href={releasePath(older)}>
          <span>
            Earlier, <RelativeDate date={older.date} inline />
          </span>
          <strong>{older.headline}</strong>
        </PageLink>
      ) : null}
      {newer ? (
        <PageLink href={releasePath(newer)} data-side="end">
          <span>
            Later, <RelativeDate date={newer.date} inline />
          </span>
          <strong>{newer.headline}</strong>
        </PageLink>
      ) : null}
    </nav>
  );
}

function AllReleaseNotes() {
  return (
    <p>
      <PageLink href="/release-notes" className="s-btn" data-kind="line">
        All release notes
      </PageLink>
    </p>
  );
}

export default async function ReleaseAnnouncementPage({ params }: PageProps) {
  const note = findRelease((await params).slug);
  if (!note) notFound();

  const announcement = (
    <>
      <header className={styles['head']}>
        <h1 className="s-hero" id="agi-release-title">
          {note.headline}
        </h1>
        <p className={styles['stamp']}>
          <RelativeDate date={note.date} /> {releaseStateLine(note)}
        </p>
      </header>
      <ReleaseLines entry={note} as="h2" />
    </>
  );

  return (
    <SitePage>
      <section
        id="release"
        className={`s-wrap ${styles['release']}`}
        aria-labelledby="agi-release-title"
      >
        {note.billing ? (
          <EmbeddedVariant
            standard={announcement}
            embedded={
              <header className={styles['head']}>
                <h1 className="s-hero" id="agi-release-title">
                  Release note
                </h1>
                <p className="s-lead">This release note is not shown in the app.</p>
              </header>
            }
          />
        ) : (
          announcement
        )}
        <EmbeddedVariant
          standard={<Neighbours note={note} notes={RELEASE_NOTES} />}
          embedded={<Neighbours note={note} notes={SHOWN_IN_APP} />}
        />
        <AllReleaseNotes />
      </section>
    </SitePage>
  );
}

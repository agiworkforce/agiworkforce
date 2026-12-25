import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArchivedPolicyBody, archivedSections } from '@shared/components/legal/ArchivedPolicyBody';
import {
  archivedPolicyText,
  archivedVersionHref,
  olderArchivedVersion,
  policyHistories,
  policyHistoryBySlug,
  policyHistoryHref,
  versionStanding,
} from '@/lib/legal/policy-archive';
import { buildMetadata } from '@/lib/seo/metadata';
import { Clause, Paper, PaperBody, PaperHead } from '@/features/site/reading/Paper';

type Params = Promise<{ policy: string; date: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return policyHistories().flatMap((history) =>
    history.versions
      .filter((version) => version.status === 'archived')
      .map((version) => ({ policy: history.slug, date: version.date })),
  );
}

async function readVersion(params: Params) {
  const { policy, date } = await params;
  const history = policyHistoryBySlug(policy);
  const text = history ? archivedPolicyText(history.key, date) : null;
  return history && text ? { history, text } : null;
}

export async function generateMetadata({ params }: { params: Params }) {
  const version = await readVersion(params);
  if (!version) return {};
  const { history, text } = version;
  return buildMetadata({
    title: `${history.label}, version dated ${text.date}`,
    description: `The ${history.label.toLowerCase()} dated ${text.date}. ${versionStanding(history, text.date)}`,
    path: `/legal/archive/${history.slug}/${text.date}`,
    robots: { index: false, follow: true },
  });
}

export default async function ArchivedPolicyPage({ params }: { params: Params }) {
  const version = await readVersion(params);
  if (!version) notFound();
  const { history, text } = version;
  const older = olderArchivedVersion(history, text.date);

  return (
    <Paper>
      <PaperHead
        id="agi-archived-policy-title"
        eyebrow={`${history.label}, version dated ${text.date}`}
        title={text.title}
        lede={
          <>
            <strong>{versionStanding(history, text.date)}</strong>{' '}
            <Link href={history.route}>Read the current version</Link> or see the{' '}
            <Link href={policyHistoryHref(history)}>version history</Link>.
          </>
        }
      />

      <PaperBody sections={archivedSections(text.blocks)}>
        <Clause id="archived-text">
          <ArchivedPolicyBody blocks={text.blocks} />
          {older ? (
            <p className="s-small">
              <Link href={archivedVersionHref(history, older)}>
                Previous version, dated {older}
              </Link>
            </p>
          ) : null}
        </Clause>
      </PaperBody>
    </Paper>
  );
}

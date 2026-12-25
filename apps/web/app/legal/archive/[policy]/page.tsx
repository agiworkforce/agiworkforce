import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  archivedVersionHref,
  policyHistories,
  policyHistoryBySlug,
  versionStanding,
  type PolicyHistory,
  type PolicyVersionEntry,
} from '@/lib/legal/policy-archive';
import { buildMetadata } from '@/lib/seo/metadata';
import {
  Clause,
  ClauseTitle,
  Paper,
  PaperBody,
  PaperHead,
  Terms,
} from '@/features/site/reading/Paper';

export const dynamicParams = false;

export function generateStaticParams() {
  return policyHistories().map((history) => ({ policy: history.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ policy: string }> }) {
  const history = policyHistoryBySlug((await params).policy);
  if (!history) return {};
  return buildMetadata({
    title: `${history.label}: version history`,
    description: `Every dated version of the ${history.label.toLowerCase()}, what changed in each, and the text of earlier versions.`,
    path: `/legal/archive/${history.slug}`,
    robots: { index: false, follow: true },
  });
}

function versionValue(history: PolicyHistory, version: PolicyVersionEntry) {
  const summary = version.summary ?? 'The earliest recorded version.';
  if (version.status === 'current') {
    return (
      <>
        {summary} <Link href={history.route}>Current version</Link>
      </>
    );
  }
  const standing = versionStanding(history, version.date);
  if (version.status === 'archived') {
    return (
      <>
        {summary} {standing}{' '}
        <Link href={archivedVersionHref(history, version.date)}>Read this version</Link>
      </>
    );
  }
  return (
    <>
      {summary} {standing} The full text of this version was not kept.
    </>
  );
}

export default async function PolicyHistoryPage({
  params,
}: {
  params: Promise<{ policy: string }>;
}) {
  const history = policyHistoryBySlug((await params).policy);
  if (!history) notFound();

  return (
    <Paper>
      <PaperHead
        id="agi-policy-history-title"
        eyebrow={history.label}
        title="Version history."
        lede={
          <>
            Every dated version of the{' '}
            <Link href={history.route}>{history.label.toLowerCase()}</Link>, newest first, with what
            changed in each and whether this site published it before a later version replaced it.
          </>
        }
      />

      <PaperBody>
        <Clause id="versions" labelledBy="agi-policy-history-versions-title">
          <ClauseTitle id="agi-policy-history-versions-title">Versions</ClauseTitle>
          <Terms
            caption="Versions"
            rows={history.versions.map((version) => ({
              label: version.date,
              value: versionValue(history, version),
            }))}
          />
          <p className="s-small">
            A version&rsquo;s date is the day its text was settled, which can be earlier than the
            day this site published it. Earlier versions are shown for reference only; the current
            version is the one that applies.
          </p>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

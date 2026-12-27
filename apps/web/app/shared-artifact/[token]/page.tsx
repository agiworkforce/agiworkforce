import { headers } from 'next/headers';
import { NextRequest } from 'next/server';
import { SITE_URL } from '@/lib/seo/site';
import type { Metadata } from 'next';
import { cache } from 'react';
import { getNeonDb } from '@/lib/server/neon-db';
import { getCurrentCookieUserRlsDb } from '@/lib/server/rls-db';
import { artifactAiEnabled } from '@/lib/server/artifact-ai-switch';
import {
  PUBLISHED_TOKEN_REGEX,
  getPublishedArtifactByToken,
  isInviteOnlyPublication,
  type PublishedArtifact,
} from '@/lib/services/published-artifact-service';
import { getInvitedReadableArtifactByToken } from '@/lib/services/published-site-viewer-service';
import { InviteOnlyArtifact } from './InviteOnlyArtifact';
import { getOrgReadableArtifactByToken } from '@/lib/services/org-shared-artifact-service';
import { PublishedArtifactView } from './PublishedArtifactView';
import { UnavailableArtifact } from './UnavailableArtifact';
import { ReportContentLink } from '@/app/copyright/report/ReportContentLink';
import type { PublishedArtifactKind } from '@/features/chat/components/artifacts/publishedArtifactRender';

interface Props {
  params: Promise<{ token: string }>;
}

export const runtime = 'nodejs';

/** Public rows first; workspace and invited rows are left to the RLS-scoped read. */
const readArtifactForViewer = cache(async function readArtifactForViewer(
  token: string,
): Promise<{ artifact: PublishedArtifact | null; signedIn: boolean }> {
  const publiclyVisible = await getPublishedArtifactByToken(getNeonDb(), token).catch(() => null);
  if (publiclyVisible) return { artifact: publiclyVisible, signedIn: false };

  const request = new NextRequest(new URL(`/shared-artifact/${token}`, SITE_URL), {
    headers: await headers(),
  });
  const scoped = await getCurrentCookieUserRlsDb(request).catch(() => null);
  if (!scoped) return { artifact: null, signedIn: false };
  const shared =
    (await getOrgReadableArtifactByToken(scoped.db, token, scoped.userId).catch(() => null)) ??
    (await getInvitedReadableArtifactByToken(scoped.db, token).catch(() => null));
  return { artifact: shared, signedIn: true };
});

const isInviteOnly = cache((token: string) =>
  isInviteOnlyPublication(getNeonDb(), token).catch(() => false),
);

const UNAVAILABLE_TITLE = 'Shared artifact unavailable';

/** A public artifact is named in the tab, a private one is not, and a dead link says so as the page does. */
async function readTitle(token: string): Promise<string> {
  const { artifact } = await readArtifactForViewer(token);
  if (artifact?.visibility === 'public' && artifact.title) return artifact.title;
  const opens = artifact !== null || (await isInviteOnly(token));
  return opens ? 'Published artifact' : UNAVAILABLE_TITLE;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  if (!PUBLISHED_TOKEN_REGEX.test(token)) {
    return { title: UNAVAILABLE_TITLE, robots: { index: false, follow: false } };
  }
  return { title: await readTitle(token), robots: { index: false, follow: false } };
}

export default async function PublishedArtifactPage({ params }: Props) {
  const { token } = await params;

  // notFound() would render the global 404, "the page you're looking for
  // doesn't exist or has been moved", which misdescribes both cases below and
  // blames the recipient for a link somebody else sent them. A malformed token
  // and a revoked one are indistinguishable to the person holding the link, so
  // they get the same honest answer.
  if (!PUBLISHED_TOKEN_REGEX.test(token)) {
    return <UnavailableArtifact />;
  }

  const { artifact, signedIn } = await readArtifactForViewer(token);

  if (!artifact) {
    return (await isInviteOnly(token)) ? (
      <InviteOnlyArtifact token={token} signedIn={signedIn} />
    ) : (
      <UnavailableArtifact />
    );
  }

  return (
    <>
      <PublishedArtifactView
        title={artifact.title}
        kind={artifact.kind as PublishedArtifactKind}
        language={artifact.language}
        content={artifact.content}
        publishedAt={artifact.updatedAt}
        audience={artifact.visibility}
        token={token}
        aiEnabled={artifactAiEnabled()}
      />
      <ReportContentLink publicPath={`/shared-artifact/${token}`} />
    </>
  );
}

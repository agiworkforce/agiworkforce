import type { Metadata } from 'next';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard } from '@/features/site/entry/LinkedCard';
import { AGI_END, GITHUB_END } from '@/features/site/entry/EndMarks';
import styles from '@/features/site/entry/entry.module.css';
import { getGitHubAppInstallUrl, isGitHubInstallationLinkingAvailable } from '@/lib/github-app';
import { appInstallRequester } from '@/lib/github-install-app-return';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Connect GitHub',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const STATE_PATTERN = /^[a-f0-9]{64}$/;

interface Props {
  searchParams: Promise<{ state?: string | string[] }>;
}

async function continueTarget(state: string | undefined) {
  if (!state || !STATE_PATTERN.test(state)) return null;
  const installUrl = isGitHubInstallationLinkingAvailable() ? getGitHubAppInstallUrl() : null;
  if (!installUrl) return null;
  const requester = await appInstallRequester(state);
  if (!requester) return null;
  const target = new URL(installUrl);
  target.searchParams.set('state', state);
  return { requester, href: target.toString() };
}

export default async function GitHubConnectPage({ searchParams }: Props) {
  const { state } = await searchParams;
  const next = await continueTarget(typeof state === 'string' ? state : undefined);

  return (
    <EntryPage>
      <LinkedCard
        from={GITHUB_END}
        to={AGI_END}
        state={next ? 'waiting' : 'apart'}
        labelledBy="github-connect-title"
      >
        {next ? (
          <>
            <h1 id="github-connect-title" className={`s-h2 ${styles['named']}`}>
              {`Connecting GitHub to the AGI account ${next.requester}`}
            </h1>
            <p className="s-copy">
              Continue only if you started this from AGI yourself. If someone sent you this link,
              close this page: continuing would give their account access to the repositories you
              choose.
            </p>
            <a className="s-btn" href={next.href} rel="noreferrer">
              Continue to GitHub
            </a>
          </>
        ) : (
          <>
            <h1 id="github-connect-title" className="s-h2">
              This GitHub link has expired
            </h1>
            <p className="s-copy">
              It was already used, has timed out, or GitHub cannot be connected right now. Start
              again from AGI.
            </p>
          </>
        )}
      </LinkedCard>
    </EntryPage>
  );
}

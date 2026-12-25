import { buildMetadata } from '@/lib/seo/metadata';
import { GENERATED_NOTICES_FILE, NOTICES_URL, loadThirdPartyNotices } from './load-notices';
import { summarizeNotices, type NoticesSummary } from './notices';
import { OpenSourceNotices } from './OpenSourceNotices';
import { Clause, Paper, PaperBody, PaperHead } from '@/features/site/reading/Paper';

export const metadata = buildMetadata({
  title: 'Open source licenses',
  description:
    'Third-party notices for the open source packages bundled in our apps, generated from their dependency manifests.',
  path: '/legal/open-source',
});

function lede(summary: NoticesSummary): string {
  return `Third-party notices for the ${summary.packageCount} open source packages bundled in ${summary.products.join(', ')}, generated from their dependency manifests.`;
}

export default function OpenSourceLicensesPage() {
  const notices = loadThirdPartyNotices();
  const summary = notices ? summarizeNotices(notices) : null;
  if (!summary && process.env.NODE_ENV === 'production') {
    throw new Error(`${GENERATED_NOTICES_FILE} is missing; the web build generates it.`);
  }

  return (
    <Paper>
      <PaperHead
        id="agi-open-source-title"
        eyebrow="Legal"
        title="Open source licenses."
        lede={summary ? lede(summary) : 'Third-party notices for bundled dependencies.'}
      />
      <PaperBody>
        {summary ? (
          <OpenSourceNotices summary={summary} url={NOTICES_URL} />
        ) : (
          <Clause id="notices" labelledBy="agi-open-source-title">
            <p className="s-small">
              Notices are generated at build time. Run pnpm --filter @agiworkforce/web notices to
              see them here.
            </p>
          </Clause>
        )}
      </PaperBody>
    </Paper>
  );
}

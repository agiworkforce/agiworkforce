import type { Metadata } from 'next';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard } from '@/features/site/entry/LinkedCard';
import { GITHUB_END, PHONE_END } from '@/features/site/entry/EndMarks';
import { ForgetReturnedCode } from './ForgetReturnedCode';

export const metadata: Metadata = {
  title: 'Finish in the app',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function GitHubInstallReturnPage() {
  return (
    <EntryPage>
      <ForgetReturnedCode />
      <LinkedCard
        from={GITHUB_END}
        to={PHONE_END}
        state="waiting"
        labelledBy="github-installed-title"
      >
        <h1 id="github-installed-title" className="s-h2">
          Finish in {PRODUCT_NAMES.mobile}
        </h1>
        <p className="s-copy">
          This GitHub connection was started on your phone. Open this link on that phone with{' '}
          {PRODUCT_NAMES.mobile} installed to finish it. Nothing was linked here.
        </p>
      </LinkedCard>
    </EntryPage>
  );
}

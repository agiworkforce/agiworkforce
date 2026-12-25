import type { Metadata } from 'next';
import { Action } from '@/features/site/components/Action';
import { EntryCard, EntryPage } from '@/features/site/entry/EntryPage';
import { buildMetadata } from '@/lib/seo/metadata';
import { getNeonDb } from '@/lib/server/neon-db';
import { TRIAL_CANCEL_PATH } from '@/lib/services/trial-cancel-link';
import {
  readTrialCancellation,
  type TrialCancellation,
} from '@/lib/services/trial-reminder-service';
import { TrialCancelControls, TrialCancelled } from './TrialCancelControls';

export const metadata: Metadata = {
  ...buildMetadata({
    title: 'Cancel your trial',
    description: 'Cancel a free trial before it converts to a paid plan.',
    path: TRIAL_CANCEL_PATH,
    robots: { index: false, follow: false },
  }),
  referrer: 'no-referrer',
};

function firstValue(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

function TrialStatus({ trial }: { trial: Exclude<TrialCancellation, { state: 'trialing' }> }) {
  if (trial.state === 'cancelled')
    return <TrialCancelled plan={trial.plan} endsOn={trial.endsOn} />;
  const ended = trial.state === 'ended';
  return (
    <>
      <h1 className="s-h2">{ended ? 'This trial has already ended.' : 'This link has expired.'}</h1>
      <p className="s-copy">
        {ended
          ? 'A trial can be cancelled from its reminder link only until it ends. To change or cancel your plan now, sign in and open Settings > Billing.'
          : 'Cancel links work until the trial ends. Sign in to see your plan and cancel it in Settings > Billing.'}
      </p>
      <div className="s-actions">
        <Action href="/settings/billing">Manage your plan</Action>
        {ended ? (
          <Action href="/refund-policy" kind="line">
            Refund policy
          </Action>
        ) : null}
      </div>
    </>
  );
}

export default async function TrialCancelPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = firstValue((await searchParams)['token']);
  const trial = await readTrialCancellation(getNeonDb, token);

  return (
    <EntryPage>
      <EntryCard live>
        {trial.state === 'trialing' ? (
          <TrialCancelControls token={trial.token} plan={trial.plan} endsOn={trial.endsOn} />
        ) : (
          <TrialStatus trial={trial} />
        )}
      </EntryCard>
    </EntryPage>
  );
}

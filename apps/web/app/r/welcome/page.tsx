import { cookies } from 'next/headers';
import Link from 'next/link';
import { getBillingPlanPricing } from '@agiworkforce/types';
import { AUTH_SIGNUP_PATH } from '@/features/auth/authRoutes';
import { Action } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import styles from '@/features/site/entry/ticket.module.css';
import { CANONICAL_POLICY_ROUTES } from '@/lib/legal-constants';
import { buildMetadata } from '@/lib/seo/metadata';
import {
  REFERRAL_ATTRIBUTION_COOKIE,
  REFERRAL_PROGRAM,
  REFERRAL_WELCOME_PATH,
  normalizeReferralCode,
} from '@/lib/services/referral-program';
import { TRIAL_REMINDER_DAYS } from '@/lib/services/trial-reminder-service';

export const metadata = buildMetadata({
  title: 'Your invitation',
  description: `A friend invited you to AGI, with a free ${getBillingPlanPricing('premium').label} trial and bonus credits.`,
  path: REFERRAL_WELCOME_PATH,
  robots: { index: false, follow: false },
});

const PRO = getBillingPlanPricing('premium').label;
const REWARD = `${REFERRAL_PROGRAM.rewardCredits.toLocaleString('en-US')} bonus credits`;

const OFFER = [
  {
    label: `${PRO} trial`,
    value: `${REFERRAL_PROGRAM.friendTrialDays} days of ${PRO} free, started at checkout with a payment card. Checkout shows the price and the date the trial converts before your card is taken.`,
  },
  {
    label: 'Reminder',
    value: `${TRIAL_REMINDER_DAYS} days before the trial converts we email you the amount and the date, with a one-click cancel link. Cancel before then and you are not charged.`,
  },
  {
    label: 'Your credits',
    value: `${REWARD} when your first paid invoice is paid. They expire ${REFERRAL_PROGRAM.bonusExpiryDays} days after they are added.`,
  },
  {
    label: 'Your friend',
    value: `Can earn ${REWARD} ${REFERRAL_PROGRAM.holdDays} days after that invoice, unless it is refunded or disputed.`,
  },
] as const;

/** The figures on the stub, each from the programme itself. */
const STUB = [
  { figure: REFERRAL_PROGRAM.friendTrialDays, unit: `days of ${PRO}` },
  { figure: REFERRAL_PROGRAM.rewardCredits.toLocaleString('en-US'), unit: 'bonus credits' },
] as const;

export default async function ReferralWelcomePage() {
  const invited =
    normalizeReferralCode((await cookies()).get(REFERRAL_ATTRIBUTION_COOKIE)?.value) !== null;
  const terms = (
    <Action href={CANONICAL_POLICY_ROUTES.referralTerms} kind="line">
      Referral terms
    </Action>
  );

  return (
    <EntryPage>
      <div className={styles['cast']}>
        <section
          className={styles['ticket']}
          data-spent={!invited || undefined}
          aria-labelledby="agi-referral-welcome-title"
        >
          <div className={styles['words']}>
            <p className={styles['kind']}>Invitation</p>
            <h1 className="s-h1" id="agi-referral-welcome-title">
              {invited ? 'A friend invited you to AGI.' : 'Your invite did not reach this browser.'}
            </h1>
            <p className="s-lead">
              {invited
                ? `Create your account in this browser within ${REFERRAL_PROGRAM.attributionDays} days to accept. Your ${PRO} trial is ready as soon as paid upgrades are open to your account.`
                : 'Open the invite link again in this browser, with cookies allowed, then create your account here.'}
            </p>
            <div className="s-actions">
              {invited ? <Action href={AUTH_SIGNUP_PATH}>Create your account</Action> : null}
              {terms}
            </div>
          </div>
          <div className={styles['stub']} aria-hidden="true">
            {STUB.map((part) => (
              <p key={part.unit}>
                <strong>{part.figure}</strong> {part.unit}
              </p>
            ))}
          </div>
        </section>
      </div>

      <section className={styles['offer']} aria-labelledby="agi-referral-offer-title">
        <h2 className="s-h2" id="agi-referral-offer-title">
          What the invite includes.
        </h2>
        <dl>
          {OFFER.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <p className="s-small">
          The trial converts into a paid {PRO} subscription unless you cancel, and invites are for
          new accounts only. The{' '}
          <Link href={CANONICAL_POLICY_ROUTES.referralTerms} className="s-link">
            referral program terms
          </Link>{' '}
          apply.
        </p>
      </section>
    </EntryPage>
  );
}

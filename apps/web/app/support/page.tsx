import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { SUPPORT_ROWS } from '@/features/marketing/components/pages/company/support-content';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { MessageSupportButton } from '@/features/support/components/MessageSupportButton';
import { openedFromPhone, type HelpSearchParams } from '@/app/help/phone-request';
import { SitePage } from '@/features/site/components/SitePage';
import { SupportPanel } from '@/features/site/reading/SupportPanel';
import { BugDraft } from '@/features/site/reading/BugDraft';
import { DocAction, DocActions } from '@/features/site/reading/Paper';
import styles from '@/features/site/reading/support.module.css';

type SupportProps = {
  searchParams?: Promise<HelpSearchParams>;
};

const DESCRIPTION =
  'Ask the support assistant at any time, reach a person when you need one, report a bug, and see the contracted terms for Team and Enterprise.';

const PHONE_DESCRIPTION = 'How to reach us today and where to report bugs.';

export async function generateMetadata({ searchParams }: SupportProps) {
  const fromPhone = await openedFromPhone(searchParams);
  return buildMetadata({
    title: 'Support: how to reach us',
    description: fromPhone ? PHONE_DESCRIPTION : DESCRIPTION,
    path: '/support',
  });
}

const TEAM_AND_ENTERPRISE = `${BILLING_PLAN_PRICING.team.label} and ${BILLING_PLAN_PRICING.enterprise.label}`;
const HERO_LEDE =
  'The support assistant answers at any time. When you need a person, ask for one, and the messenger shows the response target for your request.';

const PHONE_LEDE =
  'The help center and email are the published channels, answered in Central Time. We do not claim 24/7 coverage.';

const CHANNEL_FACTS = [
  `Channel: help center and email ${CONTACT_EMAIL}`,
  'Time zone: Central Time (America/Chicago)',
];

const BUG_REPORT_GUIDANCE =
  'Tell us what you did, what you expected, and what happened instead. Screenshots and exact error text make fixes faster. For service-wide issues, check the status page first.';

function Facts({ facts }: { facts: readonly string[] }) {
  return (
    <ul className={styles['facts']} role="list">
      {facts.map((fact) => (
        <li key={fact}>{fact}</li>
      ))}
    </ul>
  );
}

export default async function SupportPage({ searchParams }: SupportProps) {
  const fromPhone = await openedFromPhone(searchParams);
  return (
    <SitePage>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="agi-support-title">
        <div>
          <h1 className="s-hero" id="agi-support-title">
            {fromPhone ? 'How to reach support.' : 'Get help now, or ask for a person.'}
          </h1>
          <p className="s-lead">{fromPhone ? PHONE_LEDE : HERO_LEDE}</p>
          <div className="s-actions">
            {fromPhone ? (
              <DocAction href={contactMailto()} main>{`Email ${CONTACT_EMAIL}`}</DocAction>
            ) : (
              <>
                <MessageSupportButton />
                <PageLink
                  href={contactMailto()}
                  className="s-btn"
                  data-kind="line"
                >{`Email ${CONTACT_EMAIL}`}</PageLink>
              </>
            )}
            <PageLink href="/help" className="s-btn" data-kind="text" omitWhenEmbedded>
              Browse the help index
            </PageLink>
          </div>
        </div>
        {fromPhone ? null : <SupportPanel />}
        <Facts facts={CHANNEL_FACTS} />
      </section>

      {fromPhone ? null : (
        <section
          id="tiers"
          className={`s-wrap ${styles['tiers']}`}
          aria-labelledby="agi-support-tiers-title"
        >
          <div className={styles['tiersHead']}>
            <h2 className="s-h1" id="agi-support-tiers-title">
              What you can count on, by tier.
            </h2>
            <p>
              One table names the channels for each tier. {TEAM_AND_ENTERPRISE} carry a contracted
              first-response target; for everyone else, the messenger shows the response target when
              you ask for a person. The uptime and credit targets on{' '}
              <PageLink href="/sla">/sla</PageLink> are the ones still labeled as planned.
            </p>
          </div>
          <ul role="list" aria-label="Support by tier">
            {SUPPORT_ROWS.map((row) => (
              <li key={row.label}>
                <span className={styles['plan']}>{row.label}</span>
                <span className={styles['promise']}>{row.value}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="bugs" className={styles['bugs']} aria-labelledby="agi-support-bugs-title">
        <div className="s-wrap">
          <div>
            <h2 className="s-h1" id="agi-support-bugs-title">
              Found something broken?
            </h2>
            <p>
              {fromPhone
                ? BUG_REPORT_GUIDANCE
                : `${BUG_REPORT_GUIDANCE} Message support to report it in a conversation: the replies, from the assistant or the support team, stay in that conversation.`}
            </p>
            <DocActions>
              {fromPhone ? null : <MessageSupportButton />}
              <DocAction href="/status">Check service status</DocAction>
              <DocAction href="/contact">Open the contact page</DocAction>
            </DocActions>
          </div>
          <BugDraft action="Email a bug report" />
        </div>
      </section>
    </SitePage>
  );
}

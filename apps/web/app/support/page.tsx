import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { SUPPORT_ROWS } from '@/features/marketing/components/pages/company/support-content';
import {
  Button,
  ButtonRow,
  Ledger,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { FactLine, PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { MessageSupportButton } from '@/features/support/components/MessageSupportButton';
import { openedFromPhone, type HelpSearchParams } from '@/app/help/phone-request';

type SupportProps = {
  searchParams?: Promise<HelpSearchParams>;
};

const DESCRIPTION =
  'How to reach support: the support assistant at any time, a person from the support team when you need one, where to report bugs, and the contracted terms for Team and Enterprise.';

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
const HERO_LEDE = `Message support to reach the support assistant at any time, and a person from the support team when you need one. When you ask for a person, the messenger shows the response target for your request. ${TEAM_AND_ENTERPRISE} contracted terms are stated below and on the service level page.`;

const PHONE_LEDE =
  'The help centre and email are the published channels, answered in Central Time. We do not claim 24/7 coverage.';

const CHANNEL_FACTS = [
  `Channel: help centre and email ${CONTACT_EMAIL}`,
  'Time zone: Central Time (America/Chicago)',
];

const HERO_FACTS = [
  ...CHANNEL_FACTS,
  `${TEAM_AND_ENTERPRISE} carry a stated first-response target`,
];

const BUG_REPORT_GUIDANCE =
  'Tell us what you did, what you expected, and what happened instead. Screenshots and exact error text make fixes faster. For service-wide issues, check the status page first.';

export default async function SupportPage({ searchParams }: SupportProps) {
  const fromPhone = await openedFromPhone(searchParams);
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-support-title"
          eyebrow="Support"
          title={fromPhone ? 'How to reach support.' : 'Support channels and plan commitments.'}
          lede={fromPhone ? PHONE_LEDE : HERO_LEDE}
          ctas={
            fromPhone
              ? [
                  { href: contactMailto(), label: `Email ${CONTACT_EMAIL}` },
                  { href: '/help', label: 'Browse the help index', variant: 'secondary' },
                ]
              : []
          }
        >
          {fromPhone ? null : (
            <ButtonRow>
              <MessageSupportButton />
              <Button href={contactMailto()} variant="secondary">
                {`Email ${CONTACT_EMAIL}`}
              </Button>
              <Button href="/help" variant="secondary">
                Browse the help index
              </Button>
            </ButtonRow>
          )}
        </PageHero>

        <FactLine facts={fromPhone ? CHANNEL_FACTS : HERO_FACTS} />

        {fromPhone ? null : (
          <Section id="tiers" labelledBy="agi-support-tiers-title" rule>
            <Stack gap="loose">
              <div>
                <h2 className="agi-ds-h2" id="agi-support-tiers-title">
                  What you can count on, by tier.
                </h2>
                <Prose>
                  One table names the channels for each tier. {TEAM_AND_ENTERPRISE} carry a
                  contracted first-response target; for everyone else, the messenger shows the
                  response target when you ask for a person. The uptime and credit targets on{' '}
                  <PageLink href="/sla" className="agi-ds-link">
                    /sla
                  </PageLink>{' '}
                  are the ones still labeled as planned.
                </Prose>
              </div>
              <Ledger caption="Support by tier" rows={SUPPORT_ROWS} />
            </Stack>
          </Section>
        )}

        <Section id="bugs" labelledBy="agi-support-bugs-title" rule ground="2">
          <Stack>
            <div>
              <h2 className="agi-ds-h2" id="agi-support-bugs-title">
                Found something broken?
              </h2>
              <Prose>
                {fromPhone
                  ? BUG_REPORT_GUIDANCE
                  : `${BUG_REPORT_GUIDANCE} Message support to report it in a conversation: the replies, from the assistant or the support team, stay in that conversation.`}
              </Prose>
            </div>
            <ButtonRow>
              {fromPhone ? (
                <Button href={contactMailto()}>Email a bug report</Button>
              ) : (
                <>
                  <MessageSupportButton />
                  <Button href={contactMailto()} variant="secondary">
                    Email a bug report
                  </Button>
                </>
              )}
              <Button href="/status" variant="secondary">
                Check service status
              </Button>
              <Button href="/contact" variant="secondary">
                Open the contact page
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}

import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Eyebrow,
  Ledger,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { FactGrid, PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';

const AUDIENCE_ROUTES_CAPTION = 'Where each account type starts';

const AUDIENCE_ROUTES = [
  { label: 'Individuals', value: 'Sign in and start, no contract' },
  {
    label: 'Teams',
    value:
      'Per-seat plan on the pricing page, self-serve; the upgrade waitlist or an access code applies only while upgrades are not open to your account',
  },
  { label: 'Enterprise', value: 'Security review, rollout, and contract terms' },
] as const;

export const metadata = buildMetadata({
  title: 'Contact sales',
  description:
    'Talk to us about a team or enterprise plan: seats, security review, contract terms and which models and data settings your organization needs.',
  path: '/contact-sales',
});

export default function ContactSalesPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-contact-sales-title"
          eyebrow="Contact sales"
          title="Talk to sales."
          lede={
            <>
              Email{' '}
              <a className="agi-ds-link" href={contactMailto()}>
                {CONTACT_EMAIL}
              </a>{' '}
              with what you&rsquo;re trying to do, how big your team is, and what your security
              review needs.
            </>
          }
          ctas={[
            { href: contactMailto(), label: `Email ${CONTACT_EMAIL}`, variant: 'primary' },
            { href: '/enterprise', label: 'See what Enterprise includes', variant: 'secondary' },
          ]}
          visual={
            <Stack gap="base">
              <Eyebrow>{AUDIENCE_ROUTES_CAPTION}</Eyebrow>
              <Ledger rows={AUDIENCE_ROUTES} caption={AUDIENCE_ROUTES_CAPTION} />
            </Stack>
          }
        />

        <Section id="what-to-include" labelledBy="agi-contact-sales-include-title" rule>
          <Stack gap="loose">
            <div>
              <h2 className="agi-ds-h2" id="agi-contact-sales-include-title">
                Tell us this up front.
              </h2>
            </div>
            <FactGrid
              items={[
                {
                  title: 'Team size and surfaces',
                  body: 'Team size, surfaces (desktop, mobile, web, CLI, extensions), data residency requirements.',
                },
                {
                  title: 'Which controls matter first',
                  body: (
                    <>
                      SSO and SCIM provisioning are implemented and configured by your org owner;
                      audit events are recorded append-only and your owner can read, filter and
                      export them as JSONL; per-organization retention windows and legal holds are
                      shipped, with enforcement off until your owner turns it on; your owner can
                      disallow cloud compute for the whole workspace so every seat runs local or on
                      your own keys. Dedicated capacity is not built: every plan draws on the same
                      managed pool. The{' '}
                      <a className="agi-ds-link" href="/enterprise">
                        enterprise page
                      </a>{' '}
                      states which is which, row by row.
                    </>
                  ),
                },
                {
                  title: 'When you want to be live',
                  body: 'When do you want to be live, and what blockers do you anticipate from procurement or compliance?',
                },
              ]}
            />
          </Stack>
        </Section>

        <Section id="reach-us" labelledBy="agi-contact-sales-reach-title" rule ground="2">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-contact-sales-reach-title">
              Email us for a reply from a person.
            </h2>
            <ButtonRow>
              <Button href={contactMailto()}>Email {CONTACT_EMAIL}</Button>
              <Button href="/enterprise" variant="secondary">
                See what Enterprise includes
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}

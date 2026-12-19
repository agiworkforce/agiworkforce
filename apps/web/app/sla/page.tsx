import { buildMetadata } from '@/lib/seo/metadata';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Ledger,
  Prose,
  Section,
  Stack,
  type LedgerRow,
} from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import { formatObjective, SLO_CATALOGUE } from '@/lib/server/slo/catalogue';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';

export const metadata = buildMetadata({
  title: 'SLA',
  description:
    'Support response commitments by plan, current today, plus the uptime and credit targets Cloud is building toward in public alpha. This page says which is which.',
  path: '/sla',
});

const LAST_UPDATED = new Date(`${POLICY_LAST_UPDATED.sla}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const PLATFORM_UPTIME: readonly LedgerRow[] = [
  { label: 'Web (agiworkforce.com)', value: '99.9% target · monthly window' },
  { label: 'API gateway', value: '99.9% target · monthly window' },
  {
    label: 'Provider passthrough',
    value: "Inherits the provider's own SLA · not measured by us",
    quiet: true,
  },
  {
    label: 'Local and BYOK modes',
    value: 'Not applicable: no AGI service in the path · not measured',
    quiet: true,
  },
];

const SERVICE_LEVELS: readonly LedgerRow[] = SLO_CATALOGUE.map((slo) => ({
  label: slo.domain,
  value: slo.source
    ? `${formatObjective(slo.objective)} · ${slo.windowDays}-day window · measured from ${slo.source.table}`
    : `${formatObjective(slo.objective)} · ${slo.windowDays}-day window · not measured: ${slo.missingInstrument ?? ''}`,
  quiet: slo.source === null,
}));

const UNMEASURED_COUNT = SLO_CATALOGUE.filter((slo) => slo.source === null).length;
const UNMEASURED_DOMAINS = `${UNMEASURED_COUNT} of the ${SLO_CATALOGUE.length} domains ${UNMEASURED_COUNT === 1 ? 'has' : 'have'} no instrument yet`;

const INDIVIDUAL_PLAN_LABELS = new Intl.ListFormat('en', {
  style: 'long',
  type: 'conjunction',
}).format(
  (['free', 'basic', 'premium', 'max', 'ultra'] as const).map(
    (plan) => BILLING_PLAN_PRICING[plan].label,
  ),
);

const RESPONSE: readonly LedgerRow[] = [
  {
    label: INDIVIDUAL_PLAN_LABELS,
    value:
      'Help centre and the support assistant at any time, and a person on request · target first response within 24 to 48 business hours (Monday to Friday, Central Time); the support messenger shows the target for your case when you ask for a person',
  },
  {
    label: 'Team',
    value: 'Email · first response within 1 business day, Central Time',
  },
  {
    label: 'Enterprise',
    value:
      'Named contact · first response within 4 business hours (Central Time) for a service-down report, 1 business day otherwise · escalation path · status page',
  },
  {
    label: 'Premium support add-on',
    value: 'Faster response and on-call, negotiated as an Enterprise order-form line only',
    quiet: true,
  },
];

const NOT_YET: readonly LedgerRow[] = [
  {
    label: 'Uptime targets are not contractual',
    value:
      'The uptime numbers above take effect only if and when a plan agreement says so. Until then they describe what we are building toward, and nothing on this page creates an uptime obligation. The support response commitments in the table above are current policy, not a future target.',
  },
  {
    label: 'No published history',
    value: `The measured objectives below are computed over a rolling window and shown on /status; nothing older than that window is published, and we have no incident archive. ${UNMEASURED_DOMAINS}, and the table says which and why rather than reporting a number we cannot stand behind.`,
  },
  {
    label: 'Support routing is manual',
    value:
      'A request for a person opens a case in one support queue. Its priority comes from your plan or contracted support tier, and its response deadline from that priority and the business calendar (Monday to Friday, Central Time, excluding listed holidays). A person assigns and answers each case; there is no automated assignment.',
  },
  {
    label: 'First response is measured internally, not published',
    value:
      'Each case records when its first reply was due and when it was sent, and the support team sees attainment against those deadlines. Nothing on /status reports it yet, so treat the response commitment above as a policy we hold ourselves to, not as a number you can read back.',
  },
  {
    label: 'No 24/7 coverage',
    value:
      'Alerts go by email to the on-call rotation when one is configured, and otherwise to a single monitored mailbox, and escalate while an alert keeps firing; there is no round-the-clock coverage. We do not offer 24/7 support; response follows the business-hours and business-day targets above.',
  },
  {
    label: 'No recovery objectives',
    value:
      'No recovery point objective, recovery time objective, or restore test evidence has been published.',
  },
  {
    label: 'No credit process yet',
    value:
      'The credit formula below describes intended policy. No automated credit issuance exists, and final terms would be confirmed in a plan agreement.',
  },
];

export default function SlaPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-sla-title"
          eyebrow="Service levels"
          title="Support commitments that hold today; uptime targets we are building toward."
          lede={
            <>
              Cloud is in public alpha.{' '}
              <strong>
                The support response commitments below are current policy. The uptime and credit
                numbers are planned targets, not a binding commitment, and they take effect only
                when a plan agreement says so.
              </strong>{' '}
              Local and BYOK modes have no AGI service in the request path, so there is nothing for
              us to commit to there. Last updated {LAST_UPDATED}.{' '}
              <PolicyVersionsLink policy="sla" />
            </>
          }
          ctas={[
            { href: '/status', label: 'See the live signal' },
            { href: '#limits', label: 'What this page is not', variant: 'secondary' },
          ]}
        />

        <Section id="uptime" labelledBy="agi-sla-uptime-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-sla-uptime-title">
              What we intend to commit to at general availability.
            </h2>
            <Ledger caption="Planned uptime targets" rows={PLATFORM_UPTIME} />
            <Prose>
              Below each service level names the objective, the window it is computed over, and the
              production table it is computed from. A domain with no instrument yet says so instead
              of carrying a number. The list comes from the same file the burn-rate alerting reads.
              Current attainment is on{' '}
              <Link href="/status" className="agi-ds-link">
                /status
              </Link>
              .
            </Prose>
            <Ledger caption="Service levels by domain" rows={SERVICE_LEVELS} />
          </Stack>
        </Section>

        <Section id="response" labelledBy="agi-sla-response-title" rule ground="2">
          <Stack gap="loose">
            <div>
              <h2 className="agi-ds-h2" id="agi-sla-response-title">
                First response, by plan.
              </h2>
              <Prose>
                These are current support commitments, not planned targets. Plan names match the
                billing catalogue. Plan pricing is on{' '}
                <Link href="/pricing" className="agi-ds-link">
                  /pricing
                </Link>
                ; it is not restated here so there is only one source of truth for it. Full detail,
                including how to reach us, is on{' '}
                <Link href="/support" className="agi-ds-link">
                  /support
                </Link>
                .
              </Prose>
            </div>
            <Ledger caption="Support response commitments" rows={RESPONSE} />
          </Stack>
        </Section>

        <Section id="credits" labelledBy="agi-sla-credits-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-sla-credits-title">
              What we intend to owe you when we miss.
            </h2>
            <Prose>
              Once paid plans reach general availability, the intended policy is a service credit
              equal to 10% of the monthly fee for each 0.1% below the uptime target in that month,
              capped at 50% of the monthly fee. To claim, email{' '}
              <a href={contactMailto()} className="agi-ds-link">
                {CONTACT_EMAIL}
              </a>{' '}
              within 30 days of the incident. Final credit terms would be confirmed in your plan
              agreement; today no automated credit process exists.
            </Prose>
          </Stack>
        </Section>

        <Section id="limits" labelledBy="agi-sla-limits-title" rule ground="2">
          <Stack gap="loose">
            <div>
              <h2 className="agi-ds-h2" id="agi-sla-limits-title">
                What this page is not.
              </h2>
              <Prose>
                A reviewer should be able to tell the difference between a commitment and an
                intention without reading the fine print, so here is the difference:
              </Prose>
            </div>
            <Ledger caption="Limits" rows={NOT_YET} />
          </Stack>
        </Section>

        <Section id="related" labelledBy="agi-sla-more-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-sla-more-title">
              The rest of the trust surface.
            </h2>
            <ButtonRow>
              <Button href="/status">Live status</Button>
              <Button href="/security" variant="secondary">
                Security mechanisms
              </Button>
              <Button href="/trust" variant="secondary">
                Trust and compliance status
              </Button>
              <Button href="/support" variant="secondary">
                Get support
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}

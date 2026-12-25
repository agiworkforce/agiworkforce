import { buildMetadata } from '@/lib/seo/metadata';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import Link from 'next/link';
import { publishedSlos } from '@/lib/server/slo/catalogue';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import {
  Clause,
  ClauseTitle,
  DocAction,
  DocActions,
  Paper,
  PaperBody,
  PaperHead,
  type LedgerRow,
  Terms,
} from '@/features/site/reading/Paper';

export const metadata = buildMetadata({
  title: 'SLA',
  description:
    'Support response commitments by plan, current today, and a plain statement of what we do not promise: Cloud is in public alpha, runs on one server and has no uptime figure.',
  path: '/sla',
});

const LAST_UPDATED = new Date(`${POLICY_LAST_UPDATED.sla}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const AVAILABILITY: readonly LedgerRow[] = [
  {
    label: 'Website, app and API',
    value:
      'No uptime figure. They run on one server that we operate ourselves, and no second server takes over. A power cut, a line fault, a broken part, an update or a restart stops them.',
  },
  {
    label: 'How long an outage can last',
    value:
      'No promise. A person has to repair the server, and there is no round-the-clock cover, so it can take hours or longer.',
  },
  {
    label: 'What can be lost',
    value:
      'Up to one day of data, because the database is backed up once a night. Uploaded files are not part of that backup. Export what you cannot afford to lose.',
  },
  {
    label: 'Model providers',
    value: "The provider's own service terms apply · not measured by us",
    quiet: true,
  },
  {
    label: 'Local and BYOK modes',
    value: 'Not applicable: no AGI service in the path · not measured',
    quiet: true,
  },
];

const PUBLISHED = publishedSlos();

const MEASURED: readonly LedgerRow[] = PUBLISHED.map((slo) => ({
  label: slo.domain,
  value: slo.source
    ? `Measured over ${slo.windowDays} days from ${slo.source.table}`
    : `Not measured: ${slo.missingInstrument ?? ''}`,
  quiet: slo.source === null,
}));

const UNMEASURED_COUNT = PUBLISHED.filter((slo) => slo.source === null).length;
const UNMEASURED_DOMAINS = `${UNMEASURED_COUNT} of the ${PUBLISHED.length} domains ${UNMEASURED_COUNT === 1 ? 'has' : 'have'} no instrument yet`;

const INDIVIDUAL_PLAN_LABELS = new Intl.ListFormat('en', {
  style: 'long',
  type: 'conjunction',
}).format(
  (['free', 'premium', 'max', 'ultra'] as const).map((plan) => BILLING_PLAN_PRICING[plan].label),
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
    label: 'No uptime commitment',
    value:
      'This page used to give a 99.9% uptime target and a credit formula as plans for general availability. We have withdrawn both. One server cannot carry them. If we ever commit to an uptime figure, it will be in a plan agreement that says so.',
  },
  {
    label: 'No published history',
    value: `The measurements listed on this page are computed over a rolling window and shown on /status; nothing older than that window is published, and we have no incident archive. They count the requests that reached us, so time when the server was off does not lower them. ${UNMEASURED_DOMAINS}, and the table says which and why.`,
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
      'We give no recovery point objective and no recovery time objective. A full recovery onto another machine has not been measured.',
  },
  {
    label: 'No service credits',
    value:
      'We do not pay or credit you for downtime. Your rights under the refund policy, and any right the law gives you, are not affected.',
  },
];

export default function SlaPage() {
  return (
    <Paper>
      <PaperHead
        id="agi-sla-title"
        eyebrow="Service levels"
        title="Support commitments that hold today, and no uptime promise."
        lede={
          <>
            Cloud is in public alpha.{' '}
            <strong>
              The support response commitments below are current policy. We give no uptime figure:
              what this page says about availability is a description, not a binding commitment.
            </strong>{' '}
            Local and BYOK modes have no AGI service in the request path, so there is nothing for us
            to commit to there. Last updated {LAST_UPDATED}. <PolicyVersionsLink policy="sla" />
          </>
        }
        ctas={[
          { href: '/status', label: 'See the live signal' },
          { href: '#limits', label: 'What this page is not', variant: 'secondary' },
        ]}
      />

      <PaperBody>
        <Clause id="uptime" labelledBy="agi-sla-uptime-title">
          <ClauseTitle id="agi-sla-uptime-title">What to expect from Cloud.</ClauseTitle>
          <Terms caption="Availability" rows={AVAILABILITY} />
          <p>
            The list below names what we measure and the production table each measurement comes
            from. It is there so that you can see how we watch the service. It is not a target we
            owe you. Current results are on <Link href="/status">/status</Link>.
          </p>
          <Terms caption="What we measure" rows={MEASURED} />
        </Clause>

        <Clause id="response" labelledBy="agi-sla-response-title">
          <ClauseTitle id="agi-sla-response-title">First response, by plan.</ClauseTitle>
          <p>
            These are current support commitments. Plan names match the billing catalogue. Plan
            pricing is on <Link href="/pricing">/pricing</Link>; it is not restated here so there is
            only one source of truth for it. Full detail, including how to reach us, is on{' '}
            <Link href="/support">/support</Link>.
          </p>

          <Terms caption="Support response commitments" rows={RESPONSE} />
        </Clause>

        <Clause id="limits" labelledBy="agi-sla-limits-title">
          <ClauseTitle id="agi-sla-limits-title">What this page is not.</ClauseTitle>
          <p>What we do not promise, so that you can plan for it:</p>

          <Terms caption="Limits" rows={NOT_YET} />
        </Clause>

        <Clause id="related" labelledBy="agi-sla-more-title">
          <ClauseTitle id="agi-sla-more-title">The rest of the trust surface.</ClauseTitle>
          <DocActions>
            <DocAction href="/status">Live status</DocAction>
            <DocAction href="/security">Security mechanisms</DocAction>
            <DocAction href="/trust">Trust and compliance status</DocAction>
            <DocAction href="/support">Get support</DocAction>
          </DocActions>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

import { buildMetadata } from '@/lib/seo/metadata';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import type { TranscriptLine } from '@/features/marketing/components/system/Transcript';
import { Action } from '@/features/site/components/Action';
import { Reveal } from '@/features/site/components/Reveal';
import { SitePage } from '@/features/site/components/SitePage';
import { Row, StatusLine, Term } from '@/features/site/developers/Term';
import { NameWall } from '@/features/site/entry/NameWall';
import styles from '@/features/site/entry/customers.module.css';
import { BILLING_PLAN_PRICING, BILLING_PLAN_PRODUCT_LIMITS } from '@agiworkforce/types';
import {
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
  SURFACE_NAMES,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';
import { contactMailto } from '@/lib/legal-constants';

export const metadata = buildMetadata({
  title: 'Customers',
  description: `We print no customer name without written permission, so this page carries none. It works through three situations instead, each naming the surface it runs on, the mechanics behind it, the plan limit it meets, and the work it leaves to you. All three run on the CLI. ${CLI_AVAILABILITY_NOTE}`,
  path: '/customers',
  robots: { index: false, follow: true },
});

const PREMIUM_SCHEDULES = BILLING_PLAN_PRODUCT_LIMITS.premium.maxScheduledTasks;
const MAX_SCHEDULES = BILLING_PLAN_PRODUCT_LIMITS.max.maxScheduledTasks;

const HERO_TRANSCRIPT: TranscriptLine[] = [
  { kind: 'cmd', text: 'agi models status' },
  { kind: 'out', text: 'every local server it can reach, and the models on each' },
  { kind: 'dim', text: 'a base URL that is not loopback never gets a request built for it' },
  { kind: 'cmd', text: 'agi --daemon' },
  { kind: 'out', text: 'reads ~/.agiworkforce/triggers.json' },
  { kind: 'out', text: 'cron schedules, webhook endpoints, filesystem watchers' },
  { kind: 'dim', text: 'tools held: read_file, search_files, list_directory' },
  { kind: 'dim', text: 'anything mutating is denied outright' },
] as const;

const HERO_TRANSCRIPT_LABEL = 'Two commands quoted from the scenarios on this page';

const REFERENCE_PERMISSION_SUBJECT = 'Customer reference permission';

interface ScenarioMechanic {
  label: string;
  value: string;
}

interface Scenario {
  sector: string;
  title: string;
  problem: string;
  mechanics: ScenarioMechanic[];
  caveat: string;
  surface: string;
  status: string;
  note: string;
  href: string;
  hrefLabel: string;
}

const SCENARIOS: Scenario[] = [
  {
    sector: 'Engineering · Local mode',
    title: 'A team whose source cannot reach a third party',
    problem:
      'An NDA forbids sending this repository to an external model provider, which disqualifies most AI coding tools on the question of where inference happens, long before anyone gets to judge how well they answer.',
    mechanics: [
      {
        label: 'Model picker',
        value: `The CLI discovers each loopback runtime (${CLI_LOCAL_RUNTIMES.label}) and lists whatever models that server answers with.`,
      },
      {
        label: 'Server discovery',
        value:
          'agi models status names every local server it can reach and the models sitting on each. A base URL that is not loopback never gets a request built for it.',
      },
      {
        label: 'Billing',
        value:
          'No AGI account takes part, and a finished run reports no cost for a local model because there was nothing to bill.',
      },
      {
        label: 'Plan tier',
        value: `The ${BILLING_PLAN_PRICING['local-only'].label} plan tier is priced at zero and puts no cap on work you run against your own hardware.`,
      },
    ],
    caveat:
      'AGI supplies neither the hardware nor the weights, and a model you host will lose to a frontier hosted model on the hardest problems. That is capability traded for containment, and it is a trade you have to want.',
    surface: SURFACE_NAMES.cli,
    status: SURFACE_STATUS.cli,
    note: 'No AGI account takes part',
    href: '/local',
    hrefLabel: 'How Local mode works',
  },
  {
    sector: 'Consulting · Your key',
    title: 'A firm that charges model spend back to a client',
    problem:
      'Every engagement has to carry its own AI cost, and the firm will not put a platform vendor between itself and the invoice it has to justify line by line to the client paying it.',
    mechanics: [
      {
        label: 'Key storage',
        value:
          'The CLI writes the key into the operating system credential store, or into owner-only files on Linux or when the keyring is turned off, so one engagement’s key stays on the one machine that engagement runs from.',
      },
      {
        label: 'Request routing',
        value:
          'Requests reach the provider endpoint directly, so the usage lands on the firm’s own provider account and shows up on the firm’s own invoice.',
      },
      {
        label: 'Cost estimate',
        value:
          'The CLI estimates cost from the same catalog rate card it ships with, so the arithmetic behind a cost line is inspectable before a run starts.',
      },
      {
        label: 'Budget cap',
        value:
          '--max-budget-usd ends a run once estimated spend passes a ceiling you set, which keeps a runaway loop off a client’s bill.',
      },
      {
        label: 'Plan tier',
        value: `The ${BILLING_PLAN_PRICING.byok.label} plan tier is priced at zero, which leaves the provider invoice as the only bill in the arrangement.`,
      },
    ],
    caveat:
      'Per-client attribution comes out of your provider’s own billing tooling, one key or project per engagement. The number the CLI prints is an estimate from a local rate table; AGI never sees your invoice and writes no per-client spend report for you.',
    surface: SURFACE_NAMES.cli,
    status: SURFACE_STATUS.cli,
    note: 'No AGI charge on this route',
    href: '/byok',
    hrefLabel: 'How your own key works',
  },
  {
    sector: 'IT services · Unattended runs',
    title: 'A provider repeating the same checks across client estates',
    problem:
      'Overnight alert triage, certificate expiry sweeps, and ticket intake repeat across dozens of client environments, and doing them by hand makes coverage a function of headcount.',
    mechanics: [
      {
        label: 'Trigger sources',
        value:
          'agi --daemon reads ~/.agiworkforce/triggers.json and runs what it finds there: cron schedules, webhook endpoints, and filesystem watchers.',
      },
      {
        label: 'Tool scope',
        value:
          'An unattended session holds three tools: read_file, search_files, and list_directory. Anything mutating is denied outright, because no one is sitting at the prompt to refuse it.',
      },
      {
        label: 'Audit log',
        value:
          'Each firing writes one JSON record into ~/.agiworkforce/daemon-logs, restricted to its owner, with known secret patterns redacted out of the prompt and the response first.',
      },
      {
        label: 'Plan tier',
        value: `Run this on cloud instead and the gates change: Work needs ${BILLING_PLAN_PRICING.premium.label} or above, and scheduled tasks start on ${BILLING_PLAN_PRICING.premium.label}, capped at ${PREMIUM_SCHEDULES} there and ${MAX_SCHEDULES} on ${BILLING_PLAN_PRICING.max.label}.`,
      },
    ],
    caveat:
      'A trigger can read and report; it cannot edit a file or run a shell command, so remediation still lands on an engineer. You also have to write the runbook each trigger follows, because AGI will not discover your clients’ processes on your behalf.',
    surface: SURFACE_NAMES.cli,
    status: SURFACE_STATUS.cli,
    note: 'No AGI account required for this route',
    href: '/cli',
    hrefLabel: 'How the CLI runs unattended',
  },
];

const ROW_KIND = { cmd: 'command', out: 'plain', dim: 'soft' } as const;

export default function CustomersPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-customers-title">
        <div className={styles['heroWords']}>
          <p className="s-small s-soft">Customers</p>
          <h1 className="s-hero" id="agi-customers-title">
            Only written permission puts a name on this page.
          </h1>
          <p className="s-lead">
            Nobody has given us that permission yet, so there are no logos here, no testimonials,
            and no anonymised &ldquo;a leading bank&rdquo;.
          </p>
          <div className="s-actions">
            <Action href={WEB_ENTRY_HREF}>Try chat</Action>
            <Action href="/pricing" kind="line">
              See what a plan includes
            </Action>
          </div>
        </div>
        <NameWall subject={REFERENCE_PERMISSION_SUBJECT} />
      </section>

      <section id="scenarios" aria-labelledby="agi-customers-scenarios-title">
        <div className={`s-wrap ${styles['intro']}`}>
          <h2 className="s-h1" id="agi-customers-scenarios-title">
            Example workflows
          </h2>
          <div className={styles['introWords']}>
            <p>
              What stands in their place is three situations built entirely out of what the CLI does
              in the repository, with the part AGI declines to do written next to the part it does.
            </p>
            <p>
              {`None of these is a customer. Each is a configuration we have built, named down to the command that proves it: the surface it runs on, the mechanics underneath, the plan limit it meets, and the work it hands back to you. All three run on the CLI. ${CLI_AVAILABILITY_NOTE} The link under each scenario goes to the page that describes the behaviour in full.`}
            </p>
          </div>
        </div>
        <Reveal className={`s-wrap ${styles['terminal']}`}>
          <Term
            label={HERO_TRANSCRIPT_LABEL}
            shared
            status={<StatusLine access="Local" hints={false} />}
          >
            {HERO_TRANSCRIPT.map((line) => (
              <Row kind={ROW_KIND[line.kind]} key={line.text} indent={line.kind === 'cmd' ? 0 : 2}>
                {line.text}
              </Row>
            ))}
          </Term>
        </Reveal>

        {SCENARIOS.map((scenario) => (
          <article className={styles['case']} key={scenario.title}>
            <div className={`s-wrap ${styles['caseInner']}`}>
              <header className={styles['caseHead']}>
                <p className="s-small s-soft">{scenario.sector}</p>
                <h3 className="s-h2">{scenario.title}</h3>
                <p>{scenario.problem}</p>
                <p className="s-small s-soft">
                  {scenario.surface} · {scenario.status} · {scenario.note}
                </p>
                <Action href={scenario.href} kind="line" arrow>
                  {scenario.hrefLabel}
                </Action>
              </header>
              <div className={styles['caseFacts']}>
                <dl>
                  {scenario.mechanics.map((mechanic) => (
                    <div key={mechanic.label}>
                      <dt>{mechanic.label}</dt>
                      <dd>{mechanic.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className={styles['limit']}>
                  <strong>What it does not do.</strong> {scenario.caveat}
                </p>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section
        id="names-policy"
        className={styles['policy']}
        aria-labelledby="agi-customers-policy-title"
      >
        <div className={`s-wrap ${styles['policyInner']}`}>
          <h2 className="s-h1" id="agi-customers-policy-title">
            A name appears here only after someone has put it in writing.
          </h2>
          <p className="s-lead">
            We publish a customer name only with written permission, and we do not fall back on
            anonymised descriptions specific enough to identify someone who never agreed to be
            identified. Until a customer says yes in writing, this page stays exactly as you are
            reading it.
          </p>
        </div>
      </section>

      <section
        id="customers-close"
        className={`s-wrap ${styles['close']}`}
        aria-labelledby="agi-customers-close-title"
      >
        <h2 className="s-h2" id="agi-customers-close-title">
          We will ask you before your name ever appears here.
        </h2>
        <div className={styles['closeWords']}>
          <p>
            {`Chat is ${SURFACE_STATUS.web.toLowerCase()}. ${CLI_AVAILABILITY_NOTE} The download page shows what is published. If AGI earns a place in how you work and you are willing to say so in writing, this page will finally carry something other than worked examples.`}
          </p>
          <a className="s-btn" data-kind="dark" href={contactMailto(REFERENCE_PERMISSION_SUBJECT)}>
            Tell us we can use your name
          </a>
          <p className="s-small s-soft">Nothing on this page is a customer reference.</p>
        </div>
      </section>
    </SitePage>
  );
}

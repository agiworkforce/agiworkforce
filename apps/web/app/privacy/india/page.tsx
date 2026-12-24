import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Container,
  Ledger,
  Prose,
  Section,
  Stack,
  type LedgerRow,
} from '@/features/marketing/components/system';
import { PolicyContents } from '@shared/components/legal/PolicyContents';
import {
  CANONICAL_POLICY_ROUTES,
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  GRIEVANCE_OFFICER_NAME,
  GRIEVANCE_RESPONSE_TARGET_DAYS,
  LEGAL_ENTITY,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { CONSENT_PURPOSES, MARKETING_EMAIL_CONSENT_PURPOSE } from '@/lib/consent-purposes';
import { PUBLISHED_RETENTION_CRON_TIMES } from '@/lib/legal/published-cron-schedules';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'India: DPDP notice',
  description:
    'The notice required by the Digital Personal Data Protection Act, 2023: what personal data AGI processes, for which purposes, who it goes to, how to exercise your rights as a Data Principal, and the grievance contact.',
  path: '/privacy/india',
});

const SECTIONS = [
  '00 · Who is responsible',
  '01 · The mode decides what we hold',
  '02 · What we process, and for which purpose',
  '03 · The consent we ask for, one purpose at a time',
  '04 · Who else receives it',
  '05 · How long we keep it',
  '06 · Where it goes, and out of India',
  '07 · Your rights, and how each is handled',
  '08 · Grievance redressal',
  '09 · Children',
  '10 · Security and breach',
  '11 · Language, and changes',
] as const;

const MODES: readonly LedgerRow[] = [
  {
    label: 'Local',
    value: (
      <>
        Where it goes: from the CLI to Ollama or LM Studio on loopback. Nothing is transmitted to us
        and nothing is silently routed to BYOK or Cloud.
        <br />
        What we hold: nothing about the local model request. Desktop chat and the web app use Cloud;
        a Desktop local coding session runs the CLI and can use a model that Ollama or LM Studio
        serves on your computer.
      </>
    ),
  },
  {
    label: 'BYOK',
    value: (
      <>
        Where it goes: from your client straight to the provider you targeted, on your own API key.
        We are not in that request path.
        <br />
        What we hold: not the provider key or prompt traffic. BYOK is part of the CLI, which stores
        provider credentials in the operating system credential store, or in owner-only files on
        Linux or when the keyring is turned off, and calls the provider directly. The VS Code
        extension uses the CLI for BYOK. Desktop and web do not expose provider-key entry.
      </>
    ),
  },
  {
    label: 'Cloud',
    value: (
      <>
        Where it goes: through our gateway to the provider serving the model you selected, or, on
        the Free plan&rsquo;s default model, the provider AGI chooses for that turn.
        <br />
        What we hold: conversations, files, projects, memories, schedules and settings, so they sync
        across your devices.
      </>
    ),
  },
];

const PROCESSING: readonly LedgerRow[] = [
  {
    label: 'Email address, account identifier, authentication metadata',
    value: (
      <>
        Purpose: creating and securing your account. Optionally, the account choice &ldquo;
        {MARKETING_EMAIL_CONSENT_PURPOSE.label}&rdquo; is a separate box, shown when you first
        accept the terms after signing in, that you can leave unticked or turn off on its own. Held
        by our identity provider. We do not store your password. We also keep the outcome of the age
        check described in section 09, never the age itself. Basis: your request for the account;
        your consent for marketing email.
      </>
    ),
  },
  {
    label: 'Billing identifiers, plan, invoice metadata',
    value:
      'Purpose: taking payment and managing your subscription. Card details go to Stripe directly and never reach us. Basis: performing the paid service you signed up for.',
  },
  {
    label: 'Conversations, files, projects, memories (Cloud only)',
    value:
      'Purpose: running the assistant and syncing your work across your devices. Basis: providing the Cloud service you chose to use. Local and BYOK do not produce this data for us.',
  },
  {
    label: 'Error reports and performance traces (Sentry)',
    value:
      'Purpose: diagnosing crashes. Content-scrubbed, but a stable user id is retained so a crash can be tied to a session, so they are pseudonymous, not anonymous. Basis: your consent. Off until you turn it on.',
  },
  {
    label: 'Aggregated page views (Google Analytics 4)',
    value:
      'Purpose: understanding which parts of the product get used. Basis: your consent, recorded per purpose. The gate fails closed: if your choice cannot be read, analytics stays off.',
  },
  {
    label: 'Email address given for Enterprise access',
    value:
      'Purpose: discussing contract-scoped Enterprise access and additional Enterprise capabilities with you. Optionally, product updates: a separate box you can leave unticked or withdraw on its own. Basis: your consent, recorded before the address is stored.',
  },
  {
    label: 'Server logs and an append-only security audit log',
    value:
      'Purpose: debugging, preventing abuse, and investigating security incidents. Bearer tokens are redacted. Basis: keeping the service secure and available.',
  },
];

function consentRows(): LedgerRow[] {
  return CONSENT_PURPOSES.map((purpose) => ({
    label: purpose.label,
    value: (
      <>
        {purpose.description}
        <br />
        <span style={{ color: 'var(--agi-ink-2)' }}>
          {purpose.necessaryForRequest
            ? 'Required for the thing you asked for'
            : 'Optional, declining costs you nothing'}
        </span>
      </>
    ),
  }));
}

const RETENTION: readonly LedgerRow[] = [
  {
    label: 'Account and its content',
    value:
      'Kept while your account is active. A deletion request schedules erasure 24 hours later, and a daily scheduled job then carries it out and deletes your identity at our authentication provider. If an active legal hold covers your account, erasure waits until the hold is released.',
  },
  {
    label: 'Conversations (Cloud)',
    value:
      'Kept until you delete them or delete your account. There is no automatic expiry on ordinary conversations today, and we will not describe one until it runs.',
  },
  {
    label: 'Temporary chats',
    value: 'About 30 days, hard-deleted by a daily job unless a workspace legal hold covers them.',
  },
  {
    label: 'Deleted files',
    value: '30 days in the recently-deleted bin, then the underlying objects are removed.',
  },
  {
    label: 'Security audit log',
    value: `90 days. A scheduled job deletes older entries every night at ${PUBLISHED_RETENTION_CRON_TIMES.securityAuditLogs}.`,
  },
  {
    label: 'Consent records',
    value:
      'Kept for as long as the account exists, including withdrawn consents, because a record that consent was once held is the evidence this Act asks us to be able to produce. Erased with the account.',
  },
  {
    label: 'Early-access list email addresses',
    value: (
      <>
        <strong>No maximum age is enforced today.</strong> The address is removed on request via the
        grievance contact below. We will not publish a window until a job deletes them.
      </>
    ),
  },
  {
    label: 'Server logs and backups',
    value:
      'Vendor-governed. We do not operate a process that reaches into vendor snapshots to remove individual records, and we will not claim a number we do not set.',
  },
];

const RIGHTS: readonly LedgerRow[] = [
  {
    label: 'Access: a summary of your data and who it has been shared with',
    value: (
      <>
        Signed in, export your data from the account export endpoint at any time. It is rate limited
        and each export is recorded in the security audit log. The list of recipients is section 04
        and{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.subprocessors} className="agi-ds-link">
          /subprocessors
        </PageLink>
        ; the export does not enumerate them per record.
      </>
    ),
  },
  {
    label: 'Correction, completion and updating',
    value:
      'Profile and settings are editable in the product. For anything you cannot edit yourself, use the request form below and say what is wrong; we correct it.',
  },
  {
    label: 'Erasure',
    value:
      'Request account deletion in the product. Erasure is scheduled 24 hours later and then carried out by a daily job, unless an active legal hold covers your account, in which case it waits until the hold is released. You get no confirmation email. Cancellation is self-serve: sign back in and cancel from Settings > Account any time before erasure begins.',
  },
  {
    label: 'Withdraw consent',
    value: (
      <>
        <PageLink href={CANONICAL_POLICY_ROUTES.dataRights} className="agi-ds-link">
          /privacy/requests
        </PageLink>
        , per purpose, immediately, without contacting anyone, for consent held against your
        account. Consent you gave without an account, as on an early-access form, is withdrawn by a
        request on the form on that page.
      </>
    ),
  },
  {
    label: 'Grievance redressal',
    value:
      'Section 08. Use it before approaching the Data Protection Board: the Act expects you to have exhausted our route first.',
  },
  {
    label: 'Nominate someone to exercise your rights if you die or become incapacitated',
    value: (
      <>
        <strong>Not self-serve.</strong> There is no nomination field in the product today. Send the
        nomination to the grievance contact in section 08 and we will record it against your account
        manually. This is an open item, not a finished feature.
      </>
    ),
  },
];

export default function IndiaDpdpNoticePage() {
  return (
    <div data-design="agi" className="agi-ds-page" data-legal-review="pending-counsel">
      <Header />
      <main id="main-content">
        <Section id="hero" size="sm">
          <Stack gap="loose">
            <div>
              <p className="agi-ds-eyebrow">India · Digital Personal Data Protection Act, 2023</p>
              <h1 className="agi-ds-h1" id="agi-india-title">
                Notice to Data Principals in India.
              </h1>
            </div>
            <Prose size="lg">
              This is the itemised notice the DPDP Act requires us to give you before we process
              your personal data. It sits alongside the{' '}
              <PageLink href={CANONICAL_POLICY_ROUTES.privacy} className="agi-ds-link">
                main privacy policy
              </PageLink>
              , which describes the same processing in more detail;{' '}
              <strong>where the two differ on your rights in India, this page governs.</strong> Last
              updated: <RelativeDate date={POLICY_LAST_UPDATED.indiaPrivacy} />. Cloud is in public
              alpha. <PolicyVersionsLink policy="indiaPrivacy" />
            </Prose>
          </Stack>
        </Section>

        <Container>
          <div className="agi-ds-sticky-scene">
            <div className="agi-ds-sticky-pane">
              <PolicyContents sections={SECTIONS} />
            </div>
            <div className="agi-ds-sticky-flow">
              <Section id="s-00" labelledBy="agi-india-00-title" rule>
                <Stack gap="tight">
                  <h2 className="agi-ds-h2" id="agi-india-00-title">
                    00 &middot; Who is responsible.
                  </h2>
                  <Prose>
                    {LEGAL_ENTITY}, {NOTICE_ADDRESS}, is the <strong>Data Fiduciary</strong> for the
                    processing described here: it decides why and how your personal data is
                    processed. You are the <strong>Data Principal</strong>. AGI has no establishment
                    in India and no data centre in India, and it does not offer to keep your data in
                    India, which section 06 explains.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-01" labelledBy="agi-india-01-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-india-01-title">
                      01 &middot; The mode decides what we hold.
                    </h2>
                    <Prose>
                      Most of this notice depends on which mode you run, because Local, BYOK and
                      Cloud are separate trust boundaries and your data goes to genuinely different
                      places in each. Read this first.
                    </Prose>
                  </div>
                  <Ledger caption="Trust boundaries" rows={MODES} />
                </Stack>
              </Section>

              <Section id="s-02" labelledBy="agi-india-02-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-india-02-title">
                      02 &middot; What we process, and for which purpose.
                    </h2>
                    <Prose>
                      The Act requires the purpose to be specific and the data to be limited to what
                      that purpose needs. Each row below is one purpose, not a category we might
                      later reuse.
                    </Prose>
                  </div>
                  <Ledger caption="Processing purposes" rows={PROCESSING} />
                  <Prose size="sm">
                    <strong>What we do not do with it.</strong> AGI does not train AGI-owned models
                    on your prompts, responses or files. We run no advertising, set no advertising
                    cookies, and do not sell or share personal data for cross-context behavioural
                    advertising.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-03" labelledBy="agi-india-03-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-india-03-title">
                      03 &middot; The consent we ask for, one purpose at a time.
                    </h2>
                    <Prose>
                      Consent under this Act has to be specific, unbundled, and given by a clear
                      affirmative action. New optional choices start unticked, and an optional
                      purpose never blocks a necessary one. Decisions are recorded against the
                      revision of the privacy notice that was on screen. On the early-access forms
                      this includes the boxes you leave unticked; a marketing email box you leave
                      unticked when you first accept the terms records no decision. These are the
                      purposes we ask about:
                    </Prose>
                  </div>
                  <Ledger caption="Consent purposes" rows={consentRows()} />
                  <Prose size="sm">
                    For consent held against your account, withdrawing is as easy as giving: change
                    any of them at{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.dataRights} className="agi-ds-link">
                      /privacy/requests
                    </PageLink>
                    , with no email and no support ticket. Consent you gave without an account, as
                    on an early-access form, is withdrawn by a request on the form on that page.
                    Withdrawal stops the future processing that depended on it; it does not undo
                    processing that already lawfully happened, and it does not delete your account.
                    That is a separate request on the same page.{' '}
                    <strong>
                      AGI is not registered with a Consent Manager under section 6(7), so consent is
                      given to us directly rather than through one.
                    </strong>
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-04" labelledBy="agi-india-04-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-india-04-title">
                    04 &middot; Who else receives it.
                  </h2>
                  <Prose>
                    The published list, with what each one receives and where it runs, is at{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.subprocessors} className="agi-ds-link">
                      /subprocessors
                    </PageLink>
                    . In summary: an identity provider holds your login, Stripe holds your payments,
                    our hosting and database vendors hold what you store in Cloud, object storage
                    holds your files, and error/analytics vendors receive only what section 02
                    describes and only with your consent.
                  </Prose>
                  <Prose size="sm">
                    <strong>
                      An earlier version of this notice said that list was incomplete.
                    </strong>{' '}
                    It named an email provider, a video-generation provider, a geocoding service and
                    the Apple and Google store APIs as recipients missing from it. The email,
                    video-generation and geocoding providers and Google&rsquo;s purchase
                    verification API are on the list now, and the corrections are recorded on that
                    page. Apple was named in error: purchases on iOS are verified on our own servers
                    and nothing is sent to Apple. If your decision to use this service depends on
                    the full recipient list, ask the grievance contact in section 08 before you sign
                    up.
                  </Prose>
                  <Prose size="sm">
                    <strong>Model providers.</strong> In Cloud, the prompt and any attached content
                    go to the provider serving the model you selected, and for routed models the
                    request passes through OpenRouter. On the Free plan, a chat on the default model
                    goes to OpenAI. A Free account may also pick a model from Anthropic or Qwen; a
                    chat on that Qwen model goes through OpenRouter to Alibaba Cloud, which
                    processes it in its US East region. No model on the free models list is served
                    while Alibaba Cloud Model Studio&rsquo;s own route is held under review. The
                    reply shows the model that answered. Those providers handle that content under
                    their own terms and data-use policies; our no-training statement is about
                    AGI-owned models and is not a promise on their behalf. In BYOK the request goes
                    from your client straight to the provider on your key, governed by your own
                    account with them. In Local, none of them are contacted.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-05" labelledBy="agi-india-05-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-india-05-title">
                      05 &middot; How long we keep it.
                    </h2>
                    <Prose>
                      The Act requires erasure once the purpose is no longer being served, unless
                      retention is required by law. Every row below is a job or a mechanism that
                      exists in the product, and the ones we do not control are named as such. The
                      full schedule, including billing records, is section 05 of the{' '}
                      <PageLink href={CANONICAL_POLICY_ROUTES.privacy} className="agi-ds-link">
                        privacy policy
                      </PageLink>
                      .
                    </Prose>
                  </div>
                  <Ledger caption="Retention" rows={RETENTION} />
                </Stack>
              </Section>

              <Section id="s-06" labelledBy="agi-india-06-title" rule>
                <Stack gap="tight">
                  <h2 className="agi-ds-h2" id="agi-india-06-title">
                    06 &middot; Where it goes, and out of India.
                  </h2>
                  <Prose>
                    <strong>
                      Our primary database and sign-in service are in the United States.
                    </strong>{' '}
                    The other providers that receive your data are listed on{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.subprocessors} className="agi-ds-link">
                      /subprocessors
                    </PageLink>{' '}
                    with the region each one gives; several are listed as Global edge, and some are
                    outside the United States. AGI does not offer data residency in India, so using
                    this service means your personal data leaves India. The Act permits transfer
                    outside India except to territories the Central Government restricts by
                    notification; whether any notification affects a country your data goes to is a
                    question of the live notification list on the date you read this, and we will
                    not assert an answer to it here. If you need Indian data residency, we do not
                    have it, and you should not sign up expecting it.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-07" labelledBy="agi-india-07-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-india-07-title">
                    07 &middot; Your rights, and how each is handled.
                  </h2>
                  <Ledger caption="Your rights" rows={RIGHTS} />
                  <Prose size="sm">
                    The Act also places duties on you: do not impersonate someone else when giving
                    your data, do not suppress material information when it is legally required, and
                    do not file false or frivolous grievances.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-08" labelledBy="agi-india-08-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-india-08-title">
                    08 &middot; Grievance redressal.
                  </h2>
                  <Stack gap="tight">
                    <h3 className="agi-ds-h3">{GRIEVANCE_OFFICER_NAME}</h3>
                    <Prose size="sm">
                      Email{' '}
                      <a
                        href={contactMailto(CONTACT_SUBJECTS.dpdpGrievance)}
                        className="agi-ds-link"
                      >
                        {CONTACT_EMAIL}
                      </a>{' '}
                      with the subject line &ldquo;{CONTACT_SUBJECTS.dpdpGrievance}&rdquo;, or post
                      to {LEGAL_ENTITY}, {NOTICE_ADDRESS}. We aim to respond within{' '}
                      {GRIEVANCE_RESPONSE_TARGET_DAYS} days.{' '}
                      <strong>
                        That target is our commitment, not a statutory deadline we are quoting.
                      </strong>
                    </Prose>
                  </Stack>
                  <Prose size="sm">
                    Subject-line routing is used because this is the one mailbox proven to receive
                    mail; a dedicated grievance address is not provisioned, and we would rather
                    publish a working inbox than a dedicated one that bounces. If our response does
                    not resolve it, you may complain to the Data Protection Board of India.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-09" labelledBy="agi-india-09-title" rule ground="2">
                <Stack gap="tight">
                  <h2 className="agi-ds-h2" id="agi-india-09-title">
                    09 &middot; Children.
                  </h2>
                  <Prose>
                    Under this Act a child is anyone under 18, and processing a child&rsquo;s data
                    requires verifiable consent from a parent or lawful guardian. AGI is not offered
                    to anyone under {ACCOUNT_MINIMUM_AGE}, as the{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.terms} className="agi-ds-link">
                      terms
                    </PageLink>{' '}
                    say, so we do not ask a parent or guardian to consent for anyone. On the web a
                    new account is asked its age in years as soon as it is created, and an existing
                    account with no decision at its next sign-in; neither can use AGI while the age
                    given is under {ACCOUNT_MINIMUM_AGE}. The phone app checks before anything else,
                    Local mode included, and asks the operating system where it can answer. Our
                    server keeps only the outcome of the check, never the age, as section 09 of the{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.privacy} className="agi-ds-link">
                      privacy policy
                    </PageLink>{' '}
                    sets out. <strong>We do not perform age verification.</strong> Apart from a
                    phone&rsquo;s age range, the age is whatever is typed, so a child who gives a
                    false age is not detected. Whether a declared age is enough under this Act is
                    tracked as an open item. If you believe we hold a child&rsquo;s personal data,
                    use the grievance contact above and we will delete it. We do not run behavioural
                    advertising or tracking directed at children in any mode.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-10" labelledBy="agi-india-10-title" rule>
                <Stack gap="tight">
                  <h2 className="agi-ds-h2" id="agi-india-10-title">
                    10 &middot; Security and breach.
                  </h2>
                  <Prose>
                    We are required to protect your data with reasonable security safeguards, and to
                    notify the Data Protection Board and every affected Data Principal if there is a
                    breach. Our operational posture is at{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.security} className="agi-ds-link">
                      /security
                    </PageLink>
                    . The internal procedure for a breach (who declares it, what goes in the Board
                    notification, and what you would receive) is written down and runs against a
                    72-hour clock. It has not yet been rehearsed. The product sends email to one
                    account at a time, and no procedure for emailing a set of affected users has
                    been built or exercised, so a user-facing breach notice would be delivered as an
                    in-product message and at a dated public address rather than by email, with
                    direct email only where we hold your address and a person sends it by hand.
                    Neither that in-product notice nor that public page exists as a built feature
                    today; they would be put up during the incident. We would rather tell you that
                    now than discover it during an incident.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-11" labelledBy="agi-india-11-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-india-11-title">
                    11 &middot; Language, and changes.
                  </h2>
                  <Prose>
                    This notice is published in English. The Act entitles you to it in any language
                    in the Eighth Schedule to the Constitution; translations are not yet published,
                    and that is an open item. The current version is always at this URL with the
                    revision date at the top, and material changes are recorded on{' '}
                    <PageLink href="/changelog" className="agi-ds-link">
                      /changelog
                    </PageLink>
                    . No mailing path for policy changes exists in the product, so we do not promise
                    emailed notice of a change.
                  </Prose>
                  <ButtonRow>
                    <Button href={CANONICAL_POLICY_ROUTES.dataRights} variant="secondary">
                      Exercise your rights
                    </Button>
                    <Button href={CANONICAL_POLICY_ROUTES.privacy} variant="secondary">
                      Full privacy policy
                    </Button>
                    <Button href={CANONICAL_POLICY_ROUTES.subprocessors} variant="secondary">
                      Subprocessors
                    </Button>
                    <Button href={CANONICAL_POLICY_ROUTES.security} variant="secondary">
                      Security
                    </Button>
                  </ButtonRow>
                </Stack>
              </Section>
            </div>
          </div>
        </Container>
      </main>
      <MarketingFooter />
    </div>
  );
}

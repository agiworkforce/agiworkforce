import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import {
  ACCOUNT_MINIMUM_AGE,
  PURCHASED_CREDIT_EXPIRY_RULES,
  WEB_PURCHASED_CREDIT_EXPIRY_RULE,
} from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { PolicyContents } from '@shared/components/legal/PolicyContents';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import {
  Container,
  Ledger,
  Prose,
  Section,
  Stack,
  type LedgerRow,
} from '@/features/marketing/components/system';
import {
  ARBITRATION_FORUM,
  CANONICAL_POLICY_ROUTES,
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  GOVERNING_LAW,
  GRIEVANCE_OFFICER_NAME,
  LEGAL_ENTITY,
  LEGAL_ENTITY_DESCRIPTOR,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  VENUE,
  contactMailto,
} from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { RelativeDate } from '@shared/components/RelativeDate';

function regionName(country: string): string {
  return new Intl.DisplayNames('en-US', { type: 'region' }).of(country) ?? country;
}

export const metadata = buildMetadata({
  title: 'Terms of service',
  description:
    'Terms of service for AGI · eligibility, licence, your content, AI output, Cloud alpha status, payment and auto-renewal, suspension, liability, and dispute resolution.',
  path: '/terms',
});

const MATERIAL_TERMS_NOTICE_DAYS = 30;

const SECTIONS = [
  { label: 'Definitions', id: 's-definitions' },
  '01 · Who these terms are with',
  '02 · Eligibility and age',
  '03 · Licence',
  '04 · Your account',
  '05 · Your content, and what we may do with it',
  '06 · Cloud is in public alpha',
  '07 · Acceptable use',
  '08 · AI output: no reliance',
  '09 · Third-party services and connectors',
  '10 · Payment, taxes, and auto-renewal',
  '11 · Suspension',
  '12 · Termination and what happens to your data',
  '13 · Export control and sanctions',
  '14 · Intellectual property complaints',
  '15 · Warranty disclaimer and limitation of liability',
  '16 · Indemnification',
  '17 · Governing law, arbitration, and disputes',
  '18 · General',
  '19 · Data protection',
  '20 · Contact',
] as const;

const PROVIDER_TERMS = [
  { name: 'OpenRouter', href: 'https://openrouter.ai/terms' },
  { name: 'OpenAI', href: 'https://openai.com/policies/service-terms/' },
  { name: 'Anthropic', href: 'https://www.anthropic.com/legal/commercial-terms' },
  { name: 'CheaperInference', href: 'https://www.cheaperinference.com/legal/terms' },
  {
    name: 'DeepSeek',
    href: 'https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html',
  },
  {
    name: 'Qwen Cloud (Alibaba Cloud Model Studio)',
    href: 'https://www.alibabacloud.com/help/en/legal/latest/alibaba-cloud-international-website-product-terms-of-service-v-3-8-0',
  },
  { name: 'Moonshot AI (Kimi API)', href: 'https://platform.kimi.ai/docs/agreement/modeluse' },
  { name: 'Z.ai', href: 'https://chat.z.ai/legal-agreement/terms-of-service' },
  { name: 'MiniMax', href: 'https://platform.minimax.io/protocol/terms-of-service' },
  { name: 'Experiential Labs', href: 'https://platform.experientiallabs.ai/terms' },
] as const;

const GENERAL_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Order of precedence',
    value:
      'A master services agreement or order form signed by both parties prevails over these terms for the customer it covers. Otherwise these terms prevail, except that the DPA prevails on data protection matters. Terms in a purchase order or vendor portal that we have not signed have no effect.',
  },
  {
    label: 'Changes',
    value: (
      <>
        We may update these terms. The current version is always at this URL with a revision date,
        and material changes are recorded on{' '}
        <PageLink href="/changelog" className="agi-ds-link">
          /changelog
        </PageLink>
        . No mailing path in this product can reach an arbitrary list of customers, so we do not
        promise emailed notice. A material change takes effect no sooner than{' '}
        {MATERIAL_TERMS_NOTICE_DAYS} days after it is posted here. Until that day an account that
        accepted the earlier version keeps working under it. From that day the product asks the
        account to accept the new version before it can chat. Any other change takes effect when it
        is posted. Continued use after a revision takes effect means you accept it; if you do not,
        stop using the service and cancel.
      </>
    ),
  },
  {
    label: 'Notices',
    value: (
      <>
        Notices to you are given in the product or posted at this URL. Notices to us must be sent to{' '}
        <a href={contactMailto()} className="agi-ds-link">
          {CONTACT_EMAIL}
        </a>{' '}
        and, where a signed agreement requires written notice, also to {LEGAL_ENTITY},{' '}
        {NOTICE_ADDRESS}.
      </>
    ),
  },
  {
    label: 'Assignment',
    value:
      'You may not assign these terms without our written consent. We may assign them to an affiliate or in connection with a merger, acquisition, or sale of assets.',
  },
  {
    label: 'Force majeure',
    value:
      'Neither party is liable for failure to perform caused by events beyond its reasonable control, excluding payment obligations.',
  },
  {
    label: 'Severability and waiver',
    value:
      'If a provision is unenforceable, it is limited to the minimum extent necessary and the rest remains in force. Failure to enforce a provision is not a waiver of it.',
  },
  {
    label: 'Entire agreement',
    value:
      'These terms, together with the acceptable use policy, privacy policy and DPA, are the entire agreement between us about AGI and supersede prior discussions. Neither party relies on any statement not set out in them.',
  },
  {
    label: 'No third-party beneficiaries',
    value: 'Nobody other than the parties may enforce these terms.',
  },
];

const DATA_PROTECTION_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Data principals in India',
    value: (
      <>
        If India&rsquo;s Digital Personal Data Protection Act, 2023 applies to our processing of
        your personal data, the notice at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.indiaPrivacy} className="agi-ds-link">
          /privacy/india
        </PageLink>{' '}
        governs your rights, and it prevails over the general privacy policy where the two differ.
        It states plainly which of those rights are self-serve today and which are not.
      </>
    ),
  },
  {
    label: 'Consent, and withdrawing it',
    value: (
      <>
        Where we rely on your consent, we ask for it per purpose, we record the decision against the
        revision of the notice you were shown, and you can withdraw any of it at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.dataRights} className="agi-ds-link">
          /privacy/requests
        </PageLink>
        . Withdrawing an optional consent never costs you access to anything you did not withdraw.
        Withdrawal applies going forward and does not undo processing that already lawfully
        happened.
      </>
    ),
  },
  {
    label: 'Data you submit about other people',
    value:
      "If you invite a colleague, provision users from your directory, or upload content containing someone else's personal data, you confirm you are entitled to give it to us for that purpose, including having given any notice or obtained any consent their law requires. We do not contact those individuals to obtain it on your behalf, and nothing in the product does so today.",
  },
  {
    label: 'Security and breach',
    value: (
      <>
        We maintain security safeguards described at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.security} className="agi-ds-link">
          /security
        </PageLink>
        , and we operate a written incident procedure with a 72-hour clock for regulator
        notification where a law requires one. No safeguard is a guarantee, and we do not claim one.
      </>
    ),
  },
  {
    label: 'Where your data is processed',
    value:
      'Our primary database and sign-in service are in the United States. The other providers that receive your data, and the region each one gives, are listed at /subprocessors; several are listed as Global edge. We do not offer data residency in India or in the EU/UK, so using the service means your personal data is transferred to and processed in the United States and by the providers on that list. If residency is a requirement for you, we do not meet it.',
  },
  {
    label: 'Complaints',
    value: (
      <>
        Raise a data protection complaint with the {GRIEVANCE_OFFICER_NAME} by emailing{' '}
        <a href={contactMailto(CONTACT_SUBJECTS.dpdpGrievance)} className="agi-ds-link">
          {CONTACT_EMAIL}
        </a>{' '}
        with the subject line &ldquo;{CONTACT_SUBJECTS.dpdpGrievance}&rdquo;. This route is
        available to you regardless of the dispute-resolution and arbitration terms above, which do
        not apply to it.
      </>
    ),
  },
];

const DEFINITIONS_LEDGER: readonly LedgerRow[] = [
  {
    label: 'AGI',
    value: `The software and hosted service described in these terms, operated by ${LEGAL_ENTITY}.`,
  },
  {
    label: 'You',
    value:
      'The person who accepts these terms, or the organisation on whose behalf they are accepted.',
  },
  {
    label: 'Local',
    value: 'Running AGI entirely on your own device. Nothing is sent to us in this mode.',
  },
  {
    label: 'BYOK',
    value:
      'Bring your own key: using your own account and API key with a third-party model provider.',
  },
  {
    label: 'Cloud',
    value: `The hosted, metered inference capacity ${LEGAL_ENTITY} operates. Currently in public alpha.`,
  },
  {
    label: 'Content',
    value: 'Prompts, files, and other material you submit to AGI.',
  },
  {
    label: 'Output',
    value: 'Material a model generates in response to your content.',
  },
  {
    label: 'Provider',
    value:
      'A third-party AI company, such as Anthropic, OpenAI, or Google, whose model serves a Cloud or BYOK request.',
  },
];

export default function TermsPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-terms-title"
          eyebrow="Legal"
          title="Terms of service."
          lede={
            <>
              These terms govern your use of AGI.{' '}
              <strong>
                By installing the software or creating an account you accept them. Cloud is in
                public alpha; section 06 says what that means for what you can rely on.
              </strong>{' '}
              Last updated: <RelativeDate date={POLICY_LAST_UPDATED.terms} />.{' '}
              <PolicyVersionsLink policy="terms" />
            </>
          }
          ctas={[]}
        />

        <Container>
          <div className="agi-ds-sticky-scene">
            <div className="agi-ds-sticky-pane">
              <PolicyContents
                sections={SECTIONS}
                intro="Sections 15 and 17 limit our liability and require arbitration. They are the ones to read before you accept, so they are named here rather than left to be found."
              />
            </div>
            <div className="agi-ds-sticky-flow">
              <Section id="s-definitions" labelledBy="agi-terms-definitions-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-definitions-title">
                    Definitions
                  </h2>
                  <Ledger caption="Definitions" rows={DEFINITIONS_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-01" labelledBy="agi-terms-s01-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s01-title">
                    01 · Who these terms are with
                  </h2>
                  <Prose>
                    These terms are an agreement between you (and, where you accept on behalf of an
                    organisation, that organisation) and {LEGAL_ENTITY}, {LEGAL_ENTITY_DESCRIPTOR}.
                    They incorporate the{' '}
                    <PageLink href="/acceptable-use" className="agi-ds-link">
                      acceptable use policy
                    </PageLink>
                    , the{' '}
                    <PageLink href="/privacy" className="agi-ds-link">
                      privacy policy
                    </PageLink>
                    , and, where AGI processes personal data on your behalf, the{' '}
                    <PageLink href="/dpa" className="agi-ds-link">
                      data processing addendum
                    </PageLink>
                    .
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-02" labelledBy="agi-terms-s02-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s02-title">
                    02 · Eligibility and age
                  </h2>
                  <Prose>
                    AGI is for adults. You must be at least {ACCOUNT_MINIMUM_AGE} years old to
                    create an account or use AGI, or older where the law of the place you live sets
                    a higher age to agree to these terms. AGI is not offered to anyone younger, and
                    no one may accept these terms on behalf of someone under {ACCOUNT_MINIMUM_AGE}.
                  </Prose>
                  <Prose>
                    On the web, a new account is asked its age in years as soon as it is created.
                    The rule applies to every account, including one created before this version of
                    these terms: an account with no decision on record that its holder is{' '}
                    {ACCOUNT_MINIMUM_AGE} or over is asked its age, when it is created or at its
                    next sign-in, and it cannot use AGI until it gives an age of{' '}
                    {ACCOUNT_MINIMUM_AGE} or over. While it is asked, or if it is refused, its
                    settings and billing stay open, so it can still export its data, delete the
                    account and manage or cancel its subscription. Where chat without an account is
                    offered, it asks your age in years once in each browser before your first
                    message, and stays closed to anyone who gives an age under {ACCOUNT_MINIMUM_AGE}
                    .
                  </Prose>
                  <Prose>
                    We do not verify the age you give. It is your own statement, except on a phone
                    whose operating system reports an age range, where that range is used. If we
                    learn that an account holder is under {ACCOUNT_MINIMUM_AGE}, the account can no
                    longer use AGI and a later answer does not reopen it; contact us if you believe
                    that is a mistake. What we keep about the check is set out in section 09 of the{' '}
                    <PageLink href="/privacy#s-09" className="agi-ds-link">
                      privacy policy
                    </PageLink>
                    .
                  </Prose>
                  <Prose>
                    If you accept these terms for an organisation, you represent that you are
                    authorised to bind it. You must not use AGI if you are barred from doing so
                    under the laws of your country or the United States.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-03" labelledBy="agi-terms-s03-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s03-title">
                    03 · Licence
                  </h2>
                  <Prose>
                    {LEGAL_ENTITY} grants you a non-exclusive, non-transferable, revocable licence
                    to install and use AGI on devices you own or control, and to access the hosted
                    service, subject to these terms. The software and the service are proprietary;
                    you may not redistribute, sublicence, decompile, or reverse-engineer them except
                    as applicable law expressly permits. All rights not granted are reserved.
                  </Prose>
                  <Prose>
                    <strong>Our name and marks.</strong> The names &ldquo;AGI Workforce&rdquo; and
                    &ldquo;AGI&rdquo; as used for this product, the AGI mark, and our other names
                    and logos belong to {LEGAL_ENTITY}. These terms give you no licence to use them.
                    You need our written permission to use them, except to refer to the product
                    accurately by name. Do not use them in a way that suggests we sponsor, endorse,
                    or are affiliated with you or your work, and do not alter the mark. The{' '}
                    <PageLink href="/press" className="agi-ds-link">
                      press page
                    </PageLink>{' '}
                    has the logo files and the rules for using them.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-04" labelledBy="agi-terms-s04-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s04-title">
                    04 · Your account
                  </h2>
                  <Prose>
                    You are responsible for keeping your account credentials and provider API keys
                    secure, and for the activity that occurs through your account. The CLI stores
                    provider credentials in your operating system credential store, or in owner-only
                    files on Linux or when the keyring is turned off; Cloud does not receive those
                    keys. See the{' '}
                    <PageLink href="/byok" className="agi-ds-link">
                      BYOK posture
                    </PageLink>
                    . Tell us promptly if you believe your account has been compromised.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-05" labelledBy="agi-terms-s05-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s05-title">
                    05 · Your content, and what we may do with it
                  </h2>
                  <Prose>
                    <strong>You own your content.</strong> Prompts, files, projects, code and other
                    material you submit remain yours, as does the output generated for you, to the
                    extent it is capable of ownership. You grant {LEGAL_ENTITY} a worldwide,
                    non-exclusive, royalty-free licence to host, store, transmit, display and
                    process that content <em>solely to operate the service for you</em>, including
                    transmitting prompt content to the model provider serving the model you select,
                    or, for the Free plan&rsquo;s default model, the provider AGI chooses for that
                    turn. That licence ends when the content is deleted, subject to the deletion
                    mechanics in section 12.
                  </Prose>
                  <Prose>
                    We do not train AGI-owned models on your content. You are responsible for having
                    the rights to what you submit and for not submitting content you are
                    contractually or legally barred from disclosing.
                  </Prose>
                  <Prose>
                    <strong>Cloud providers.</strong> To provide inference, we send prompts and
                    attached content to the provider serving the model you select and receive its
                    response; for routed models, the request passes through OpenRouter. On the Free
                    plan, a chat on the default model goes to OpenAI. A Free account may also pick a
                    model from Anthropic or Qwen; a chat on that Qwen model goes through OpenRouter
                    to Alibaba Cloud, which processes it in its US East region. No model on the free
                    models list is served while Alibaba Cloud Model Studio&rsquo;s own route is held
                    under review. The reply shows the model that answered. Those third parties
                    handle that content under their applicable terms and data-use policies. Our
                    statement that AGI does not train AGI-owned models is not a promise about a
                    third party&rsquo;s handling. The current provider list is published at{' '}
                    <PageLink href="/subprocessors" className="agi-ds-link">
                      /subprocessors
                    </PageLink>
                    .
                  </Prose>
                  <Prose>
                    <strong>Provider terms to review.</strong> The following links lead to the
                    providers&rsquo; current published API or platform terms. They do not mean every
                    provider handles every request. Check the provider and route shown for the model
                    you select; a gateway and the serving provider may both handle your content. If
                    you use BYOK, your own provider account and its terms also apply.
                  </Prose>
                  <ul className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                    {PROVIDER_TERMS.map(({ name, href }) => (
                      <li key={name}>
                        <a href={href} className="agi-ds-link">
                          {name}
                        </a>
                      </li>
                    ))}
                  </ul>
                  <Prose>
                    <strong>Feedback.</strong> If you send us suggestions or feedback, we may use
                    them without restriction or obligation to you. You are not required to send
                    feedback.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-06" labelledBy="agi-terms-s06-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s06-title">
                    06 · Cloud is in public alpha
                  </h2>
                  <Prose>
                    Cloud is offered as a <strong>public alpha</strong>. It is open by default, but
                    it may change, break, lose features, or be discontinued, and capacity and model
                    availability may vary. No service level agreement applies to it during alpha;
                    the targets published at{' '}
                    <PageLink href="/sla" className="agi-ds-link">
                      /sla
                    </PageLink>{' '}
                    are stated intentions for general availability, not commitments you can enforce
                    today. Do not build a production dependency on Cloud without accepting that.
                    Local and BYOK modes run on your own device and your own provider account
                    respectively, and are not affected by this section.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-07" labelledBy="agi-terms-s07-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s07-title">
                    07 · Acceptable use
                  </h2>
                  <Prose>
                    AGI can execute code, act on accounts you connect, and run unattended on a
                    schedule. The{' '}
                    <PageLink href="/acceptable-use" className="agi-ds-link">
                      acceptable use policy
                    </PageLink>{' '}
                    sets out what you must not do with those capabilities, what your obligations are
                    when the agent acts on your behalf, and what we do about violations. It is part
                    of these terms and breaching it is a breach of this agreement.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-08" labelledBy="agi-terms-s08-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s08-title">
                    08 · AI output: no reliance
                  </h2>
                  <Prose>
                    AGI produces output using machine-learning models. That output{' '}
                    <strong>can be inaccurate, incomplete, outdated, or entirely fabricated</strong>
                    , including code, citations, figures, and statements about the world. It is not
                    professional advice. Do not rely on it for legal, medical, financial,
                    safety-critical, or other consequential decisions without independent
                    verification by a qualified human. Similar prompts may produce different output
                    for different users, and output is not guaranteed to be unique to you. You are
                    responsible for reviewing output before you act on it or ship it.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-09" labelledBy="agi-terms-s09-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s09-title">
                    09 · Third-party services and connectors
                  </h2>
                  <Prose>
                    When you connect a third-party account, you authorise AGI to act with the
                    permissions you grant. Your use of that third party remains governed by your
                    agreement with them, and they may suspend or revoke your access independently of
                    us. We are not responsible for a third-party service&rsquo;s availability,
                    accuracy, security, or changes to its interfaces.
                  </Prose>
                  <Prose>
                    <strong>BYOK.</strong> When you bring your own API key for a provider such as
                    Anthropic, OpenAI or Google, your use of that provider is governed by{' '}
                    <em>their</em> terms, not ours. Provider billing and data handling are between
                    you and them; AGI does not process those payments and does not sit in the
                    request path.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-10" labelledBy="agi-terms-s10-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s10-title">
                    10 · Payment, taxes, and auto-renewal
                  </h2>
                  <Prose>
                    Paid subscriptions are billed in advance through Stripe, our payment processor,
                    or the applicable app store, at the price and billing period shown at{' '}
                    <PageLink href="/pricing" className="agi-ds-link">
                      /pricing
                    </PageLink>{' '}
                    or in your order form when you subscribe. <strong>Auto-renewal:</strong>{' '}
                    subscriptions renew automatically at the end of each billing period until you{' '}
                    <PageLink href="/settings/billing" className="agi-ds-link">
                      cancel
                    </PageLink>
                    . Cancelling stops the next renewal; access continues through the period you
                    have paid for, and the current period is not automatically refunded. Refund
                    terms are at{' '}
                    <PageLink href="/refund-policy" className="agi-ds-link">
                      /refund-policy
                    </PageLink>
                    .
                  </Prose>
                  <Prose>
                    Prices exclude taxes unless stated otherwise; you are responsible for applicable
                    sales, use, VAT, GST and similar taxes, excluding taxes on our income. We may
                    change pricing with 30 days&rsquo; notice posted on{' '}
                    <PageLink href="/pricing" className="agi-ds-link">
                      /pricing
                    </PageLink>{' '}
                    and{' '}
                    <PageLink href="/changelog" className="agi-ds-link">
                      /changelog
                    </PageLink>
                    ; an existing annual subscription keeps its price through the end of its current
                    term. Purchases made through an app store are also subject to that store&rsquo;s
                    terms, and refunds for them are handled by the store.
                  </Prose>
                  <Prose>
                    <strong>Purchased credits.</strong> Credits you buy on the web expire{' '}
                    {WEB_PURCHASED_CREDIT_EXPIRY_RULE.months} months after purchase
                    {PURCHASED_CREDIT_EXPIRY_RULES.map(
                      (rule) =>
                        `, or ${rule.months} months after purchase when bought in ${regionName(rule.country)}`,
                    ).join('')}
                    . Credits you buy through the App Store or Google Play do not expire. Before
                    credits bought on the web expire, you get a reminder{' '}
                    {WEB_PURCHASED_CREDIT_EXPIRY_RULE.reminderDays} days ahead
                    {PURCHASED_CREDIT_EXPIRY_RULES.map(
                      (rule) =>
                        `, or ${rule.reminderDays} days ahead for credits bought in ${regionName(rule.country)}`,
                    ).join('')}
                    . Expired credits can no longer be used.
                  </Prose>
                  <Prose>
                    <strong>If a payment fails.</strong> While a subscription payment is overdue,
                    the paid features of your plan are switched off and your account runs with the
                    Free plan&rsquo;s limits. There is no grace period. You see a notice in the
                    product asking you to update your payment method, and we do not promise an
                    email. Stripe retries the charge on its own schedule, and these terms do not
                    promise a number of retries. When a payment succeeds, your plan comes back. If
                    Stripe stops retrying, the subscription is cancelled and the account stays on
                    the Free plan. A failed payment does not delete your content.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-11" labelledBy="agi-terms-s11-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s11-title">
                    11 · Suspension
                  </h2>
                  <Prose>
                    We may suspend or restrict your access where you breach the acceptable use
                    policy, where payment fails and is not cured, where we are legally required to,
                    or where continued access presents a security risk to other customers or to the
                    service. We give notice where it is reasonable to do so, and we act with the
                    narrowest measure that addresses the problem. Suspended accounts may appeal: the
                    route is in section 04 of the{' '}
                    <PageLink href="/acceptable-use" className="agi-ds-link">
                      acceptable use policy
                    </PageLink>
                    .
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-12" labelledBy="agi-terms-s12-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s12-title">
                    12 · Termination and what happens to your data
                  </h2>
                  <Prose>
                    You may terminate at any time by cancelling your subscription and deleting your
                    account. We may terminate for material breach of these terms, with notice where
                    reasonable.
                  </Prose>
                  <Prose>
                    You can export your data at any time while your account is active. An account
                    deletion request schedules erasure 24 hours later; a daily job then removes your
                    user-scoped records and stored files and deletes your identity at our
                    authentication provider. If an active legal hold covers your account, erasure
                    waits until the hold is released. No confirmation email is sent, but
                    cancellation is self-serve: sign back in and cancel from Settings &gt; Account
                    any time within the 24-hour window. Sections that by their nature survive
                    (licence restrictions, your content representations, intellectual property,
                    disclaimers, limitation of liability, indemnification, governing law and
                    disputes) survive termination.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-13" labelledBy="agi-terms-s13-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s13-title">
                    13 · Export control and sanctions
                  </h2>
                  <Prose>
                    You must comply with United States export control and economic sanctions laws,
                    including the sanctions programmes administered by the Office of Foreign Assets
                    Control (OFAC) of the United States Department of the Treasury. You may not use
                    AGI, or permit anyone to use it, if you are located in an embargoed territory,
                    are a person on a restricted-party list, or would be exporting the software or
                    service to such a territory or person. You must not use AGI in connection with
                    any prohibited end use, including weapons of mass destruction. Where the service
                    is offered, and the countries and regions where it is not, are set out on the{' '}
                    <PageLink
                      href={CANONICAL_POLICY_ROUTES.supportedCountries}
                      className="agi-ds-link"
                    >
                      supported countries page
                    </PageLink>
                    . You may not use AGI while you are in a country or region where it is not
                    offered, or use a VPN or other means to get around that. An organisation
                    incorporated or headquartered in one of those places, or majority owned or
                    controlled by people or organisations there, may not use AGI from anywhere.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-14" labelledBy="agi-terms-s14-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s14-title">
                    14 · Intellectual property complaints
                  </h2>
                  <Prose>
                    If you believe content on our service infringes your copyright or other
                    intellectual property rights, email{' '}
                    <a href={contactMailto(CONTACT_SUBJECTS.ipComplaint)} className="agi-ds-link">
                      {CONTACT_EMAIL}
                    </a>{' '}
                    with the subject line &ldquo;{CONTACT_SUBJECTS.ipComplaint}&rdquo;. Include
                    identification of the work, the material you say infringes it and where it is,
                    your contact details, a statement of good-faith belief that the use is
                    unauthorised, a statement that your notice is accurate and that you are
                    authorised to act, and your signature. We respond to complete notices, may
                    remove the material, and may terminate repeat infringers. You may submit a
                    counter-notice by the same route.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-15" labelledBy="agi-terms-s15-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s15-title">
                    15 · Warranty disclaimer and limitation of liability
                  </h2>
                  <Prose>
                    <strong>Warranty disclaimer:</strong> AGI IS PROVIDED &ldquo;AS IS&rdquo; AND
                    &ldquo;AS AVAILABLE&rdquo; WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED. WE
                    DISCLAIM ALL IMPLIED WARRANTIES INCLUDING MERCHANTABILITY, FITNESS FOR A
                    PARTICULAR PURPOSE, NON-INFRINGEMENT, AND ANY WARRANTY ARISING FROM COURSE OF
                    DEALING OR TRADE USAGE, TO THE MAXIMUM EXTENT PERMITTED BY LAW. We do not
                    warrant that the service will be uninterrupted, secure, or error-free, or that
                    output will be accurate.
                  </Prose>
                  <Prose>
                    <strong>Limitation of liability:</strong> to the fullest extent permitted by
                    law, our aggregate liability arising out of or relating to these terms or your
                    use of AGI is limited to the fees you paid us in the 12 months preceding the
                    claim, or 100 USD, whichever is greater. We are not liable for loss of profits,
                    revenue, data, goodwill, or for indirect, incidental, special, consequential, or
                    punitive damages, even if advised of the possibility. Nothing here excludes
                    liability that cannot lawfully be excluded, including for death or personal
                    injury caused by negligence, fraud, or fraudulent misrepresentation; where your
                    jurisdiction does not allow certain exclusions, they do not apply to you.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-16" labelledBy="agi-terms-s16-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s16-title">
                    16 · Indemnification
                  </h2>
                  <Prose>
                    You agree to indemnify, defend, and hold harmless {LEGAL_ENTITY}, its officers,
                    employees, and agents from any claims, damages, or expenses (including
                    reasonable attorneys&rsquo; fees) arising from (a) your use or misuse of AGI,
                    (b) content you submit through the service, (c) your violation of these terms,
                    the acceptable use policy, or applicable law, or (d) your infringement of any
                    third-party right. We may assume the exclusive defence of any matter for which
                    you owe us indemnification, and you will cooperate with it.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-17" labelledBy="agi-terms-s17-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s17-title">
                    17 · Governing law, arbitration, and disputes
                  </h2>
                  <Prose>
                    These terms are governed by the laws of {GOVERNING_LAW}, without regard to
                    conflict-of-laws principles, except that the{' '}
                    <PageLink href="/dpa" className="agi-ds-link">
                      data processing addendum
                    </PageLink>{' '}
                    may select a different governing law for cross-border transfer obligations, and
                    that selection prevails for those obligations.
                  </Prose>
                  <Prose>
                    <strong>Arbitration:</strong> any dispute arising out of or relating to these
                    terms or your use of AGI will be resolved by binding individual arbitration
                    administered by {ARBITRATION_FORUM}, seated in {VENUE}. You waive any right to a
                    jury trial or to participate in a class action. You may opt out of arbitration
                    within 30 days of first accepting these terms by emailing{' '}
                    <a
                      href={contactMailto(CONTACT_SUBJECTS.arbitrationOptOut)}
                      className="agi-ds-link"
                    >
                      {CONTACT_EMAIL}
                    </a>{' '}
                    with the subject line &ldquo;{CONTACT_SUBJECTS.arbitrationOptOut}&rdquo;; opting
                    out does not affect any other part of these terms. If arbitration is unavailable
                    or the waiver is held unenforceable, disputes will be resolved in the state or
                    federal courts located in {VENUE}, and both parties consent to that
                    jurisdiction. Nothing prevents either party from seeking injunctive relief for
                    infringement or misuse of intellectual property, or from bringing an individual
                    claim in small-claims court.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-18" labelledBy="agi-terms-s18-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s18-title">
                    18 · General
                  </h2>
                  <Ledger caption="General terms" rows={GENERAL_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-19" labelledBy="agi-terms-s19-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s19-title">
                    19 · Data protection
                  </h2>
                  <Prose>
                    Our processing of personal data is governed by the{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.privacy} className="agi-ds-link">
                      privacy policy
                    </PageLink>
                    , which forms part of these terms. Where you contract with us as a business
                    customer and we process personal data on your behalf, the{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.dpa} className="agi-ds-link">
                      DPA
                    </PageLink>{' '}
                    applies and prevails over these terms on data protection matters.
                  </Prose>
                  <Ledger caption="Data protection" rows={DATA_PROTECTION_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-20" labelledBy="agi-terms-s20-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-terms-s20-title">
                    20 · Contact
                  </h2>
                  <Prose>
                    {LEGAL_ENTITY}, {NOTICE_ADDRESS}. Email{' '}
                    <a href={contactMailto()} className="agi-ds-link">
                      {CONTACT_EMAIL}
                    </a>{' '}
                    with any question about these terms.
                  </Prose>
                  <nav aria-label="Related legal pages" className="agi-ds-btn-row">
                    <PageLink href="/acceptable-use" className="agi-ds-link">
                      Acceptable use
                    </PageLink>
                    <PageLink href="/privacy" className="agi-ds-link">
                      Privacy
                    </PageLink>
                    <PageLink href={CANONICAL_POLICY_ROUTES.indiaPrivacy} className="agi-ds-link">
                      India: DPDP notice
                    </PageLink>
                    <PageLink href="/dpa" className="agi-ds-link">
                      DPA
                    </PageLink>
                    <PageLink href="/refund-policy" className="agi-ds-link">
                      Refunds
                    </PageLink>
                  </nav>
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

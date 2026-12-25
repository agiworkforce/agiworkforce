import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { Button, ButtonRow, Prose, Section, Stack } from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { NoteList } from '@/features/marketing/components/pages/company/Shared';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { CLI_KEYS_OUTSIDE_CATALOG_NOTE } from '@/lib/byok-providers';
import { CATALOG_SCOPES } from '@/lib/catalog-scopes';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  CLI_LOCAL_RUNTIMES,
} from '@/lib/marketing-constants';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';

export const metadata = buildMetadata({
  title: 'FAQ: providers, BYOK, local mode, and security',
  description: 'Frequently asked questions about providers, BYOK, Local mode, Cloud, and security.',
  path: '/faq',
});

const FREE_PLAN = BILLING_PLAN_PRICING.free.label;
const TEAM_PLAN = BILLING_PLAN_PRICING.team.label;
const ENTERPRISE_PLAN = BILLING_PLAN_PRICING.enterprise.label;

const QA: { title: string; body: string }[] = [
  {
    title: 'How many providers do you support?',
    body: `The CLI takes your own key for the ${CATALOG_SCOPES.byokProviders.text}, and the provider directory names each one. ${CLI_KEYS_OUTSIDE_CATALOG_NOTE} ${CLI_AVAILABILITY_NOTE} The CLI can additionally route to a custom OpenAI-compatible endpoint you declare in its own config file, over https or localhost only, and Local mode supports ${CLI_LOCAL_RUNTIMES.label}. Desktop and Web have no provider-key or local-model entry. The in-product catalog is the current source of truth.`,
  },
  {
    title: 'What does BYOK mean here?',
    body: `You bring your own API key on ${BYOK_SURFACES.label}. ${BYOK_SURFACES.availability} Keys stay in the local developer runtime and requests go directly to your provider. Usage is billed by the provider, not by AGI. ${BYOK_SURFACES.exclusion}`,
  },
  {
    title: 'Can I run AGI fully offline?',
    body: `Yes in the CLI after Ollama or LM Studio and a model are installed. ${CLI_AVAILABILITY_NOTE} Those Local conversations are not sent to AGI, and Local mode is free; downloading a model may require internet first. Desktop chat uses cloud, Desktop local coding sessions run the CLI and can use the same local models, and Mobile has no published release.`,
  },
  {
    title: 'Can I switch models mid-conversation?',
    body: 'Within the active trust boundary, yes: pick another supported model and the provider label updates before the next request leaves your machine. Moving between Local, BYOK, and Cloud is not an ordinary model switch. It requires an explicit fork or continuation with context selection, secret scanning, a payload preview, consent, and a visible destination label. Local content is never silently sent elsewhere.',
  },
  {
    title: 'What does Cloud cost?',
    body: `The ${FREE_PLAN} plan on Cloud is open by default: sign in and start, no waitlist. Paid upgrades start from the pricing page; if they are not open to your account yet, you can join the upgrade waitlist there or enter an access code. Usage is metered and current plan details live on the pricing page. Local and BYOK remain free. Pricing is also the source of truth for which self-serve checkouts are configured for your region and billing cadence; ${TEAM_PLAN} is priced per seat when its checkout is available. ${ENTERPRISE_PLAN} is contract-scoped and sales-assisted, with a contact list for access and additional governance requirements.`,
  },
  {
    title: 'How do I upgrade, downgrade, cancel, or get an invoice?',
    body: `Start an available self-serve upgrade from Pricing. For a Stripe-billed plan, open Settings, Billing and choose Manage billing to use the Stripe Customer Portal for plan changes, cancellation, payment methods, and invoices; a scheduled cancellation date is shown in Billing after it is recorded. App Store and Google Play subscriptions must be managed in the store that bills them. Operator-provisioned ${ENTERPRISE_PLAN} plans are handled through your organization. Refund eligibility is described in the Refund Policy.`,
  },
  {
    title: 'Do you train on my data?',
    body: `AGI does not use customer conversation content to train AGI-owned models, and we do not sell your data. Be precise about the part people misread: in cloud we send your prompt and attachments to the provider serving the model you selected. On the ${FREE_PLAN} plan, a chat on the default model goes to OpenAI on its direct route, and the reply shows the model that answered. A ${FREE_PLAN} account may also pick a model from Anthropic or Qwen; a chat on that Qwen model goes through OpenRouter to Alibaba Cloud, which processes it in its US East region; Alibaba’s published privacy notice says it never uses your data for model training, which we rely on and cannot verify. No model on the free models list is served while Alibaba Cloud Model Studio’s own route is held under review. DeepSeek, Kimi, Qwen and GLM models whose weights are public go through OpenRouter to hosts named at /subprocessors. A Qwen or GLM model whose weights are closed goes to its developer’s own service: Qwen Cloud in the United States, or Z.ai, a Chinese company’s service that generally processes data in Singapore. OpenRouter is also a failover route for some OpenAI, Anthropic and Google models, held to the developer’s own service. Those third parties handle that content under their applicable terms and data-use policies, our statement about AGI-owned models is not a promise on their behalf. MiniMax models receive nothing from cloud and are reachable only with your own key. In BYOK mode your own provider account and terms govern, and in Local mode none of them are contacted. Recipients are listed at /subprocessors.`,
  },
  {
    title: 'Who can read my conversations?',
    body: 'In Local mode, nobody but you. They never reach us. In cloud we store them, so people at AGI can access them, but only those who need it to operate or support the service, and every request is scoped to the account that owns it by two layers of access control. The privacy policy states what those layers are and, more usefully, where each one stops.',
  },
  {
    title: 'Do you sell my data, or use it for ads?',
    body: 'No to both. We do not sell personal data, we do not share it for cross-context behavioural advertising, we run no advertising and we set no advertising cookies. Analytics is opt-in and stays off until you turn it on. The third parties that do receive data, and exactly what each one gets, are listed on the subprocessors page.',
  },
  {
    title: 'How do I delete everything, or get a copy of it?',
    body: 'Both are self-serve in account settings. Export returns your data as a download. Deletion is scheduled 24 hours out and then carried out by a daily job that also deletes your identity at our authentication provider. If an active legal hold covers your account, deletion waits until the hold is released. No confirmation email is sent, but cancellation is self-serve too: sign back in and cancel from Settings, Account any time before the 24 hours are up. A short list of things is kept on purpose, and the privacy policy has a table of exactly what and why.',
  },
  {
    title: 'What if I never made an account: can you still delete what you hold?',
    body: 'Yes, but not automatically. An email address you gave a waitlist, or a consent you gave without signing in, is not reachable by account deletion because there is no account to delete, and nothing ages those out on a schedule. Use the request form on the data-rights page and we will remove them.',
  },
  {
    title: 'What happens to my data if I cancel?',
    body: 'Cancelling a subscription does not delete your account or your content. The account continues on the free tier and your data stays until you delete it. If you want it gone, delete the account; if you want a copy first, export it.',
  },
  {
    title: 'Are you GDPR or DPDP compliant?',
    body: 'Those are not badges anyone issues, so a plain yes would be worth nothing. What we publish instead is the working: a per-regime status ledger on the trust page with a date on every line and what would prove it, an India-specific notice under the Digital Personal Data Protection Act, and a security page that lists what we have NOT done alongside what we have. We hold no SOC 2 report and no ISO 27001 certificate, and we say so in the same places we say what we do have.',
  },
  {
    title: 'Where does the CLI store my provider key?',
    body: `The CLI stores provider credentials in the operating system credential store, except on Linux or when the keyring is turned off, where it uses owner-only files in its configuration directory. It keeps only non-secret provider names in its local index. Desktop accepts no provider key. ${BYOK_SURFACES.availability}`,
  },
  {
    title: `Is there an ${ENTERPRISE_PLAN} plan?`,
    body: `${ENTERPRISE_PLAN} is contract-scoped rather than self-serve. There is no checkout for it, so it starts with a conversation. On what actually exists rather than what is planned: single sign-on, SCIM directory provisioning, a customer-facing audit-log export (filterable and downloaded as JSONL at /workspace/audit), and per-workspace retention windows are all implemented, gated on the enterprise_controls entitlement and configured by your own workspace owner. What is NOT built: dedicated capacity, org-wide BYOK enforcement, and data-region pinning, and we would rather say that here than let ${ENTERPRISE_PLAN} imply the whole category. Contact sales to discuss requirements and timing.`,
  },
  {
    title: 'Where do you host data?',
    body: 'Our primary database and sign-in service are in the United States. The other providers that handle your hosted data, and the region each one gives, are listed at /subprocessors; several are listed as Global edge. We do not offer data residency in the EU, the UK or India, and we are not publishing a date for one: if residency is a requirement for you, we do not meet it today. Local conversations never leave your device in the first place, and BYOK requests go from your client straight to your provider.',
  },
];

export default function FaqPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-faq-title"
          eyebrow="FAQ"
          title="Common questions."
          lede={`The questions we get most often. If something below is wrong or out of date, email ${CONTACT_EMAIL} and we'll fix it.`}
          ctas={[]}
        />

        <Section id="qa" labelledBy="agi-faq-qa-title" rule>
          <Stack gap="loose">
            <Stack gap="tight">
              <h2 className="agi-ds-h2" id="agi-faq-qa-title">
                {QA.length} questions and answers.
              </h2>
              <Prose>
                Providers, trust modes, cloud, billing, and what happens to your data. The short
                version of everything the rest of the site covers at length. For the data questions
                in more depth there is a page of its own at{' '}
                <Link href="/data-use" className="agi-ds-link">
                  how we use your data
                </Link>
                , and the policy that governs them all is the{' '}
                <Link href="/privacy" className="agi-ds-link">
                  privacy policy
                </Link>
                .
              </Prose>
            </Stack>
            <NoteList items={QA} />
          </Stack>
        </Section>

        <Section id="more" labelledBy="agi-faq-more-title" rule ground="2">
          <Stack>
            <h2 className="agi-ds-h2" id="agi-faq-more-title">
              Still stuck? Contact support.
            </h2>
            <Prose>
              The help index covers the common how-tos. The support page lists the available
              channels and any plan-specific response commitments.
            </Prose>
            <ButtonRow>
              <Button href="/help">Browse the help index</Button>
              <Button href="/pricing" variant="secondary">
                See pricing
              </Button>
              <Button href="/refund-policy" variant="secondary">
                Refund policy
              </Button>
              <Button href="/legal" variant="secondary">
                Legal index
              </Button>
              <Button href={contactMailto()} variant="secondary">
                Email us
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}

import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Ledger,
  Prose,
  Section,
  Stack,
  type LedgerRow,
} from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { NoteList } from '@/features/marketing/components/pages/company/Shared';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';

import { CHANGELOG_FEED_LINKS } from '../release-notes/changelog-feed';

export const metadata = buildMetadata({
  title: 'Subprocessors',
  description:
    'Third parties that process customer data on AGI’s behalf, with their purpose and region.',
  path: '/subprocessors',
  feeds: CHANGELOG_FEED_LINKS,
});

interface Subprocessor {
  name: string;
  purpose: string;
  region: string;
  registryProviderIds: readonly string[];
}

const SUBS: Subprocessor[] = [
  {
    name: 'Neon',
    purpose: 'Primary Postgres data store for account, chat, and application data.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Clerk',
    purpose: 'Authentication, session, and user identity management.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Vercel',
    purpose:
      'Two roles. (1) Hosting and edge delivery for the web surface (agiworkforce.com). (2) Vercel AI Gateway: an inference route that can serve a Cloud chat request, sending your prompt and any attached content to the gateway, which forwards it to the provider that serves the model. That route carries a request only when AGI has configured a gateway credential for it and it is the cheapest admissible route for the model you picked, so it is neither every request nor every model. Vercel states the gateway keeps no prompts or outputs, deletes user data immediately after a request completes, and does not use prompts or responses for training (checked 2026-09-06). What happens to the content after the gateway hands it on is the serving provider’s practice, not the gateway’s. On the same condition of a configured credential, two other things can travel through this gateway: the text of files and notes when they are indexed for search, which is sent to be turned into embeddings, and, where response assessment is switched on, a shortened copy of a message that our routing sends to a small model to judge what kind of task it is.',
    region: 'Global edge',
    registryProviderIds: ['vercel_gateway'],
  },
  {
    name: 'Fly.io',
    purpose:
      'Runtime for two services we operate ourselves. (1) The real-time signaling server used by collaborative and multi-device sessions. (2) The malware scanner that every file you upload passes through: it holds the file in memory only while it scans it and never stores it (services/upload-scanner).',
    region: 'United States (San Jose)',
    registryProviderIds: [],
  },
  {
    name: 'Stripe',
    purpose: 'Payment processing for paid tiers.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Cloudflare',
    purpose:
      'Three roles. (1) Cloudflare R2 object storage: files you upload and files the model generates are stored here. AGI serves catalogued files through a signed-in, active-workspace-scoped app route and does not return raw storage URLs in normal responses. Generated videos use a private bucket; images and other non-video files remain in a public bucket and can be opened without AGI sign-in if their underlying URL is obtained. (2) Edge delivery and DDoS protection for the marketing site. (3) Workers AI: an inference route that can serve a Cloud chat request on Cloudflare’s own hosting of open-weight models. Your prompt and any attached content go to api.cloudflare.com when an operator has turned gateway routing on, has configured this gateway’s endpoint and key, and this is the cheapest admissible route for the model you picked. It reaches Workers AI directly rather than through Cloudflare’s AI Gateway proxy, so no gateway request log sits in that path. Cloudflare states that content sent to Workers AI is stored only where the customer pairs it with a storage service, and that it does not use that content to train any model on Workers AI or to improve any Cloudflare or third-party service without explicit consent (checked 2026-09-06).',
    region: 'Global edge',
    registryProviderIds: ['workers_ai'],
  },
  {
    name: 'Sentry',
    purpose:
      'Error and performance monitoring. Receives crash reports and diagnostic context from the web surface and server routes.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'E2B',
    purpose:
      'Sandbox runtime. Executes code and processes files you supply during a Cloud session. Sandbox execution is gated behind an explicit operator flag and is off by default; while it is off, nothing is sent here.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Google Analytics',
    purpose:
      'Product analytics for the marketing site. Receives page views and device/browser metadata.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Model providers (Cloud)',
    purpose:
      'Inference for Cloud chat: Anthropic, OpenAI, Google and xAI. Your prompt and any attached content are sent to the provider serving the model you select; for the Free plan’s default model AGI chooses the provider, OpenAI or Alibaba, as the Qwen row below says, and for the support assistant AGI chooses the model, as the Cheaper Inference row below says. DeepSeek and Moonshot are configured here too, but Cloud sends nothing to their own services today, because their operators are in a country on our exclusion list. Their models reach you through OpenRouter, as that row says. This applies to Cloud only: in Local Mode nothing is sent, and under BYOK you contract with the provider directly.',
    region: 'United States and other regions, per provider',
    registryProviderIds: [
      'anthropic',
      'openai',
      'google',
      'xai',
      'deepseek',
      'deepseek_anthropic',
      'moonshot',
      'moonshot_anthropic',
    ],
  },
  {
    name: 'OpenAI (dictation and Voice Mode)',
    purpose:
      'A second role for a provider the row above already names for chat. (1) Dictation: the audio you record in the composer is sent to OpenAI’s transcription endpoint and the text comes back (app/api/llm/v1/audio/transcriptions/route.ts). (2) Voice Mode: starting a live voice conversation opens a realtime session with OpenAI, and your microphone audio streams from your browser to that session for as long as it runs (app/api/voice/live/sessions/route.ts). Neither happens until you start dictation or Voice Mode. AGI does not store the audio in either path: the dictation route passes the bytes on and keeps none, and a voice session record holds the session’s settings and a pointer into the transcript, with no audio in it. OpenAI’s published API data policy says API inputs are not used to train its models, and that abuse-monitoring logs are held up to 30 days unless the law requires longer (checked 2026-09-05).',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'OpenRouter',
    purpose:
      'Inference routing on Cloud. A chat request goes through OpenRouter only on a route that names the hosts allowed to serve it, sent with OpenRouter’s fallbacks off and with data collection denied. A route that names no host is refused. For some OpenAI, Anthropic and Google models, the named host is the developer’s own service, so OpenRouter is a failover route to the same model. For DeepSeek, Qwen, GLM and Kimi models, the named hosts are DeepInfra, Baseten, Alibaba Cloud in US East, Wafer and DigitalOcean, and OpenRouter passes your prompt to one of them. Video generation with Seedance is the one exception: its prompt, and any image you supply, goes to OpenRouter on a route that names no host.',
    region: 'United States',
    registryProviderIds: ['open_router'],
  },
  {
    name: 'Qwen (Alibaba) and Zhipu',
    purpose:
      'Inference for Qwen models on Cloud. Our server configuration decides the path, not anything you choose. A Qwen request goes to Alibaba Cloud Model Studio on AGI’s own key, or through OpenRouter to Alibaba Cloud’s US East hosts, as that row says. Zhipu is configured too, but Cloud sends nothing to its own service today, because its operator is in a country on our exclusion list, and GLM models reach you through OpenRouter. Alibaba has a second role: it can answer a Free plan chat on the default model from a promotional allowance AGI holds. That request goes on AGI’s own key to Alibaba Cloud Model Studio’s international endpoint in Singapore, and the model that answers can be a Qwen model or another developer’s model that Alibaba hosts. AGI chooses this route, you do not, and the reply shows the model that answered. Alibaba’s published privacy notice says it never uses your data for model training; we rely on that statement and cannot verify it.',
    region:
      'Outside the United States, per provider. Singapore for the Alibaba Cloud Model Studio international endpoint',
    registryProviderIds: ['qwen', 'zhipu', 'zhipu_anthropic'],
  },
  {
    name: 'Cheaper Inference (operated by Keak)',
    purpose:
      'An inference gateway that can serve a Cloud chat request. Your prompt and any attached content go to api.cheaperinference.com, which forwards them to the provider serving the model. A request reaches it only when an operator has turned gateway routing on, has configured this gateway’s endpoint and key, and this is the cheapest admissible route for the model you picked, so it is neither every request nor every model. The support assistant on the help and support pages is the one case where you pick no model: AGI chooses a fast model for it, and while gateway routing is on that route runs through this gateway, including for a visitor who is not signed in. What it sends is your question, the help-article excerpts it found for it and, if you are signed in, a short list of facts about your account: your plan and subscription status, how much of your usage allowance is used, which connectors are connected, how many API keys you hold and whether your email is verified. It does not send your chats or files. Keak states that Cheaper Inference does not store prompt or response bodies in its application database, that temporary uploads expire after an hour, and that it does not use customer prompt or response bodies to train Keak models; its operational logs are kept up to 12 months and its account and billing records for the agreement term plus seven years (checked 2026-09-06). What is kept beyond the gateway is the practice of whichever provider serves the request.',
    region: 'United States, Canada, Europe and other countries where Keak operates',
    registryProviderIds: ['cheaperinference', 'cheaperinference_anthropic'],
  },
  {
    name: 'Experiential Labs (operated by Resolute Labs AI, Inc.)',
    purpose:
      'An inference gateway that can serve a Cloud chat request when gateway routing and its credential are configured, and the free-only promotional route when you explicitly select an eligible free Experiential Labs model. Your prompt, attachments and response pass through api.experientiallabs.ai and the upstream provider that serves the request. On the Experiential Labs Free organization plan, prompt and response capture is on by default; its platform privacy policy says captured content is retained for up to 30 days and may be used to develop, evaluate and improve its services and hosted models. Its no-training routing setting restricts upstream providers but does not turn off platform capture. Private mode, which turns capture off and deletes captured content, requires an eligible paid or grandfathered organization. Request metadata is retained for billing. Verified against https://platform.experientiallabs.ai/privacy and https://platform.experientiallabs.ai/docs/data-controls on 2026-09-22. The serving upstream has its own retention policy. It publishes no processing region commitment, so we do not claim one.',
    region: 'Not published by the operator',
    registryProviderIds: ['experientiallabs', 'experientiallabs_anthropic'],
  },
  {
    name: 'Upstash',
    purpose: 'Rate limiting and ephemeral request state.',
    region: 'Global edge',
    registryProviderIds: [],
  },
  {
    name: 'Expo',
    purpose:
      'Two roles for the iOS and Android apps. (1) Push delivery: notification titles and bodies (including the names you give scheduled tasks) are relayed through Expo on their way to Apple and Google. (2) Over-the-air updates: every app launch requests an update manifest from Expo, which sees the device IP and build fingerprint.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Resend',
    purpose:
      'Transactional email, sent to one address at a time. To you or your workspace: security alerts about your account and its sign-in methods, and the code and follow-up notice for Advanced Account Security (lib/services/notification-email-service.ts); a notice that a data export is ready; spend alerts and trial, billing, credit-expiry and auto-reload notices (lib/services/billing-notice-service.ts, lib/services/auto-reload-service.ts); workspace invitations, sent to the address the inviter enters (app/api/settings/team/invitations/invitation-email.ts); scheduled-task notifications if you enable them in Settings, carrying the task name and no task output; and staff replies to a support ticket you raised (lib/support/handoff/escalation-email.ts). To us: support escalations, with the conversation transcript and the contact email you gave; data-rights requests and copyright notices, with what you entered on the form; and operational alerts carrying user-linked job identifiers (lib/services/video-incident-alert-service.ts). No deletion-confirmation email is sent, and nothing in the product mails a breach or policy-change notice to a list of customers.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Runway',
    purpose:
      'Video generation. The prompt text you type is sent to Runway when you generate a video with one of its models (app/api/media/video/generate/route.ts). Only reachable when an operator has configured a Runway key; otherwise the route refuses rather than silently choosing another provider.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Perplexity',
    purpose:
      'The backend for the platform web-search tool: when the assistant searches the web for you, your search query is sent to Perplexity (lib/web-search/web-search-tool.ts). That happens on the model’s initiative during a conversation, not only when you visit a search box. Perplexity no longer serves chat models on Cloud.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Google (Play Android Publisher)',
    purpose:
      'Verifying Android in-app purchases. The purchase token from your device is sent to Google to confirm a subscription is genuine and current (lib/server/mobile-iap-store-verification.ts). Apple is deliberately NOT listed for the equivalent iOS path: Apple’s signed notifications are verified locally against bundled root certificates, so nothing is sent back to Apple.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Google (Places API)',
    purpose:
      'Place search for the maps tool. When the assistant looks a place up for you, the search text you asked about and any location you named are sent to Google Places (lib/places/google-places-provider.ts), and a photo you open for a result is fetched from Google through our own route. This happens on the model’s initiative during a conversation, and only where an operator has configured a Places key; without one the tool is not offered at all. It is a separate recipient from the Play verification row above.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'OpenStreetMap Foundation (Nominatim)',
    purpose:
      'Geocoding for the maps tool. A place name or location you ask about is sent to Nominatim to resolve it to coordinates (lib/services/map-geocoding-service.ts). Nominatim’s usage policy requires an identifying User-Agent, so the request is attributable to AGI rather than to you.',
    region: 'European Union',
    registryProviderIds: [],
  },
  {
    name: 'GitHub',
    purpose:
      'The GitHub connector. When you install it, repository content and metadata you authorise are read through the GitHub API on your behalf (lib/github-app.ts). Nothing is read until you install the app and grant it access, and you can revoke it at GitHub at any time.',
    region: 'United States',
    registryProviderIds: [],
  },
];

function subRows(): LedgerRow[] {
  return SUBS.map((s) => ({
    label: s.name,
    value: (
      <>
        {s.purpose}
        <br />
        <span style={{ color: 'var(--agi-ink-2)' }}>{s.region}</span>
      </>
    ),
  }));
}

const CORRECTIONS = [
  {
    title: 'The OpenRouter entry was wider than the code, found on 29 November 2026',
    body: 'It said every catalogued chat model could fail over to OpenRouter, and that Qwen and Zhipu went through it only when we held no key of our own. Neither is true now. Cloud refuses an OpenRouter route that does not name the hosts allowed to serve it, and the routes it keeps are held to the developer’s own service or to the hosts the row names. DeepSeek, Moonshot and Zhipu receive nothing from Cloud on their own services today, and the rows above now say so. The entry also left out Seedance video generation, which goes through OpenRouter on a route with no named host; the row now names it.',
  },
  {
    title: 'Five inference recipients were missing, found on 21 September 2026',
    body: 'Three gateways that can serve a Cloud chat request were absent from this page: Cheaper Inference, Experiential Labs, and Cloudflare’s Workers AI, which we listed only for storage and edge delivery. Vercel’s AI Gateway was absent the same way, under a vendor we listed only for hosting. And OpenAI was named for chat inference but not for dictation and Voice Mode, which is where microphone audio goes. All five are above, each with the condition under which it receives anything. A check now reads the model registry and fails our build when a provider with a route admissible for Cloud traffic is not named on this page, so this particular gap cannot reopen quietly.',
  },
  {
    title: 'One recipient received nothing, and two did not receive it the way we said',
    body: 'MiniMax was listed as receiving Cloud prompts through OpenRouter. No MiniMax route is admitted for Cloud traffic, so the managed service sends it nothing; its models are reachable only where you bring your own key, and the row is gone. Qwen and Zhipu do receive Cloud prompts, but not always through OpenRouter: where AGI holds its own key for one of them, the request goes to that provider directly. The word "always" described an intention rather than the code, which is the same failure as a missing row and is corrected above.',
  },
  {
    title: 'A seventh recipient was missing, found on 12 September 2026',
    body: "Google's Places API was receiving the place text you ask the assistant about, and the map photos you open, while this page named Google only for Android purchase verification and named OpenStreetMap for the maps tool. Listing one half of a tool's egress is the same failure as listing none of it. The row is above.",
  },
  {
    title: 'Six recipients were missing',
    body: "Resend, Runway, Perplexity's web-search role, Google's Play verification API, OpenStreetMap's Nominatim and GitHub were all receiving data while absent from this page. They are listed above with what each one receives.",
  },
  {
    title: 'An email provider was removed on 5 August that had never stopped running',
    body: "It was delisted because no email package appeared in our dependencies. It does not use one: it calls the provider's HTTP API directly, so the check that justified the removal could not have found it. Support transcripts were being emailed the whole time. That is the most serious thing this review found, and it is fixed above.",
  },
  {
    title: 'The OpenRouter entry was narrower than the code',
    body: 'It named three model families, while OpenRouter was then the failover for every catalogued chat model outside them, so prompt content for a model from any provider could pass through it. The row said so until the route rule changed on 29 November 2026, as the correction above records.',
  },
  {
    title: 'One reported recipient turned out not to be one',
    body: "Apple was reported as receiving purchase identifiers alongside Google. It does not: Apple's signed receipts are verified on our own servers against bundled certificates, and nothing is sent back. We checked rather than adding the row, and we are noting the near-miss because a list padded with recipients that receive nothing is unreliable in the same way as one with gaps.",
  },
];

export default function SubprocessorsPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-subprocessors-title"
          eyebrow="Legal"
          title="Subprocessors."
          lede={
            <>
              Third parties that process customer data on our behalf.{' '}
              <strong>
                This page is Annex III to our{' '}
                <PageLink href="/dpa" className="agi-ds-link">
                  data processing addendum
                </PageLink>
                . When the list changes we update it here and record the change on{' '}
                <PageLink href="/changelog" className="agi-ds-link">
                  /changelog
                </PageLink>
                , and customers have 30 days from publication to object.
              </strong>{' '}
              Last updated: {POLICY_LAST_UPDATED.subprocessors}.{' '}
              <PolicyVersionsLink policy="subprocessors" />
            </>
          }
          ctas={[]}
        />

        <Section id="current" labelledBy="agi-subprocessors-current-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-subprocessors-current-title">
              Current subprocessors.
            </h2>
            <Ledger caption="Subprocessors" rows={subRows()} />
          </Stack>
        </Section>

        <Section id="changes" labelledBy="agi-subprocessors-changes-title" rule ground="2">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-subprocessors-changes-title">
              How you find out about a change.
            </h2>
            <Prose>
              Additions and replacements are published on this page and recorded on{' '}
              <PageLink href="/changelog" className="agi-ds-link">
                /changelog
              </PageLink>
              , which you can subscribe to. <strong>We do not promise emailed notice.</strong> The
              product sends email to one address at a time, the messages listed in the Resend row
              above, and none of those paths mails an arbitrary list of customers. Until something
              can, a commitment to email you about a subprocessor change is one we could not
              perform. To object to a new subprocessor on reasonable data protection grounds, write
              to us within 30 days of publication. The objection and termination route is in section
              05 of the{' '}
              <PageLink href="/dpa#s-05" className="agi-ds-link">
                DPA
              </PageLink>
              .
            </Prose>
          </Stack>
        </Section>

        <Section id="corrections" labelledBy="agi-subprocessors-corrections-title" rule>
          <Stack gap="loose">
            <div>
              <h2 className="agi-ds-h2" id="agi-subprocessors-corrections-title">
                Corrections, most recent first.
              </h2>
              <Prose>
                Three reviews of what actually leaves this product, on 14 August, 12 September and
                21 September, found this page had been wrong in both directions. Each correction is
                listed below.
              </Prose>
            </div>
            <NoteList items={CORRECTIONS} />
          </Stack>
        </Section>

        <Section id="llm-providers" labelledBy="agi-subprocessors-llm-title" rule ground="2">
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-subprocessors-llm-title">
              What about LLM providers?
            </h2>
            <Prose>
              When you BYOK against Anthropic, OpenAI, Google, or any other provider, that provider
              becomes a processor of <em>your</em> data, on <em>your</em> contract, not ours. We do
              not process those prompts; the request goes from your client to the provider you
              targeted, and no row in the table above is in that path.
            </Prose>
            <Prose>
              <strong>Which surface that applies to, precisely.</strong> BYOK is a capability of the
              CLI, including developer sessions the VS Code extension starts through that CLI.{' '}
              <strong>
                The web app at agiworkforce.com and Desktop chat have no user-supplied-key path; a
                Desktop local coding session runs the CLI and can use a key you set up there.
              </strong>{' '}
              Every model request you make in a browser is a Cloud request on our keys, through the
              recipients listed above. We used to state the BYOK posture here without naming the
              surface, which invited exactly the wrong inference on the one surface where it does
              not hold. See{' '}
              <PageLink href="/byok" className="agi-ds-link">
                BYOK
              </PageLink>{' '}
              for the full posture.
            </Prose>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}

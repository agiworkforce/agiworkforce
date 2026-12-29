import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { LEGAL_ENTITY, POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';

import { CHANGELOG_FEED_LINKS } from '../release-notes/changelog-feed';
import {
  Clause,
  ClauseTitle,
  Notes,
  Paper,
  PaperBody,
  PaperHead,
  type LedgerRow,
  Terms,
} from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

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
    purpose:
      'Held our database until we moved it to a server we run ourselves. It gets no new data. It still keeps the copy from the day of the move, so that we can go back if the new server fails. When that copy is deleted, this row goes.',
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
      'Vercel ran our web app until we moved it to our own server. It no longer does, and its logs from that time are deleted on its own schedule. One role is left. Vercel AI Gateway: an inference route that can serve a Cloud chat request, sending your prompt and any attached content to the gateway, which forwards it to the provider that serves the model. That route carries a request only when AGI has configured a gateway credential for it and it is the cheapest admissible route for the model you picked, so it is neither every request nor every model. Vercel states the gateway keeps no prompts or outputs, deletes user data immediately after a request completes, and does not use prompts or responses for training (checked 2026-09-06). What happens to the content after the gateway hands it on is the serving provider’s practice, not the gateway’s. On the same condition of a configured credential, two other things can travel through this gateway: the text of your chats, files and notes when they are indexed for search, and what you type to search them, which is sent to a Google model to be turned into embeddings, and, where response assessment is switched on, a shortened copy of a message that our routing sends to a small model to judge what kind of task it is.',
    region: 'Global edge',
    registryProviderIds: ['vercel_gateway'],
  },
  {
    name: 'Stripe',
    purpose:
      'Payment processing for paid tiers bought on the web. A purchase in the iOS or Android app is paid through the App Store or Google Play instead.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Cloudflare',
    purpose:
      'Five roles. (1) All traffic: every request to our website, app and API passes through Cloudflare on its way to our server. Cloudflare ends the encrypted connection from your device and sends the request on to us through an encrypted tunnel, so it can technically see what passes. It works out your country, region and approximate location from your network address and tells us. (2) Cloudflare R2 file storage: files you upload and files the model generates are stored here. We serve them through a signed-in, active-workspace-scoped app route. New uploads and generated files go to a private bucket. Profile pictures, and files stored before we made that change, can be in a public bucket, where anyone who has the storage address can open them without signing in. (3) Cloudflare R2 backups: an encrypted copy of our database every night. We encrypt it before it leaves our server, with a key Cloudflare does not have. (4) The separate address that shows artifacts. (5) Workers AI: an inference route that can serve a Cloud chat request on Cloudflare’s own hosting of open-weight models. Your prompt and any attached content go to api.cloudflare.com when an operator has turned gateway routing on, has configured this gateway’s endpoint and key, and this is the cheapest admissible route for the model you picked. It reaches Workers AI directly rather than through Cloudflare’s AI Gateway proxy, so no gateway request log sits in that path. Cloudflare states that content sent to Workers AI is stored only where the customer pairs it with a storage service, and that it does not use that content to train any model on Workers AI or to improve any Cloudflare or third-party service without explicit consent (checked 2026-09-06).',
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
      'Sandbox runtime. Executes code and processes files you supply during a Cloud session. When the assistant runs a script that reads from your connected apps, the script and the data those reads return are processed here too. Sandbox execution is gated behind an explicit operator flag and is off by default; while it is off, nothing is sent here.',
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
      'Inference for Cloud chat: Anthropic, OpenAI, Google and xAI. Your prompt and any attached content are sent to the provider serving the model you select; on the Free plan the default model is an OpenAI model, a Qwen model you pick goes through OpenRouter to Alibaba Cloud, as the Qwen row below says, and for the support assistant AGI chooses an Anthropic model, which receives what you write to support, the recent messages of that support conversation (including the support team’s replies) and the account facts the assistant looks up to answer you, never card details. Short helper steps do not use the model you selected: a small OpenAI or Anthropic model can receive the text it needs to write a chat’s title and suggested follow-ups, summarize a long chat, pick out what to keep in memory, edit a project’s memory, clean up Quick Write text and check a request for an image. For past-chat, file and note search, the text of your chats, files and notes and what you type to search them go to a Google model that turns them into embeddings, directly or through Vercel AI Gateway. When you send feedback or report a fault, an Anthropic model may read its text and what it says about your app, never your screenshot, to find out which problem it is about. When Quick Write in AGI Desktop cleans up a dictation or writes for you, your words, any text you selected or let it read, and for writing your saved personal instructions go to the provider of the model you chose for it or, if you chose none, of one AGI chooses from the providers on this page, which can be a different one from the provider that answers your chats. DeepSeek and Moonshot are configured here too, but Cloud sends nothing to their own services today, because their operators are in a country on our exclusion list. Their models reach you through OpenRouter, as that row says. Making images and video works the same way: your prompt, and any image you supply, go to OpenAI or Google for an image, whichever developed the model that makes it, and to Google for a video made with a Gemini model. This applies to Cloud only: in Local Mode nothing is sent, and under BYOK you contract with the provider directly.',
    region: 'United States and other regions, per provider',
    registryProviderIds: ['anthropic', 'openai', 'google', 'xai', 'deepseek', 'moonshot'],
  },
  {
    name: 'OpenAI (dictation and Voice Mode)',
    purpose:
      'A second role for a provider the row above already names for chat. (1) Dictation: the audio you record in the composer is sent to OpenAI’s transcription endpoint and the text comes back (app/api/llm/v1/audio/transcriptions/route.ts). The same happens to what you say to Quick Write in AGI Desktop when your Mac does not turn the speech into text itself, and the words you asked it to recognize can go with the audio. (2) Voice Mode: starting a live voice conversation opens a realtime session with OpenAI, and your microphone audio streams from your browser to that session for as long as it runs (app/api/voice/live/sessions/route.ts). Neither happens until you start dictation, Quick Write or Voice Mode. AGI does not store the audio in either path: the dictation route passes the bytes on and keeps none, and a voice session record holds the session’s settings and a pointer into the transcript, with no audio in it. OpenAI’s published API data policy says API inputs are not used to train its models, and that abuse-monitoring logs are held up to 30 days unless the law requires longer (checked 2026-09-05).',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'OpenRouter',
    purpose:
      'Inference routing on Cloud. A chat request goes through OpenRouter only on a route that names the hosts allowed to serve it, sent with OpenRouter’s fallbacks off and with data collection denied. A route that names no host is refused. For some OpenAI, Anthropic and Google models, the named host is the developer’s own service, so OpenRouter is a failover route to the same model. For DeepSeek, Qwen, GLM and Kimi models, the named hosts are DeepInfra, Baseten, Alibaba Cloud in US East and Wafer, and OpenRouter passes your prompt to one of them. For the Qwen and GLM models whose weights are closed, OpenRouter is the failover route, as the Qwen and Zhipu row says. Video generation with Seedance is the one exception: its prompt, and any image you supply, goes to OpenRouter on a route that names no host.',
    region: 'United States',
    registryProviderIds: ['open_router'],
  },
  {
    name: 'Qwen (Alibaba) and Zhipu',
    purpose:
      'Inference for Qwen and GLM models on Cloud, in one of two ways. A model whose weights are public, which includes the Qwen model a Free account may pick, goes through OpenRouter to the hosts its row names, and never to these companies’ own services from Cloud, apart from the Alibaba Cloud US East hosts named there. A model whose developer keeps its weights closed goes to that developer’s own service first, and through OpenRouter to a named US host only when that service cannot answer or AGI holds no key for it. For Qwen that service is Qwen Cloud, run by Alibaba Cloud, in its US (Virginia) region, on a workspace set to keep storage and inference in the United States. For GLM it is Z.ai, the service of Zhipu, a Chinese company: Z.ai contracts through a company in Singapore, says it generally processes this data in Singapore, and may pass it to its group companies in other countries. What is sent is your prompt, the conversation it belongs to and any attached content, when you or Auto pick such a model. The reply shows the model that answered. Alibaba’s published privacy notice says it never uses your data for model training. Z.ai’s says it does not train on API content except as needed to prevent abuse, keep its service safe, improve its safety mechanisms or answer a support request. We rely on both statements and cannot verify them. A workspace administrator can block either provider. No model on the free models list is served.',
    region:
      'United States for Qwen. Singapore for Z.ai, whose group companies may process it in other countries',
    registryProviderIds: ['qwen', 'zhipu', 'zhipu_anthropic'],
  },
  {
    name: 'Cheaper Inference (operated by Keak)',
    purpose:
      'An inference gateway AGI has configured for Cloud chat. Its routes are not qualified for Cloud: AGI has no funded account with it, and Keak’s terms, locations and data retention do not yet meet AGI’s requirements. Cloud refuses routes that are not qualified, so it receives nothing from Cloud today. Keak’s current terms say Cheaper Inference retains request content by default (read 29 November 2026).',
    region: 'United States, Canada, Europe and other countries where Keak operates',
    registryProviderIds: ['cheaperinference', 'cheaperinference_anthropic'],
  },
  {
    name: 'Experiential Labs (operated by Resolute Labs AI, Inc.)',
    purpose:
      'An inference gateway AGI has configured for Cloud chat. Its routes are not qualified for Cloud: the operator does not publish where it processes and stores requests, how long it keeps them, or that it does not train on them. Cloud refuses routes that are not qualified, so it receives nothing from Cloud today. The free Experiential Labs models AGI offered were removed on 27 November 2026.',
    region: 'Not published by the operator',
    registryProviderIds: ['experientiallabs', 'experientiallabs_anthropic'],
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
      'Transactional email, sent to one address at a time. To you or your workspace: security alerts about your account and its sign-in methods, and the code and follow-up notice for Advanced Account Security (lib/services/notification-email-service.ts); a notice that a data export is ready; spend alerts and trial, billing, credit-expiry and auto-reload notices (lib/services/billing-notice-service.ts, lib/services/auto-reload-service.ts); workspace invitations, sent to the address the inviter enters (app/api/settings/team/invitations/invitation-email.ts); scheduled-task notifications if you enable them in Settings, carrying the task name and no task output; and support notices that the support team replied to your conversation, needs something from you, changed your case or decided a refund, carrying the case reference and a link to the conversation but not its messages (lib/support/notifications/dispatch.ts). To us: alerts that a support case opened or is overdue, carrying its reference, category, priority and a link to the support desk but not the conversation, and bug reports you send from the product, with what you entered; data-rights requests and copyright notices, with what you entered on the form; and operational alerts carrying user-linked job identifiers (lib/services/video-incident-alert-service.ts). A notice about a security incident, to the people it affects, if our staff send one. No deletion-confirmation email is sent, and nothing mails a policy change to a list of customers.',
    region: 'United States',
    registryProviderIds: [],
  },
  {
    name: 'Runway',
    purpose:
      'Video generation with a Runway model. Runway receives nothing from Cloud today: AGI holds its models back, and a request for one is refused rather than passed to another provider (lib/server/video-provider-release-policy.ts). It stays on this list because the connection is built, and your prompt would go to Runway if AGI released those models.',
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
        <span className="s-soft">{s.region}</span>
      </>
    ),
  }));
}

const CORRECTIONS = [
  {
    title:
      'Two gateways were described as carrying requests they no longer carry, found on 29 November 2026',
    body: 'Cheaper Inference and Experiential Labs were described as serving Cloud chat, and Cheaper Inference as carrying the support assistant. Neither gateway’s routes are qualified for Cloud, and Cloud refuses routes that are not qualified, so neither receives anything from Cloud. The support assistant uses an OpenAI model. Both rows stay, because the integrations are configured, and now say they receive nothing.',
  },
  {
    title: 'The OpenRouter entry was wider than the code, found on 29 November 2026',
    body: 'It said every catalogued chat model could fail over to OpenRouter, and that Qwen and Zhipu went through it only when we held no key of our own. Neither is true now. Cloud refuses an OpenRouter route that does not name the hosts allowed to serve it, and the routes it keeps are held to the developer’s own service or to the hosts the row names. DeepSeek, Moonshot and Zhipu then received nothing from Cloud on their own services, and the rows were changed to say so. The entry also left out Seedance video generation, which goes through OpenRouter on a route with no named host; the row now names it.',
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
    <Paper>
      <PaperHead
        id="agi-subprocessors-title"
        eyebrow="Legal"
        title="Subprocessors."
        lede={
          <>
            Third parties that process customer data on our behalf.{' '}
            <strong>
              This page is Annex III to our{' '}
              <PageLink href="/dpa">data processing addendum</PageLink>. When the list changes we
              update it here and record the change on{' '}
              <PageLink href="/release-notes">/changelog</PageLink>, and customers have 30 days from
              publication to object.
            </strong>{' '}
            Last updated: <RelativeDate date={POLICY_LAST_UPDATED.subprocessors} />.{' '}
            <PolicyVersionsLink policy="subprocessors" />
          </>
        }
      />

      <PaperBody>
        <Clause id="current" labelledBy="agi-subprocessors-current-title">
          <ClauseTitle id="agi-subprocessors-current-title">Current subprocessors.</ClauseTitle>
          <Terms caption="Subprocessors" rows={subRows()} />
        </Clause>

        <Clause id="own-server" labelledBy="agi-subprocessors-own-server-title">
          <ClauseTitle id="agi-subprocessors-own-server-title">
            What runs on our own server.
          </ClauseTitle>
          <p>
            {LEGAL_ENTITY} runs the web app, the database, the store that counts request limits and
            their logs on one server, which we operate ourselves in the United States. It is not in
            a commercial data centre. We are not our own subprocessor, so it has no row above. What
            that means for security and for outages is on{' '}
            <PageLink href="/security">/security</PageLink>.
          </p>
          <p>
            <strong>What the move changed.</strong> No new company receives your data because of it.
            Upstash and Fly.io have left the list. Neon gets no new data. Vercel no longer runs the
            app. Cloudflare, which was already here, now carries all of our traffic and keeps our
            encrypted backups. If you object to that, write to us within 30 days of the date at the
            top of this page, and section 05 of the <PageLink href="/dpa#s-05">DPA</PageLink>{' '}
            applies as it does for a new subprocessor.
          </p>
          <p>
            The outside alarm that tells us when the server stops gets a short signal from it, with
            no customer data.
          </p>
        </Clause>

        <Clause id="changes" labelledBy="agi-subprocessors-changes-title">
          <ClauseTitle id="agi-subprocessors-changes-title">
            How you find out about a change.
          </ClauseTitle>
          <p>
            Additions and replacements are published on this page and recorded on{' '}
            <PageLink href="/release-notes">/changelog</PageLink>, which you can subscribe to.{' '}
            <strong>We do not promise emailed notice.</strong> The product sends email to one
            address at a time, the messages listed in the Resend row above. The only tool that mails
            a list of people is for notices about a security incident, so we do not commit to email
            you about a subprocessor change. To object to a new subprocessor on reasonable data
            protection grounds, write to us within 30 days of publication. The objection and
            termination route is in section 05 of the <PageLink href="/dpa#s-05">DPA</PageLink>.
          </p>
        </Clause>

        <Clause id="corrections" labelledBy="agi-subprocessors-corrections-title">
          <ClauseTitle id="agi-subprocessors-corrections-title">
            Corrections, most recent first.
          </ClauseTitle>
          <p>
            Four reviews of what actually leaves this product, on 14 August, 12 September, 21
            September and 29 November, found this page had been wrong in both directions. Each
            correction is listed below.
          </p>

          <Notes items={CORRECTIONS} />
        </Clause>

        <Clause id="llm-providers" labelledBy="agi-subprocessors-llm-title">
          <ClauseTitle id="agi-subprocessors-llm-title">What about LLM providers?</ClauseTitle>
          <p>
            When you BYOK against Anthropic, OpenAI, Google, or any other provider, that provider
            becomes a processor of <em>your</em> data, on <em>your</em> contract, not ours. We do
            not process those prompts; the request goes from your client to the provider you
            targeted, and no row in the table above is in that path.
          </p>
          <p>
            <strong>Which surface that applies to, precisely.</strong> BYOK is a capability of the
            CLI, including developer sessions the VS Code extension starts through that CLI.{' '}
            <strong>
              The web app at agiworkforce.com and Desktop chat have no user-supplied-key path; a
              Desktop local coding session runs the CLI and can use a key you set up there.
            </strong>{' '}
            Every model request you make in a browser is a Cloud request on our keys, through the
            recipients listed above. We used to state the BYOK posture here without naming the
            surface, which invited exactly the wrong inference on the one surface where it does not
            hold. See <PageLink href="/byok">BYOK</PageLink> for the full posture.
          </p>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

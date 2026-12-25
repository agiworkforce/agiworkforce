import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { PolicyContents } from '@shared/components/legal/PolicyContents';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { NoteList } from '@/features/marketing/components/pages/company/Shared';
import {
  Container,
  Ledger,
  Prose,
  Section,
  Stack,
  type LedgerRow,
} from '@/features/marketing/components/system';
import { LegalTable } from '@/features/marketing/components/system/LegalTable';
import {
  CONTACT_EMAIL,
  CANONICAL_POLICY_ROUTES,
  CONTACT_SUBJECTS,
  GRIEVANCE_RESPONSE_TARGET_DAYS,
  LEGAL_ENTITY,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { MARKETING_EMAIL_CONSENT_PURPOSE } from '@/lib/consent-purposes';
import {
  METERING_EVIDENCE_RETENTION_DAYS,
  STATUTORY_RECORD_RETENTION_DAYS,
} from '@/lib/billing/financial-record-retention';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { ERASED_TABLE_COUNT } from '@/lib/legal/published-counts';
import { PUBLISHED_RETENTION_CRON_TIMES } from '@/lib/legal/published-cron-schedules';
import {
  PRODUCT_ANALYTICS_RETENTION_KEY,
  settingDefinition,
} from '@/features/admin/lib/settings-definitions';
import { RelativeDate } from '@shared/components/RelativeDate';

const STATUTORY_RECORD_RETENTION_YEARS = Math.round(STATUTORY_RECORD_RETENTION_DAYS / 365.25);
const METERING_EVIDENCE_RETENTION_YEARS = Math.round(METERING_EVIDENCE_RETENTION_DAYS / 365.25);

/** The page states the bounds the console enforces, read from the setting, so they cannot drift. */
function analyticsRetentionBounds(): { min: number; max: number; initial: number } {
  const definition = settingDefinition(PRODUCT_ANALYTICS_RETENTION_KEY);
  if (definition?.type !== 'integer' || definition.default === null) {
    throw new Error(PRODUCT_ANALYTICS_RETENTION_KEY);
  }
  return { min: definition.min, max: definition.max, initial: definition.default };
}
const ANALYTICS_RETENTION_DAYS = analyticsRetentionBounds();
const ANALYTICS_RETENTION_MAX_YEARS = Math.round(ANALYTICS_RETENTION_DAYS.max / 365.25);

export const metadata = buildMetadata({
  title: 'Privacy policy',
  description:
    'What AGI collects, what it does not, and how that differs across Local, BYOK and Cloud. Includes the retention schedule the product actually enforces.',
  path: '/privacy',
});

/** Source tests pin these claims to the code; change a claim and its test together. */

/** Must match the rendered section eyebrows exactly. */
const SECTIONS = [
  { label: 'Definitions', id: 's-definitions' },
  '00 · The mode decides the answer',
  '01 · What we collect',
  '02 · What we do not collect',
  '03 · How we use it, and on what basis',
  '04 · Sharing',
  { label: 'Who at AGI can see your content', id: 's-people' },
  { label: 'Google user data', id: 's-google' },
  '05 · Retention',
  { label: 'Security incidents', id: 's-incidents' },
  '06 · What you can change yourself',
  '07 · Your rights, and how to use them',
  '08 · International transfers',
  '09 · Children',
  '10 · Changes',
  '11 · Contact',
] as const;

const DEFINITIONS_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Personal data',
    value: 'Any information relating to an identified or identifiable person.',
  },
  {
    label: 'Processing',
    value: 'Anything done with personal data: collecting, storing, using, disclosing, deleting it.',
  },
  {
    label: 'Controller',
    value: 'The party that decides why and how personal data is processed.',
  },
  {
    label: 'Processor',
    value: <>The party that processes personal data on a controller&rsquo;s instruction.</>,
  },
  {
    label: 'Local',
    value: 'Running AGI entirely on your own device. Nothing about the conversation reaches us.',
  },
  {
    label: 'BYOK',
    value: 'Bring your own key: routing a request through your own account with a model provider.',
  },
  {
    label: 'Cloud',
    value: `The hosted, metered service ${LEGAL_ENTITY} operates, currently in public alpha.`,
  },
  {
    label: 'Subprocessor',
    value: (
      <>
        A third party we or our processor engage to help process personal data, listed at{' '}
        <PageLink href="/subprocessors" className="agi-ds-link">
          /subprocessors
        </PageLink>
        .
      </>
    ),
  },
];

const MODE_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Local',
    value: (
      <>
        <strong>Where your prompts go:</strong> from the CLI to Ollama or LM Studio on loopback.
        Nothing is transmitted to us and nothing is silently routed to BYOK or Cloud. The{' '}
        <PageLink href="/download" className="agi-ds-link">
          download page
        </PageLink>{' '}
        shows which CLI releases are published.
        <br />
        <strong>What we hold:</strong> nothing about the local model request. Desktop chat and the
        web app use Cloud; a Desktop local coding session runs the CLI and can use a model that
        Ollama or LM Studio serves on your computer.
      </>
    ),
  },
  {
    label: 'BYOK',
    value: (
      <>
        <strong>Where your prompts go:</strong> from your client straight to the provider you
        targeted, on your own API key. We are not in that request path.{' '}
        <strong>
          The CLI handles BYOK, including sessions started by the VS Code extension. Web and Desktop
          chat have no user-key path, so that work is Cloud; a Desktop local coding session runs the
          CLI and can use a provider key you set up there.
        </strong>
        <br />
        <strong>What we hold:</strong> not the provider key or prompt traffic. The CLI stores the
        key in the operating system credential store, or in owner-only files on Linux or when the
        keyring is turned off, and calls the provider directly. In VS Code, chat history stays
        scoped to the workspace. Managed Cloud sends requests to AGI. The extension keeps its
        browser sign-in credentials in VS Code SecretStorage. If you use account memory or send
        feedback, that data goes to AGI. Usage events are off by default. Managed Cloud events
        require the extension setting, VS Code telemetry settings and account analytics consent to
        allow them.
      </>
    ),
  },
  {
    label: 'Cloud',
    value: (
      <>
        <strong>Where your prompts go:</strong> through our gateway to the provider serving the
        model you selected. On the Free plan&rsquo;s default model, AGI chooses the provider, as
        section 01 sets out. Cloud is in public alpha.
        <br />
        <strong>What we hold:</strong> conversations, files, projects, memories, schedules and
        settings, so they sync across your devices. This is the only mode where we act as your
        processor. See the{' '}
        <PageLink href="/dpa" className="agi-ds-link">
          DPA
        </PageLink>
        .
      </>
    ),
  },
];

const COLLECT_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Account',
    value: (
      <>
        <strong>Examples:</strong> email, account ID, authentication metadata held by our identity
        provider. The outcome of the age check: whether the account holder was found to be at least{' '}
        {ACCOUNT_MINIMUM_AGE}, the minimum age it was judged against, whether it came from an age
        you gave or a phone&rsquo;s age range, the app it came from and when. Never the age itself,
        an age range or a birth date. Section 09 says how the age is asked.
        <br />
        <strong>Why, and how it is protected:</strong> authentication, and optional marketing email
        only if you choose &ldquo;{MARKETING_EMAIL_CONSENT_PURPOSE.label}&rdquo; separately. We do
        not store your password ourselves.
      </>
    ),
  },
  {
    label: 'Billing',
    value: (
      <>
        <strong>Examples:</strong> Stripe customer ID, plan, invoice metadata. Card details go to
        Stripe directly and we never see or store them.
        <br />
        <strong>Why, and how it is protected:</strong> subscription management.
      </>
    ),
  },
  {
    label: 'Conversations (Cloud)',
    value: (
      <>
        <strong>Examples:</strong> threads, messages, tool calls, and references to attached files.
        <br />
        <strong>Why, and how it is protected:</strong> cross-device sync. Two layers of access
        control: every route resolves the authenticated user and scopes the query to them, and
        Postgres row-level security policies are forced on the user-scoped tables behind the sync
        paths that bind the request identity per connection. It is defence in depth, not one
        absolute switch.
      </>
    ),
  },
  {
    label: 'Files you upload or generate',
    value: (
      <>
        <strong>Examples:</strong> attachments, generated images, and other stored media.
        <br />
        <strong>Why, and how it is protected:</strong> stored in Cloudflare R2 and catalogued in
        Neon. The product gives clients an authenticated same-origin file route that requires both
        the owning account and its active Personal or organisation workspace to match. Missing,
        deleted, foreign, and inactive-workspace files all return the same not-found response, and
        those responses are private and not stored by browser caches. New uploads and generated
        files, videos included, are written to a private bucket and are served to you through that
        signed-in, workspace-scoped route. Profile pictures are the exception: they are stored in a
        public R2 bucket, the product returns their address to you and to the members of your
        workspace, and anyone who has that address can open the picture without signing in. Files
        stored before uploads and generated files moved to the private bucket may remain in the
        public bucket, and anyone who obtains the underlying storage URL of one can open it without
        signing in. A data export you request can include these files in its archive, which you
        download through a short-lived signed link, and anyone who has that link can open the
        archive without signing in until the link expires.
        <br />
        <strong>Location and camera details in pictures:</strong> before a picture you attach in the
        AGI web, desktop or mobile app leaves your device, AGI removes the location, camera and time
        details stored inside it, keeping only what is needed to show it the right way up and in the
        right colours. A picture that cannot be read well enough to do this is not sent. The file
        name is kept as you gave it.
      </>
    ),
  },
  {
    label: 'Voice and audio',
    value: (
      <>
        <strong>Examples:</strong> microphone audio, captured only while you are dictating into the
        composer or holding a Voice Mode conversation, and the text that comes back from it.
        <br />
        <strong>Why, and how it is protected:</strong> turning speech into text, and holding a
        spoken conversation. Nothing is captured until you start one of the two. Dictation sends the
        recording to OpenAI&rsquo;s transcription endpoint; Voice Mode opens a realtime session with
        OpenAI and your microphone audio streams from your browser to that session for as long as it
        runs. <strong>We do not store the audio.</strong> The dictation route passes the bytes on
        and keeps none, and a voice session record holds that session&rsquo;s settings and a pointer
        into the transcript, with no audio in it. The text transcript is kept as ordinary
        conversation content and follows the conversation rows above. There is no voiceprint,
        speaker identification or other biometric identifier anywhere in this product, and nothing
        here infers who is speaking. What OpenAI does with audio it receives is its own published
        practice, named on{' '}
        <PageLink href="/subprocessors" className="agi-ds-link">
          /subprocessors
        </PageLink>
        , not a promise we can make for it.
      </>
    ),
  },
  {
    label: "What the assistant's tools record",
    value: (
      <>
        <strong>Examples:</strong> when the assistant searches the web, fetches a page, runs code or
        calls a connector, the tool call and what came back are kept in the conversation. Each
        connector call is also logged with the connector, the tool, the time and whether it worked,
        never the arguments and never the result. A screenshot is taken only when you choose to
        capture one in the feedback form: your browser asks which screen, window or tab to share,
        one still picture is captured, and it is attached to your feedback.
        <br />
        <strong>Why, and how it is protected:</strong> doing the task you asked for. A web search
        sends your query to Perplexity. A sandbox run sends E2B the code and the files it works on
        and, for a script that reads from your connected apps, what those reads return; this happens
        only where sandbox execution is switched on. Both are named on{' '}
        <PageLink href="/subprocessors" className="agi-ds-link">
          /subprocessors
        </PageLink>
        . Tool calls follow the conversation&rsquo;s retention in section 05. The web app cannot
        watch your screen or your other tabs on its own. Browser control and computer use belong to
        the Chrome extension; what it captures, including screenshots of the tab that cannot be
        redacted, is set out on{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.agentPermissions} className="agi-ds-link">
          /agent-permissions
        </PageLink>
        . When you attach a page in the Chrome extension, or run a page command on it, the extension
        sends up to 30,000 characters taken from that page: its visible text and what is currently
        in its visible form fields, such as a name, an address or a message you have typed but not
        sent. Fields it recognizes as password, payment card, one-time code, PIN or Social Security
        number fields are left out, and strings that look like keys, tokens, card numbers or
        passwords are removed before it is sent. Each chat request from the extension also carries
        your browser&rsquo;s time zone name, such as America/Chicago, so times in answers are local;
        the extension reads no coordinates or street address. When you turn on Browsing history in
        the Chrome extension and allow a search, it sends the titles, addresses and last visit times
        of at most 20 matching pages for that answer, with sign-in details and secret-looking parts
        of each address removed; during browser control on a site you have allowed, the assistant
        can also read that tab&rsquo;s console messages and the address, method, status, type,
        timing and size of its network requests, never their bodies or headers; and the extension
        records in your account each action it takes, when it took it, whether it worked and the
        website it acted on, but not the page. The use of information the Chrome extension receives,
        including page text, form field contents, addresses and screenshots of the tabs you choose,
        will adhere to the{' '}
        <a
          href="https://developer.chrome.com/docs/webstore/program-policies/policies"
          className="agi-ds-link"
        >
          Chrome Web Store User Data Policy
        </a>
        , including the{' '}
        <a
          href="https://developer.chrome.com/docs/webstore/program-policies/limited-use"
          className="agi-ds-link"
        >
          Limited Use requirements
        </a>
        . It is used only to do the task you asked for, is never sold, and is never used for
        advertising.
      </>
    ),
  },
  {
    label: 'Conversations (Local)',
    value: (
      <>
        <strong>Examples:</strong> CLI sessions sent to Ollama or LM Studio on loopback. Not
        silently routed to BYOK or Cloud.
        <br />
        <strong>Why, and how it is protected:</strong> Cloud is not in the model request path.
      </>
    ),
  },
  {
    label: 'BYOK keys',
    value: (
      <>
        <strong>Examples:</strong> provider credentials saved by the CLI in the operating system
        credential store, or in owner-only files on Linux or when the keyring is turned off.
        <br />
        <strong>Why, and how it is protected:</strong> the CLI reads the key locally and sends
        requests directly to the selected provider; Cloud does not receive it.
      </>
    ),
  },
  {
    label: 'Telemetry',
    value: (
      <>
        <strong>Examples:</strong> Browser error and performance reports via Sentry use the
        telemetry consent in Settings; Google Analytics page views use the analytics choice in the
        cookie banner. Both browser gates fail closed. Server and edge operational error reporting
        can run when Sentry is configured and does not use the browser setting.
        <br />
        <strong>Why, and how it is protected:</strong> operational visibility. Request bodies, query
        strings, cookies, headers and prompt- or content-named fields are removed. Free-text
        diagnostic messages may remain after secrets are masked. Consented browser reports retain a
        stable user id so a crash can be tied to a session; server and edge reports do not.
      </>
    ),
  },
  {
    label: 'Logs and security events',
    value: (
      <>
        <strong>Examples:</strong> server logs with bearer tokens redacted, plus an append-only
        security audit log of account-lifecycle and administrative events.
        <br />
        <strong>Why, and how it is protected:</strong> debugging, abuse prevention, and incident
        investigation.
      </>
    ),
  },
  {
    label: 'Referral program checks',
    value: (
      <>
        <strong>Examples:</strong> when you join through a referral link, a one-way hash of the
        network you signed up from, and a comparison of your app installations, your card&rsquo;s
        Stripe fingerprint and a normalized form of your email address with those of the person who
        referred you. Card fingerprints are read from Stripe when a reward falls due and are not
        stored by us.
        <br />
        <strong>Why, and how it is protected:</strong> stopping self-referral and reward abuse. A
        match withholds the reward and records why. The network hash stays with the referral record
        and is deleted with your account.
      </>
    ),
  },
  {
    label: 'Things you send us on purpose',
    value: (
      <>
        <strong>Examples:</strong> feedback (your subject, message, and optionally a diagnostic log
        we scrub for secrets before storing), content reports (the category, your note, and a short
        excerpt of the message you are reporting), and support conversations, including what you
        write to the support assistant and the contact address you give when you ask for a person.
        <br />
        <strong>Why, and how it is protected:</strong> answering you and fixing what you reported. A
        support conversation is kept so you can come back to it: with your account while the account
        exists, and deleted with it; if you were signed out, for 90 days after your last message. A
        case you opened by asking for a person stays with its conversation until it is closed, and a
        case opened while signed out is deleted 365 days after it closes. Support emails say that
        there is an update and link to the conversation; they do not contain it.
      </>
    ),
  },
  {
    label: 'Records you create by using the product',
    value: (
      <>
        <strong>Examples:</strong> your search history, and the memories the assistant keeps about
        you when you enable them.
        <br />
        <strong>Why, and how it is protected:</strong> making search and the assistant useful across
        sessions. Both are yours to clear: search history has a clear action, and memory is off
        unless you turn it on.
      </>
    ),
  },
  {
    label: 'Profile details you choose to add',
    value: (
      <>
        <strong>Examples:</strong> display name, avatar, and optional fields such as a phone number,
        stored with your settings.
        <br />
        <strong>Why, and how it is protected:</strong> personalising the product. Optional means
        optional: nothing here is required to use an account.
      </>
    ),
  },
  {
    label: 'Enterprise contact list',
    value: (
      <>
        <strong>Examples:</strong> your email address, if you ask us to discuss contract-scoped
        Enterprise access or additional Enterprise capabilities with you.
        <br />
        <strong>Why, and how it is protected:</strong> only what you consented to, recorded per
        purpose before the address is stored. You can be asked about product updates separately and
        decline that without leaving the list.
      </>
    ),
  },
  {
    label: 'Devices and downloads',
    value: (
      <>
        <strong>Examples:</strong> push tokens for the mobile apps. For a desktop download: a hashed
        IP, the user-agent, the referring page and a coarse country in the download record, and
        separately, your <em>unhashed</em> IP address in our server logs. Remote Control is not
        offered yet: pairing is refused, and we collect no pairing or relay data. If we offer it,
        pairing a device would create a pairing record holding the pairing code, your account and
        the workspace it was made in, the paired device identifiers and a rotating connection
        credential.
        <br />
        <strong>Why, and how it is protected:</strong> delivering notifications you asked for,
        connecting the devices you paired, and understanding which builds are being downloaded.{' '}
        <strong>
          Two caveats. The hash in the download record uses a fixed salt, so it is pseudonymous
          rather than anonymous: anyone holding both the hash and a candidate address can confirm a
          match. And the download endpoint separately writes the raw IP to application logs for
          abuse detection, which the hashing does not cover.
        </strong>{' '}
        Both are improvements we owe you rather than controls we are claiming.
      </>
    ),
  },
  {
    label: 'Directory-provisioned identities (Enterprise)',
    value: (
      <>
        <strong>Examples:</strong> when your employer connects a directory, the name, email and
        directory identifier it sends us for each user it provisions.
        <br />
        <strong>Why, and how it is protected:</strong> creating and deactivating accounts on your
        organisation&rsquo;s instruction. Your employer decides what is sent; we act on it.
      </>
    ),
  },
];

const NOT_COLLECTED: readonly { title: string; body: React.ReactNode }[] = [
  {
    title: 'Training data',
    body: (
      <>
        AGI does not train AGI-owned models on customer prompts, responses, or files. In Managed
        Cloud, we send prompts and attached content to the provider serving the model you select and
        receive its response; on the Free plan’s default model that provider is chosen by AGI, as
        section 01 sets out. Some models are reached through OpenRouter or through an inference
        gateway instead of directly, and{' '}
        <PageLink href="/subprocessors" className="agi-ds-link">
          /subprocessors
        </PageLink>{' '}
        names each of those and the condition under which it carries a request. Those third parties
        handle that content under their applicable terms and data-use policies; this statement about
        AGI-owned models is not a promise on their behalf. In BYOK mode, provider handling is
        governed by your own provider account and terms.
      </>
    ),
  },
  {
    title: 'Provider traffic in BYOK mode',
    body: 'When you BYOK against Anthropic, OpenAI, Google or another provider, the request goes from your client to the provider. We do not see, log, or store that traffic.',
  },
  {
    title: 'Local-mode anything',
    body: 'Local mode uses on-device or local model routes and does not silently send chats, files, or developer sessions to BYOK providers or Cloud.',
  },
  {
    title: 'Advertising and cross-context profiles',
    body: 'We run no advertising, set no advertising cookies, and do not sell or share personal data for cross-context behavioural advertising.',
  },
];

const BASIS_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Creating and running your account',
    value: (
      <>
        <strong>Data used:</strong> email, account identifier, authentication metadata, settings.
        <br />
        <strong>Basis:</strong> <strong>performance of a contract.</strong> You asked us to run an
        account; it cannot exist without these.
      </>
    ),
  },
  {
    label: 'Running the assistant (Cloud)',
    value: (
      <>
        <strong>Data used:</strong> conversations, files, projects, memories, schedules.
        <br />
        <strong>Basis:</strong> <strong>performance of a contract.</strong> This is the service
        itself. Local and BYOK do not produce this data for us at all.
      </>
    ),
  },
  {
    label: 'Taking payment',
    value: (
      <>
        <strong>Data used:</strong> billing identifiers, plan, invoice metadata. Card numbers go to
        Stripe and never reach us.
        <br />
        <strong>Basis:</strong> <strong>performance of a contract</strong>, and{' '}
        <strong>legal obligation</strong> for the records tax and accounting law requires us to
        keep.
      </>
    ),
  },
  {
    label: 'Answering you',
    value: (
      <>
        <strong>Data used:</strong> support conversations, feedback, content reports.
        <br />
        <strong>Basis:</strong> <strong>performance of a contract</strong> when you are a customer;{' '}
        <strong>legitimate interests</strong> otherwise. You initiated the contact, and we cannot
        reply without keeping what you sent.
      </>
    ),
  },
  {
    label: 'Keeping the service secure and available',
    value: (
      <>
        <strong>Data used:</strong> server logs, server and edge operational error reports, the
        security audit log, rate-limiting state, account status.
        <br />
        <strong>Basis:</strong> <strong>legitimate interests.</strong> Every user has an interest in
        the service not being taken over or abused, the data is operational rather than content, and
        you cannot opt out of it without also opting out of being protected by it.
      </>
    ),
  },
  {
    label: 'Preventing referral abuse',
    value: (
      <>
        <strong>Data used:</strong> the referral program checks described above.
        <br />
        <strong>Basis:</strong> <strong>legitimate interests.</strong> Referral rewards are meant
        for genuine new customers, and the checks compare signals you already give us or Stripe
        already holds instead of adding new tracking.
      </>
    ),
  },
  {
    label: 'Understanding which builds are downloaded',
    value: (
      <>
        <strong>Data used:</strong> download records: hashed IP, user-agent, referrer, coarse
        country, plus the raw IP in server logs, as section 01 says.
        <br />
        <strong>Basis:</strong> <strong>legitimate interests.</strong> Narrow. The caveats about the
        fixed salt and the raw log entry are in section 01.
      </>
    ),
  },
  {
    label: 'Crash and error reporting',
    value: (
      <>
        <strong>Data used:</strong> consented browser error reports with a stable user id. Sensitive
        request fields are removed and free-text diagnostics are masked for secret-shaped values.
        <br />
        <strong>Basis:</strong> <strong>your consent.</strong> Off unless you turn it on in
        settings. Server and edge operational error reporting falls under Keeping the service secure
        and available above and does not attach a stable user id.
      </>
    ),
  },
  {
    label: 'Product analytics',
    value: (
      <>
        <strong>Data used:</strong> aggregated page views on this site, and product usage events
        from the AGI apps on web, desktop, mobile, Chrome, VS Code and the command line, recorded
        against your account: that a response was stopped or regenerated, that a suggested edit was
        accepted or dismissed, and similar product steps, with labels from fixed lists such as your
        plan or the model provider. When an app sends us events, our server also adds two coarse
        labels, worked out from what that request states about where it came from: the kind of
        device (desktop, mobile or tablet) and the operating system family (Windows, macOS, Linux,
        iOS, Android or ChromeOS). A label is left empty when the request does not say. No version
        number is kept, and the raw user-agent is not stored with the event. We use the stored
        labels only to count how the product is used, such as how many people use it on a phone, and
        they never decide what your plan includes, what you pay, your usage limits or any security
        check. Events never carry your messages, code, files or file names.
        <br />
        <strong>Basis:</strong> <strong>your consent.</strong> Nothing loads or is recorded until
        you give it, and the gate fails closed: if your choice cannot be read, analytics stays off.
        Analytics consent given before this disclosure (notice revision product-analytics-v1)
        covered page views only, so the app events need you to allow analytics again. Change it any
        time from Settings in any AGI app or on the data rights page; a workspace administrator can
        also turn it off for every member.
      </>
    ),
  },
  {
    label: 'Releasing new features in stages',
    value: (
      <>
        <strong>Data used:</strong> the same two coarse labels, the kind of device and the operating
        system family, read from a request when it arrives and not stored.
        <br />
        <strong>Basis:</strong> <strong>legitimate interests.</strong> A new feature can be offered
        to some devices before others so a fault reaches fewer people. It does not depend on your
        analytics choice, and it never decides what your plan includes, what you pay, your usage
        limits or any security check.
      </>
    ),
  },
  {
    label: 'Telling you when something opens',
    value: (
      <>
        <strong>Data used:</strong> the email you gave the early-access list.
        <br />
        <strong>Basis:</strong> <strong>your consent</strong>, recorded per purpose against the
        revision of this notice you were shown, before the address is stored.
      </>
    ),
  },
  {
    label: 'Marketing email',
    value: (
      <>
        <strong>Data used:</strong> your account email.
        <br />
        <strong>Purpose:</strong> {MARKETING_EMAIL_CONSENT_PURPOSE.label}
        <br />
        <strong>Basis:</strong> <strong>your consent</strong>, asked in a separate unticked box when
        you first accept the terms on the screen shown after signing in, if no decision is on record
        for this purpose. The log-in or sign-up screen does not ask. You can also choose in
        Settings, Privacy, or withdraw on the{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.dataRights} className="agi-ds-link">
          data rights page
        </PageLink>
        . Your decision is recorded against the revision of the privacy notice you were shown. No
        marketing email is sent by the product yet.
      </>
    ),
  },
  {
    label: 'Complying with the law',
    value: (
      <>
        <strong>Data used:</strong> whatever a valid legal process compels, narrowed to the minimum.
        <br />
        <strong>Basis:</strong> <strong>legal obligation.</strong>
      </>
    ),
  },
];

const RETENTION_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Account and its content',
    value: (
      <>
        <strong>Retention:</strong> kept while your account is active. A deletion request schedules
        erasure 24 hours later, and a daily job then carries it out. If an active legal hold covers
        your account, erasure waits until the hold is released.
        <br />
        <strong>Enforced by:</strong> the request records a deletion timestamp and schedules erasure
        24 hours out; a daily scheduled job then erases your user-scoped records and stored objects
        and deletes your identity at our authentication provider. The job checks for a legal hold
        first and erases nothing while one covers the account.
      </>
    ),
  },
  {
    label: 'Billing records',
    value: (
      <>
        <strong>Retention:</strong> erased with the account, or aged out at the end of the statutory
        record-keeping period ({STATUTORY_RECORD_RETENTION_YEARS} years), whichever comes first for
        that row.
        <br />
        <strong>Enforced by:</strong> your subscription, credit ledger and usage rows are erased
        with everything else. Four things survive on purpose, and you should know about them: an
        organisation&rsquo;s billing history keeps the ledger row with your user id removed, because
        the record belongs to that organisation rather than to you; double-charge protection keys
        and any payment still moving when you delete are kept, because deleting those can charge you
        twice or lose money we owe you; a refund request is kept as a financial record for{' '}
        {STATUTORY_RECORD_RETENTION_YEARS} years from when it was made, with your user id, what you
        wrote and the reviewer&rsquo;s note removed, and one still pending is first closed as
        declined; and Stripe holds its own record of your payments and invoices under its retention,
        not ours: card numbers go to Stripe directly and never reach us. A daily scheduled job now
        enforces a maximum age on the rows that outlive an account. Books of account (the credit
        ledger and the organisation usage ledger) are kept {STATUTORY_RECORD_RETENTION_YEARS} years
        and then deleted, and the request-shaped metadata beside them is emptied after{' '}
        {METERING_EVIDENCE_RETENTION_YEARS} years because the amount, the type and the date are the
        record, not the routing detail. Metering events are deleted after{' '}
        {METERING_EVIDENCE_RETENTION_YEARS} years and their metadata emptied after 180 days.
        Double-charge protection keys are deleted once their 24-hour window closes, completed
        settlement jobs 90 days after they finish, and payment-webhook receipts 180 days after
        processing, with any error text they captured cleared after 30 days. Two things carry no
        maximum age and we will not pretend otherwise: your current plan row and your current credit
        balance, because ageing those out would cancel a live subscription or delete credits you
        paid for. They go when the account goes.
      </>
    ),
  },
  {
    label: 'Conversations (Cloud)',
    value: (
      <>
        <strong>Retention:</strong> kept until you delete them or delete your account, unless your
        organisation has switched on a retention window, in which case that window also applies. A
        deleted conversation can be restored for 30 days, then a daily job permanently deletes it
        with its messages and search index.
        <br />
        <strong>Enforced by:</strong> nothing expires a personal conversation automatically. A
        conversation that belongs to an organisation workspace is different:{' '}
        <strong>
          an owner can set a retention window on that workspace, and a nightly scheduled job then
          permanently deletes workspace conversations with no activity for longer than it
        </strong>
        . That sweep is off unless the workspace switches it on, it never touches a personal
        conversation, conversations under a legal hold are withheld from it, and every run is
        recorded. This page previously said no such window was enforced; the job was running, and
        the denial is corrected here rather than quietly dropped.
      </>
    ),
  },
  {
    label: 'Temporary chats (Cloud)',
    value: (
      <>
        <strong>Retention:</strong> about 30 days.
        <br />
        <strong>Enforced by:</strong> a daily scheduled job hard-deletes temporary conversations
        past the window; messages go with them. A workspace legal hold that covers a conversation
        keeps it until the hold is released.
      </>
    ),
  },
  {
    label: 'Background jobs (Cloud)',
    value: (
      <>
        <strong>Retention:</strong> up to 30 days.
        <br />
        <strong>Enforced by:</strong> the job runner, every few minutes. Jobs that finished are
        deleted within 30 days. Jobs that failed for good, including Gmail and Google Calendar
        trigger events, are deleted 30 days after they fail.
      </>
    ),
  },
  {
    label: 'Deleted files',
    value: (
      <>
        <strong>Retention:</strong> 30 days in the recently-deleted bin, then the bytes are removed.
        <br />
        <strong>Enforced by:</strong> a daily scheduled job hard-deletes the records and deletes the
        underlying objects from storage. If an object deletion fails, the record survives and the
        next run retries it.
      </>
    ),
  },
  {
    label: 'Sandboxes',
    value: (
      <>
        <strong>Retention:</strong> within 24 hours of creation, or sooner once its resume mapping
        is gone.
        <br />
        <strong>Enforced by:</strong> a scheduled job that runs every hour enforces a 24-hour age
        cap on every sandbox (matching the resume mapping&rsquo;s own 24-hour expiry) and reclaims
        it at that cap or as soon as the mapping no longer points to it, whichever comes first. A
        sandbox that is merely paused gives its slot up after two hours rather than twenty-four.
      </>
    ),
  },
  {
    label: 'Remote Control pairings',
    value: (
      <>
        <strong>Retention:</strong> none today, because Remote Control is not offered yet and no
        pairing record is made. If it is offered, a record is kept while the pairing lasts, at most
        seven days from when it was made, plus about an hour after it expires.
        <br />
        <strong>Enforced by:</strong> the server refuses new pairings while Remote Control is not
        offered. Once offered, the signaling server deletes the pairing record when either device
        ends the pairing; otherwise its sweep deletes it about an hour after the pairing expires.
        Deleting your account deletes it too. It is left out of your data export because it holds a
        live credential.
      </>
    ),
  },
  {
    label: 'Feedback and response ratings',
    value: (
      <>
        <strong>Retention:</strong> kept until you delete your account. Nothing ages them out
        earlier.
        <br />
        <strong>Enforced by:</strong> account deletion erases the feedback records, ratings
        included, and deletes any screenshot you attached to feedback from storage. If a screenshot
        cannot be deleted, the record is kept and the next run tries again. A new rating on a reply
        replaces your earlier rating on that reply. Feedback sent without signing in is not tied to
        an account, so account deletion does not reach it. Ask at{' '}
        <PageLink href="/privacy/requests" className="agi-ds-link">
          /privacy/requests
        </PageLink>{' '}
        and we will remove it.
      </>
    ),
  },
  {
    label: 'Product analytics events',
    value: (
      <>
        <strong>Retention:</strong> deleted once they are older than the analytics retention period
        we set: {ANALYTICS_RETENTION_DAYS.initial} days unless we set another, which can be from{' '}
        {ANALYTICS_RETENTION_DAYS.min} day to {ANALYTICS_RETENTION_DAYS.max.toLocaleString('en-US')}{' '}
        days (about {ANALYTICS_RETENTION_MAX_YEARS} years). Daily totals across all accounts are
        kept. Deleting your account deletes your events sooner.
        <br />
        <strong>Enforced by:</strong> a scheduled job every night deletes events older than the
        period. If the period cannot be read that night, the job deletes nothing rather than guess,
        and a later run deletes what is due. Account deletion erases your events with the rest of
        your account.
      </>
    ),
  },
  {
    label: 'Security audit log',
    value: (
      <>
        <strong>Retention:</strong> 90 days.
        <br />
        <strong>Enforced by:</strong> a database routine deletes entries older than 90 days, run by
        a <strong>scheduled job every night</strong>:{' '}
        <code>/api/cron/purge-security-audit-logs</code> at{' '}
        {PUBLISHED_RETENTION_CRON_TIMES.securityAuditLogs}, registered in <code>vercel.json</code>.
        This entry previously said the routine was run by an administrator rather than on a
        schedule; that stopped being true when the cron was added, and the policy is corrected here
        rather than left understating what happens.
      </>
    ),
  },
  {
    label: 'Server logs and backups',
    value: (
      <>
        <strong>Retention:</strong> vendor-governed.
        <br />
        <strong>Enforced by:</strong> platform logs and database or object-storage snapshots are
        retained according to our hosting vendors&rsquo; own configuration. We do not operate a
        separate process that reaches into vendor snapshots to remove individual records, and we
        will not claim a number we do not set.
      </>
    ),
  },
];

const SURVIVORS_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Security and organisation audit log entries naming you',
    value:
      'Both audit trails are append-only integrity controls, enforced by database privilege rather than by our code. On the security trail the application role can add an entry but cannot update or delete one; on the organisation trail it cannot insert either, and writes go through a privileged routine instead. That is the point of an audit trail. Erasure does not purge them. We are recording that as a gap rather than describing the erasure as total: a separate privileged routine exists to purge them, and it is not part of the automatic path.',
  },
  {
    label: 'A record that you were erased',
    value:
      'A suppression entry survives so the system can tell that this subject must stay erased. Deleting it would erase the evidence that the erasure happened.',
  },
  {
    label: 'Double-charge protection keys and payments still moving',
    value:
      'Deleting these can charge you twice or lose a settlement owed to you. They outlive the account they protected.',
  },
  {
    label: 'Refund decisions',
    value: (
      <>
        What was charged, what was refunded and how it was decided is a record tax and accounting
        law requires us to keep, so a refund request outlives the account, and one still pending
        when the account is deleted is first closed as declined and can no longer be reviewed. We
        remove your user id, what you wrote in the request and the reviewer&rsquo;s note, and keep
        the rest: the charge&rsquo;s amount, currency, date and type, the reason category recorded,
        whether it was a statutory withdrawal, the billing country if one was recorded, our
        assessment and the amount it proposed, what was refunded and the refund&rsquo;s status at
        the payment processor, when and by whom or what it was decided, and whether it came through
        the form, the support assistant or our staff. The record is not anonymous: its charge
        reference, and any refund reference, still match the payment&rsquo;s record at Stripe, or at
        the App Store or Google Play for a purchase made there. A daily job deletes it{' '}
        {STATUTORY_RECORD_RETENTION_YEARS} years after the request was made.
      </>
    ),
  },
  {
    label: 'Rows that belong to an organisation rather than to you',
    value:
      "An organisation's billing ledger keeps the row with your user id removed; files you added to a shared project keep the file and drop the attribution; abuse reports you filed about someone else keep the report and drop you. Deleting an organisation because its creator left would erase every other member.",
  },
  {
    label: "Stripe's own records",
    value:
      'Your payments and invoices sit with Stripe under its retention, not ours. Card numbers go to Stripe directly and never reach us.',
  },
  {
    label: 'Anything given without an account, keyed to an address',
    value: (
      <>
        <strong>
          An early-access email, a consent decision or a rights request made without signing in is
          not reachable by account deletion
        </strong>
        , because there is no account to delete. Nothing ages those out automatically either. Use
        the request form at{' '}
        <PageLink href="/privacy/requests" className="agi-ds-link">
          /privacy/requests
        </PageLink>{' '}
        and we will remove them.
      </>
    ),
  },
];

const CONTROLS_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Export your data',
    value:
      'Account settings. Downloads the reviewed personal and account-data sections with a completeness record. Complete means every reviewed section was read without skipped or truncated rows; partial names anything unavailable, skipped, or truncated. Live secrets, credential verifiers, and product-internal cost ledgers are intentionally excluded. Every export is rate limited and written to the security audit log. Where something is missing, use the access request in the next section.',
  },
  {
    label: 'Delete your account',
    value:
      'Account settings. Erasure is scheduled 24 hours out, then carried out by a daily job that also deletes your identity at our authentication provider. If an active legal hold covers your account, erasure waits until the hold is released. Read the survivors table in section 05 first. Cancellation is self-serve: sign back in and cancel from Settings > Account any time before the 24 hours are up.',
  },
  {
    label: 'Withdraw a consent',
    value: (
      <>
        <PageLink href="/privacy/requests" className="agi-ds-link">
          /privacy/requests
        </PageLink>
        . For consent held against your account: per purpose, one click, immediate. Consent you gave
        without an account, as on an early-access form, is withdrawn by a request on the form on
        that page. Withdrawing an optional purpose never costs you access to anything you did not
        withdraw.
      </>
    ),
  },
  {
    label: 'Turn analytics off',
    value: (
      <>
        The cookie preferences dialog, reachable from{' '}
        <PageLink href="/cookies" className="agi-ds-link">
          /cookies
        </PageLink>
        . It is already off until you turn it on; this is how you change your mind.
      </>
    ),
  },
  {
    label: 'Turn crash reporting off',
    value:
      'Settings. A separate switch from analytics, in a different place, because they are different vendors doing different things. We would rather say that than imply one toggle covers both.',
  },
  {
    label: 'Clear your search history',
    value: 'Settings. Removes the stored history for your account.',
  },
  {
    label: 'Memory',
    value:
      'Off unless you enable it. When on, the assistant keeps facts about you across sessions, and you can remove them.',
  },
  {
    label: 'Temporary chat',
    value:
      'The composer. A temporary conversation is hard-deleted by a daily job about 30 days later, messages with it, unless a workspace legal hold covers it.',
  },
  {
    label: 'Delete a conversation or a file',
    value:
      'In the product. Deleted files sit in a recently-deleted bin for 30 days, then the bytes are removed from storage.',
  },
  {
    label: 'Choose where a request goes',
    value: (
      <>
        In the CLI, Local keeps the conversation on your machine and sends us nothing; BYOK goes
        straight to your provider on your key. The{' '}
        <PageLink href="/download" className="agi-ds-link">
          download page
        </PageLink>{' '}
        shows which CLI releases are published. The VS Code extension uses the local CLI for Local
        and BYOK sessions. Web and Desktop chat use Cloud; Desktop local coding sessions run the CLI
        and can use a local model or your own provider key.
      </>
    ),
  },
];

const GOOGLE_DATA_LEDGER: readonly LedgerRow[] = [
  {
    label: 'Access',
    value:
      'Only after you connect a Google account, and only when you ask for it in a chat or in a routine you set up. A routine that starts on new mail receives the sender, recipients, subject, labels and a snippet of up to 500 characters of each new inbox message. Nothing syncs or indexes your Google account in the background.',
  },
  {
    label: 'Use',
    value:
      'Only to provide the feature you asked for, such as reading and drafting mail, sending a message you approve, reading and creating calendar events, searching and reading your Drive files and looking up contacts.',
  },
  {
    label: 'AI training',
    value:
      'We do not use Google user data to develop, improve or train generalized AI or machine learning models. Once a chat or routine can reach Google data, we send it only to AI providers whose terms bar training on it. If the model you picked cannot run that way, we tell you and send nothing.',
  },
  {
    label: 'Memory',
    value:
      'We do not save memories from a chat that holds Google data. That chat, the memories drawn from it and files imported from Google reach your other chats only when those chats are also kept to AI providers that do not train on them.',
  },
  {
    label: 'Transfer',
    value:
      'We do not sell it, and we do not transfer it to advertisers, data brokers or information resellers or use it for advertising or credit decisions. It goes only to the subprocessors that run your request, such as the AI provider serving it, and otherwise only for security, to comply with law, or in a merger or sale of assets with your prior consent.',
  },
  {
    label: 'People',
    value:
      'No one at AGI reads it unless you ask us to, for example by escalating a chat to human support, which sends us that chat; unless it is necessary for security, such as investigating abuse or a bug; or unless the law requires it.',
  },
  {
    label: 'Tokens',
    value: (
      <>
        The tokens that connect your account are encrypted at rest with AES-256-GCM. When you
        disconnect or delete your account, we ask Google to revoke them and erase our copy. You can
        also remove AGI at{' '}
        <a href="https://myaccount.google.com/permissions" className="agi-ds-link">
          myaccount.google.com/permissions
        </a>
        .
      </>
    ),
  },
  {
    label: 'Retention',
    value:
      "We keep no separate copy of what a connector retrieves. It persists only where it lands: in a chat reply and that chat's search index, in a routine's run history, or as a Drive file you import into a project. A deleted chat or project can be restored for 30 days and is then permanently deleted. Deleting a routine deletes its run history at once. Workspace retention settings also apply, and deleting your account erases all of it.",
  },
];

export default function PrivacyPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-privacy-title"
          eyebrow="Legal"
          title="Privacy policy."
          lede={
            <>
              What we collect, what we do not, and how that changes depending on which mode you run.{' '}
              <strong>
                AGI does not use customer conversation content to train AGI-owned models. We do not
                sell your data. Website users can use Cloud. On the Free plan, AGI chooses the
                default model and you may pick another model the plan includes, within a usage
                allowance. Paid plans are opening in stages, so an upgrade needs an access code or a
                place on the upgrade waitlist. The CLI supports Local and BYOK, including sessions
                started in VS Code. Managed cloud is open by default, not invite-only.
              </strong>{' '}
              Last updated: <RelativeDate date={POLICY_LAST_UPDATED.privacy} />. Cloud is in public
              alpha. <PolicyVersionsLink policy="privacy" />
            </>
          }
          ctas={[]}
        />

        <Container>
          <div className="agi-ds-sticky-scene">
            <div className="agi-ds-sticky-pane">
              <PolicyContents
                sections={SECTIONS}
                intro="Start with section 00: which mode you run changes almost every answer below it."
              />
            </div>
            <div className="agi-ds-sticky-flow">
              <Section
                id="s-definitions"
                labelledBy="agi-privacy-definitions-title"
                rule
                ground="2"
              >
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-definitions-title">
                    Definitions
                  </h2>
                  <Ledger caption="Definitions" rows={DEFINITIONS_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-00" labelledBy="agi-privacy-s00-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-privacy-s00-title">
                      00 · The mode decides the answer
                    </h2>
                    <Prose>
                      Most privacy policies have one answer. This product has three, because Local,
                      BYOK and Cloud are separate trust boundaries and your data goes to genuinely
                      different places in each. Read this table first; the rest of the page is
                      detail.
                    </Prose>
                  </div>
                  <Ledger caption="Mode and where your data goes" rows={MODE_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-01" labelledBy="agi-privacy-s01-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s01-title">
                    01 · What we collect
                  </h2>
                  <Ledger caption="What we collect" rows={COLLECT_LEDGER} />
                  <Prose size="sm">
                    <strong>Why this table grew.</strong> A review compared it against every write
                    path in the product and found the six categories above missing: the things you
                    send us on purpose (feedback with its diagnostic logs, content reports and
                    support transcripts), search history and memories, profile fields, the
                    early-access list, device tokens and download records, and directory-provisioned
                    identities. All of it was already being collected; this page had not kept up. If
                    you add a collection point and do not add a row here, that is the defect this
                    paragraph exists to prevent.
                  </Prose>
                  <Prose size="sm">
                    <strong>Hosted AI providers we may route requests to (Cloud):</strong>{' '}
                    Anthropic, OpenAI, Google and xAI directly. DeepSeek, Moonshot, Qwen and Zhipu
                    models whose weights are public go through OpenRouter, to hosts named on
                    /subprocessors. A Qwen or Zhipu model whose weights are closed goes to its
                    developer&rsquo;s own service first: Alibaba Cloud&rsquo;s Qwen Cloud in the
                    United States, or Z.ai, the service of a Chinese company, which generally
                    processes this data in Singapore and may pass it to its group companies in other
                    countries. Cloud sends nothing to DeepSeek&rsquo;s or Moonshot&rsquo;s own
                    services, because their operators are in a country on our exclusion list.
                    MiniMax models receive nothing from Cloud and are reachable only with your own
                    key. Which one depends on the model you select, with one exception.{' '}
                    <strong>On the Free plan, a chat on the default model goes to OpenAI</strong>. A
                    Free account may also pick a model from Anthropic or Qwen. A chat on the
                    Anthropic model goes to Anthropic, and a chat on the Qwen model goes through
                    OpenRouter to Alibaba Cloud, which processes it in its US East region. Cloud
                    serves no model on the free models list while that route is held under review.
                    The reply shows the model that answered. Alibaba&rsquo;s published privacy
                    notice says it never uses your data for model training; we rely on that
                    statement and cannot verify it.{' '}
                    <strong>
                      OpenRouter carries a Cloud request only on a route that names the hosts
                      allowed to serve it
                    </strong>
                    . For some OpenAI, Anthropic and Google models it is a failover route held to
                    the developer&rsquo;s own service. Seedance video generation is the one
                    exception, and goes through OpenRouter with no named host. The full current list
                    with regions is at{' '}
                    <PageLink href="/subprocessors" className="agi-ds-link">
                      /subprocessors
                    </PageLink>
                    . BYOK routes from your client directly to the provider; Local contacts none of
                    them.
                  </Prose>
                  <div className="agi-ds-card p-6">
                    <Stack gap="tight">
                      <h3 className="agi-ds-h3">
                        If you never opened an account and your data is in here anyway
                      </h3>
                      <Prose size="sm">
                        The rest of this notice is written to the person holding the account. This
                        part is written to everyone else. Text typed or pasted into a chat, files
                        uploaded to it, and whatever a connector fetches when an account holder
                        points the agent at a mailbox, calendar, drive or CRM routinely carries
                        personal data about people who never signed up: a colleague on the thread, a
                        guest on the invite, a name in the spreadsheet. So do the identities an
                        employer&rsquo;s directory provisions for people who may never sign in. We
                        do not ask those people for anything and we do not contact them; nothing in
                        the product does.
                      </Prose>
                      <Prose size="sm">
                        <strong>What happens to it.</strong> It is kept as part of the record it
                        arrived in and gets that record&rsquo;s treatment: the storage described in
                        the table above and the clock in section 05, nothing separate. In Local it
                        never reaches us. In BYOK it goes from the account holder&rsquo;s client to
                        their provider, not to us.
                      </Prose>
                      <Prose size="sm">
                        <strong>On what basis.</strong> In Cloud we hold it as the account
                        holder&rsquo;s processor and act on their instruction under the{' '}
                        <PageLink href="/dpa" className="agi-ds-link">
                          DPA
                        </PageLink>
                        ; they are the controller, and bringing your data in was their decision, not
                        ours. Our own processing rests on our contract with them rather than on any
                        consent from you, and the{' '}
                        <PageLink href="/terms" className="agi-ds-link">
                          terms
                        </PageLink>{' '}
                        make them confirm they were entitled to give it to us, including having
                        given any notice or obtained any consent your law required first. That duty
                        is theirs and we cannot discharge it for them.
                      </Prose>
                      <Prose size="sm">
                        <strong>What you can do about it.</strong> File an access, correction,
                        erasure or grievance request at{' '}
                        <PageLink href="/privacy/requests" className="agi-ds-link">
                          /privacy/requests
                        </PageLink>{' '}
                        without signing in: the form asks for a contact address, not an account. Two
                        limits, said here rather than discovered later: we can only act on a record
                        we can locate, so the request needs enough detail to find it; and where the
                        data sits inside a customer&rsquo;s account we hold it on that
                        customer&rsquo;s instruction, so we will usually have to route your request
                        to them rather than act on it ourselves.
                      </Prose>
                    </Stack>
                  </div>
                </Stack>
              </Section>

              <Section id="s-02" labelledBy="agi-privacy-s02-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s02-title">
                    02 · What we do not collect
                  </h2>
                  <NoteList items={NOT_COLLECTED} />
                </Stack>
              </Section>

              <Section id="s-03" labelledBy="agi-privacy-s03-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s03-title">
                    03 · How we use it, and on what basis
                  </h2>
                  <Prose>
                    One row per purpose, rather than a sentence listing four bases and leaving you
                    to work out which applies to what. Where a row says{' '}
                    <em>legitimate interests</em>, it also says why we think ours do not override
                    yours. That balancing test is the part a bare list omits.
                  </Prose>
                  <LegalTable
                    caption="How we use it, and on what basis"
                    purposeHeading="Purpose"
                    basisHeading="Legal basis"
                    rows={BASIS_LEDGER}
                  />
                  <Prose size="sm">
                    <strong>India works differently and has its own page.</strong> Under the Digital
                    Personal Data Protection Act, 2023 consent is the default ground rather than one
                    of several, so the analysis is not the same as the table above. It is at{' '}
                    <PageLink href="/privacy/india" className="agi-ds-link">
                      /privacy/india
                    </PageLink>
                    , and it governs for data principals in India where the two differ.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-04" labelledBy="agi-privacy-s04-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s04-title">
                    04 · Sharing
                  </h2>
                  <Prose>
                    We share data only with the subprocessors listed at{' '}
                    <PageLink href="/subprocessors" className="agi-ds-link">
                      /subprocessors
                    </PageLink>
                    , and only as necessary to run the service. We do not sell data. We may disclose
                    data if compelled by valid legal process; we narrow such disclosures to the
                    minimum required. If AGI is involved in a merger or sale of assets, personal
                    data may transfer as part of it, and this policy continues to apply until the
                    acquirer publishes its own.
                  </Prose>
                  <Prose>
                    <strong>Government requests.</strong> What legal process we require, when we
                    tell the account holder, and where a request must be sent are on the{' '}
                    <PageLink
                      href={CANONICAL_POLICY_ROUTES.governmentRequests}
                      className="agi-ds-link"
                    >
                      government requests page
                    </PageLink>
                    .
                  </Prose>
                  <Prose>
                    <strong>Links you share yourself.</strong> A share link to a conversation, or a
                    published artifact, is public by design: anyone who has the link can open it
                    without signing in, unless you limited it to your workspace. A conversation link
                    lasts 1, 7 or 30 days, as you choose, and you can revoke it sooner. A published
                    artifact stays up until you unpublish it. Before a conversation is shared,
                    secrets we can recognise are removed from the copy, and the shared page shows an
                    attached file by name only. Both kinds of page tell search engines not to index
                    them and not to follow their links. That is a request a search engine can
                    ignore, and it does not stop a person who has the link from copying or reposting
                    what it shows. Do not share anything you would not publish.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-people" labelledBy="agi-privacy-people-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-people-title">
                    Who at AGI can see your content
                  </h2>
                  <Prose>
                    In Cloud we store your conversations and files. Access to your content by people
                    at AGI is limited to those who need it to operate or support the service, and to
                    the cases in the table below. The text filter described in the{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.acceptableUse} className="agi-ds-link">
                      acceptable use policy
                    </PageLink>{' '}
                    is automatic. When it refuses or flags a request, it logs the rule that matched
                    and a one-way fingerprint of the text, not the text. Suspending or banning an
                    account is done by a person, not by an automatic check.
                  </Prose>
                  <Ledger
                    caption="When a person at AGI sees content"
                    rows={[
                      {
                        label: 'What you ask us to look into',
                        value:
                          'Feedback and any screenshot or log you attach to it, your support conversations (including those with the support assistant), a support ticket, a chat you escalate to a person in support, and a privacy request. Staff read these to answer you, to step into a support conversation the assistant cannot resolve, and to check and improve support answers.',
                      },
                      {
                        label: 'Abuse and safety reports',
                        value:
                          'A report someone files, with the excerpt they chose, and the shared conversation or published artifact it is about. Staff look published material up by the public link anyone already holds.',
                      },
                      {
                        label: 'Workspace content, for support',
                        value: (
                          <>
                            Only under a support access grant that names the workspace, what may be
                            read, a ticket and a reason, and that expires within eight hours. The
                            grant and every read under it are written to a log the workspace can
                            read. The full mechanism, and its limits, are on{' '}
                            <PageLink
                              href={CANONICAL_POLICY_ROUTES.security}
                              className="agi-ds-link"
                            >
                              /security
                            </PageLink>
                            .
                          </>
                        ),
                      },
                      {
                        label: 'Security and the law',
                        value:
                          'Where it is necessary to investigate abuse, a security incident or a fault, or where valid legal process compels it.',
                      },
                    ]}
                  />
                </Stack>
              </Section>

              <Section id="s-google" labelledBy="agi-privacy-google-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-privacy-google-title">
                      Google user data
                    </h2>
                    <Prose>
                      This covers every Google connector, including Gmail, Google Calendar, Google
                      Drive and Google Contacts. Which connectors you can connect depends on what is
                      offered to your account; wherever a Google connector is offered and you
                      connect it, this section says how the Google data it receives is handled.
                      AGI&rsquo;s use and transfer to any other app of information received from
                      Google APIs will adhere to the{' '}
                      <a
                        href="https://developers.google.com/terms/api-services-user-data-policy"
                        className="agi-ds-link"
                      >
                        Google API Services User Data Policy
                      </a>
                      , including the Limited Use requirements, and to the{' '}
                      <a
                        href="https://developers.google.com/workspace/workspace-api-user-data-developer-policy"
                        className="agi-ds-link"
                      >
                        Google Workspace API User Data and Developer Policy
                      </a>
                      .
                    </Prose>
                  </div>
                  <Ledger caption="How we handle Google user data" rows={GOOGLE_DATA_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-05" labelledBy="agi-privacy-s05-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s05-title">
                    05 · Retention
                  </h2>
                  <Prose>
                    Every row below is a job or a mechanism that exists in the product, with the
                    ones we do not control named as such. We would rather publish a shorter schedule
                    that is true than a complete-looking one that is not.
                  </Prose>
                  <Ledger caption="Retention schedule" rows={RETENTION_LEDGER} />
                  <div className="agi-ds-card p-6">
                    <Stack gap="tight">
                      <h3 className="agi-ds-h3">
                        What deliberately survives deleting your account
                      </h3>
                      <Prose size="sm">
                        &ldquo;Delete my account&rdquo; erases an enumerated list of{' '}
                        {ERASED_TABLE_COUNT} user-scoped tables and your stored files. A short list
                        of things is kept on purpose, and you should know what before you decide,
                        not after.
                      </Prose>
                    </Stack>
                  </div>
                  <Ledger caption="What survives deletion, and why" rows={SURVIVORS_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-incidents" labelledBy="agi-privacy-incidents-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-incidents-title">
                    Security incidents
                  </h2>
                  <Prose>
                    We keep a written procedure for a personal data breach: who declares one, what
                    goes into a notification to a regulator, and what an affected person is told. It
                    runs against a 72-hour clock for notifying a regulator where a law requires one,
                    which is the same commitment the{' '}
                    <PageLink href="/terms" className="agi-ds-link">
                      terms
                    </PageLink>{' '}
                    make. The safeguards the procedure sits on top of are at{' '}
                    <PageLink href="/security" className="agi-ds-link">
                      /security
                    </PageLink>
                    , including the parts of that posture we have not built.
                  </Prose>
                  <Prose>
                    <strong>How a notice would actually reach you.</strong> AGI sends email to one
                    account at a time; the Resend entry on{' '}
                    <PageLink href="/subprocessors" className="agi-ds-link">
                      /subprocessors
                    </PageLink>{' '}
                    lists those messages. No operator procedure for emailing a set of affected
                    customers has been built or exercised. So a notice to you would arrive as an
                    in-product message and at a dated public address rather than by email, with
                    direct email only where we hold your address and a person sends it by hand.
                    Neither that in-product notice nor that public page exists as a built feature
                    today; they would be put up during the incident. The same statement is in
                    section 10 of the{' '}
                    <PageLink href="/privacy/india" className="agi-ds-link">
                      India notice
                    </PageLink>
                    .
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-06" labelledBy="agi-privacy-s06-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s06-title">
                    06 · What you can change yourself
                  </h2>
                  <Prose>
                    Controls that exist in the product right now, separated from the statutory
                    rights in the next section on purpose. A right you have to write in and ask for
                    is not the same thing as a switch you can reach, and a policy that mixes them
                    makes the product sound more self-serve than it is.
                  </Prose>
                  <Ledger caption="Controls you can use today" rows={CONTROLS_LEDGER} />
                </Stack>
              </Section>

              <Section id="s-07" labelledBy="agi-privacy-s07-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s07-title">
                    07 · Your rights, and how to use them
                  </h2>
                  <Prose>
                    Depending on where you live and subject to applicable exceptions, privacy laws
                    such as the GDPR, UK GDPR, and CCPA may give you rights of access, correction,
                    deletion, portability, objection or restriction, and non-discrimination. Two
                    requests are self-serve in the product:
                  </Prose>
                  <Ledger
                    caption="Rights and how to use them"
                    rows={[
                      {
                        label: 'Export',
                        value:
                          'Signed in, you can export your data from the account export endpoint at any time. It is rate limited and each export is recorded in the security audit log.',
                      },
                      {
                        label: 'Deletion',
                        value:
                          'Request account deletion from the product. Erasure is scheduled 24 hours later and then carried out by a daily job, unless an active legal hold covers your account, in which case it waits until the hold is released. You get no confirmation email. Cancellation is self-serve: sign back in and cancel from Settings > Account any time before the 24 hours are up, and the request is discarded without touching your data. Once that window has closed the product refuses to cancel, so the request cannot be revived after erasure begins.',
                      },
                      {
                        label: 'Everything else',
                        value: (
                          <>
                            Email{' '}
                            <a
                              href={contactMailto(CONTACT_SUBJECTS.privacy)}
                              className="agi-ds-link"
                            >
                              {CONTACT_EMAIL}
                            </a>{' '}
                            from your account address with the subject line &ldquo;
                            {CONTACT_SUBJECTS.privacy}&rdquo;, or use the form at{' '}
                            <PageLink
                              href={CANONICAL_POLICY_ROUTES.dataRights}
                              className="agi-ds-link"
                            >
                              /privacy/requests
                            </PageLink>
                            , which gives you a reference. You may use an authorised agent where the
                            law allows.
                          </>
                        ),
                      },
                      {
                        label: 'How long we take',
                        value: `We aim to answer within ${GRIEVANCE_RESPONSE_TARGET_DAYS} days. Where your law sets a period, that period applies if it is shorter. Most United States state privacy laws, California's among them, give 45 days and allow one extension of 45 more when we tell you why within the first 45. The GDPR gives one month, which can be extended by two more for a complex request. Requests are worked by a person, not by an automatic process.`,
                      },
                      {
                        label: 'If we say no',
                        value: (
                          <>
                            We tell you why. You can appeal by emailing{' '}
                            <a
                              href={contactMailto(CONTACT_SUBJECTS.privacyAppeal)}
                              className="agi-ds-link"
                            >
                              {CONTACT_EMAIL}
                            </a>{' '}
                            with the subject line &ldquo;{CONTACT_SUBJECTS.privacyAppeal}&rdquo; and
                            your request reference. We answer an appeal in writing, with reasons,
                            within 45 days. We are a small company, so we cannot promise that a
                            different person reviews the appeal from the one who made the first
                            decision. If the appeal is refused, you may complain to the attorney
                            general of your state, or to your data protection authority.
                          </>
                        ),
                      },
                    ]}
                  />
                  <Prose size="sm">
                    EU, UK and Swiss residents may also lodge a complaint with their supervisory
                    authority. California residents: we do not sell or share personal information,
                    so there is no opt-out to exercise, and the CCPA service-provider terms we
                    operate under are in section 06 of the{' '}
                    <PageLink href="/dpa" className="agi-ds-link">
                      DPA
                    </PageLink>
                    .
                  </Prose>
                  <Prose size="sm">
                    <strong>Automated decisions.</strong> We do not make a decision that has a legal
                    or similarly significant effect on you by automated means alone, and we build no
                    profile of you for that purpose. Some checks do act without a person, and each
                    affects one request or one reward, not your account: a rate limit refuses
                    requests over a ceiling; the text filter refuses a request that matches one of
                    its rules; and the referral checks in section 01 withhold a referral reward.
                    Suspending or banning an account is never automatic. A person does it. If one of
                    these checks got it wrong, write to{' '}
                    <a href={contactMailto()} className="agi-ds-link">
                      {CONTACT_EMAIL}
                    </a>{' '}
                    and a person will look at it.
                  </Prose>
                  <Prose size="sm">
                    <strong>Sensitive personal information.</strong> We do not ask for it, and you
                    can use the product without giving us any. That covers details such as your
                    health, race or ethnic origin, religion, sexual orientation, immigration status,
                    precise location, government identity numbers and the contents of your private
                    messages. It reaches us only if you put it in a chat, a file or a profile field,
                    connect an account that holds it, or let the Chrome extension read or act on a
                    page that shows it, such as an email you attach or a chat you ask it to work in.
                    When it does, we use it only to provide what you asked for, which includes
                    memory if you turned memory on. We do not use it for advertising or to build a
                    profile of you for any other purpose, and we do not sell or share it. Voice
                    audio is not stored and no voiceprint is made, as section 01 says.
                  </Prose>
                  <Prose size="sm">
                    <strong>Health information.</strong> AGI is not a medical service. It is not
                    offered for protected health information under HIPAA, and we sign no business
                    associate agreement. That is a statement about organisations sending us patient
                    records. It does not mean health details never reach us: what you type or upload
                    about your own health is conversation content like any other, kept and deleted
                    as section 05 says. One connector, HealthEx, is built to read your own health
                    records at your request. Where HealthEx is offered, it is a personal feature: it
                    is offered only in the United States and only where it is switched on, it is not
                    available inside an organisation workspace, it can read records and cannot
                    change them, and its tools are offered only inside your Health space. A chat in
                    the Health space is sent only to providers we have recorded as not training on
                    what you send; if the model you picked is not one of those, the request is
                    refused and you are asked to choose another. AGI is not a HIPAA covered entity
                    or business associate for this connector.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-08" labelledBy="agi-privacy-s08-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s08-title">
                    08 · International transfers
                  </h2>
                  <Prose>
                    Our primary database and sign-in service are in the United States. The other
                    providers that receive your data are listed on{' '}
                    <PageLink href="/subprocessors" className="agi-ds-link">
                      /subprocessors
                    </PageLink>{' '}
                    with the region each one gives; several are listed as Global edge, and some are
                    outside the United States.{' '}
                    <strong>We do not offer EU or UK data residency</strong>, so European
                    customers&rsquo; data is transferred to and processed in the United States and
                    by the providers on that list. For EU, UK and Swiss personal data we rely on the
                    Standard Contractual Clauses with the UK Addendum and the Swiss adaptations, set
                    out in section 06 of the{' '}
                    <PageLink href="/dpa#s-06" className="agi-ds-link">
                      DPA
                    </PageLink>
                    . AGI has not appointed a representative under GDPR Art. 27; the current
                    position is at{' '}
                    <PageLink href="/legal/eu-representative" className="agi-ds-link">
                      /legal/eu-representative
                    </PageLink>
                    .
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-09" labelledBy="agi-privacy-s09-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s09-title">
                    09 · Children
                  </h2>
                  <Prose>
                    AGI is for adults. You must be at least {ACCOUNT_MINIMUM_AGE} to create an
                    account or use AGI, as set out in section 02 of the{' '}
                    <PageLink href="/terms" className="agi-ds-link">
                      terms
                    </PageLink>
                    , and we do not knowingly collect personal data from anyone younger, or younger
                    than a higher age the law sets where you live. If you believe someone under{' '}
                    {ACCOUNT_MINIMUM_AGE} has given us personal data, email us and we will delete
                    it.
                  </Prose>
                  <Prose>
                    <strong>On the web.</strong> The log-in or sign-up screen does not ask your age.
                    Once a new account is created, whether with your email address or with a
                    provider such as Google, the next screen asks once for your age in years, and
                    the account cannot be used until it gives an age of {ACCOUNT_MINIMUM_AGE} or
                    over. Your browser checks the number first. An age under {ACCOUNT_MINIMUM_AGE}{' '}
                    is refused on the screen and is not sent, and the account is left with no
                    decision. An age of {ACCOUNT_MINIMUM_AGE} or over is sent to our server once,
                    judged there and not kept: the account keeps only the decision described below.
                    The age you type is not sent to our identity provider and is not written to your
                    browser&rsquo;s storage, a cookie or the page address.
                  </Prose>
                  <Prose>
                    <strong>Chat without an account.</strong> Where it is offered, the chat screen
                    asks your age in years before your first message and judges it in your browser.
                    If you give an age under {ACCOUNT_MINIMUM_AGE}, you cannot send a message. The
                    age you type is not stored and is not sent. Your browser keeps the minimum age
                    it checked against until you clear site data, so you are not asked on every
                    visit, and sends that minimum with each message; a message sent without it is
                    refused. We keep no record of the check for a visitor without an account.
                  </Prose>
                  <Prose>
                    <strong>Accounts with no decision on record.</strong> That includes every
                    account created before this rule, a new account whose holder did not answer or
                    gave an age under {ACCOUNT_MINIMUM_AGE}, and one created in another AGI app. At
                    its next sign-in on the web the account is asked once to confirm its age, in the
                    same way: an age under {ACCOUNT_MINIMUM_AGE} is refused on the screen and is not
                    sent, and an age of {ACCOUNT_MINIMUM_AGE} or over is sent to our server once,
                    judged there and not kept. A decision made under the earlier rule, which
                    admitted accounts from 13, does not count, so those accounts are asked again.
                    Until a decision that the holder is {ACCOUNT_MINIMUM_AGE} or over is on record,
                    the product pages, such as chat, code and workspace, send the account back to
                    that question, Cloud requests are refused, and the CLI, the desktop app and the
                    editor extension cannot be signed in to it. Settings and billing stay open, so
                    the account can export its data, delete the account, manage its subscription and
                    make a request at{' '}
                    <PageLink href="/privacy/requests" className="agi-ds-link">
                      /privacy/requests
                    </PageLink>
                    . Calls made with an API key are not asked one by one.
                  </Prose>
                  <Prose>
                    <strong>On a phone.</strong> The app checks before anything else, before
                    onboarding, Local mode or sign-in. It asks the operating system whether you are{' '}
                    {ACCOUNT_MINIMUM_AGE} or over where it can answer, and asks you to type your age
                    otherwise. The phone keeps the outcome, the minimum age it was judged against
                    and, where the operating system answered, that answer, including the age range
                    it reported. A typed age is not kept. A result from the earlier rule does not
                    count, so the app asks once more. For a Cloud account the app checks with our
                    server each time it opens and whenever the signed-in account changes. When the
                    server has no decision, the app sends what it has: the operating system&rsquo;s
                    age range, that the age was checked on the phone against {ACCOUNT_MINIMUM_AGE},
                    or, if you are asked while signed in, the age you type, once. A typed age under{' '}
                    {ACCOUNT_MINIMUM_AGE} is not sent. Cloud opens only once the server confirms the
                    account. A phone found to be used by someone under {ACCOUNT_MINIMUM_AGE} cannot
                    use the app in any mode, except to sign out, export or erase the app&rsquo;s
                    data on the phone and open the data rights page. An account found to be under{' '}
                    {ACCOUNT_MINIMUM_AGE} cannot use Cloud on any phone.
                  </Prose>
                  <Prose>
                    <strong>What we keep, and what we do not check.</strong> On the account we keep
                    only the decision: eligible or not, the minimum age it was made against, whether
                    it came from an age you gave or a phone&rsquo;s age range, the app it came from
                    and when. We never store an age, an age range or a birth date, and the decision
                    is erased with the account. We do not verify the age you give: apart from a
                    phone&rsquo;s age range, it is your own statement. If we learn that an account
                    holder is under {ACCOUNT_MINIMUM_AGE}, for example from a phone&rsquo;s age
                    range that ends below it, the account is marked as not eligible. It cannot use
                    Cloud, a later answer does not reopen it, and it can still export its data and
                    delete the account.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-10" labelledBy="agi-privacy-s10-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s10-title">
                    10 · Changes
                  </h2>
                  <Prose>
                    We may update this policy. The current version is always at this URL with the
                    revision date at the top, and material changes are recorded on{' '}
                    <PageLink href="/changelog" className="agi-ds-link">
                      /changelog
                    </PageLink>
                    . No mailing path in this product can reach an arbitrary list of customers, so
                    we do not promise emailed notice of a change.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-11" labelledBy="agi-privacy-s11-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-privacy-s11-title">
                    11 · Contact
                  </h2>
                  <Prose>
                    {LEGAL_ENTITY}, {NOTICE_ADDRESS}. Email{' '}
                    <a href={contactMailto(CONTACT_SUBJECTS.privacy)} className="agi-ds-link">
                      {CONTACT_EMAIL}
                    </a>
                    .
                  </Prose>
                  <nav aria-label="Related legal pages" className="agi-ds-btn-row">
                    <PageLink href="/terms" className="agi-ds-link">
                      Terms
                    </PageLink>
                    <PageLink href="/dpa" className="agi-ds-link">
                      DPA
                    </PageLink>
                    <PageLink href="/cookies" className="agi-ds-link">
                      Cookies
                    </PageLink>
                    <PageLink href="/subprocessors" className="agi-ds-link">
                      Subprocessors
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

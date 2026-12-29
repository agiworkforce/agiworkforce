import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';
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
import { DOWNLOAD_RECORD_RETENTION_DAYS } from '@/lib/server/release-download-retention';
import {
  PRODUCT_ANALYTICS_RETENTION_KEY,
  settingDefinition,
} from '@/features/admin/lib/settings-definitions';
import {
  BasisTable,
  Clause,
  ClauseTitle,
  Inset,
  Notes,
  Paper,
  PaperBody,
  PaperHead,
  type LedgerRow,
  Terms,
  DocAction,
  DocActions,
} from '@/features/site/reading/Paper';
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
    value:
      'Running AGI with a model on your own device. Nothing about the conversation reaches us unless you choose to send it, for example in a report about an answer.',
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
        <PageLink href="/subprocessors">/subprocessors</PageLink>.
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
        <PageLink href="/download">download page</PageLink> shows which CLI releases are published.
        In the phone app, which is not published yet, to a model that runs on the phone; the
        Conversations (Local) row in section 01 says what stays on the phone and what can leave it.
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
        section 01 sets out. Short helper steps, such as naming a chat, and the search index can go
        to another provider, which section 01 names. Cloud is in public alpha.
        <br />
        <strong>What we hold:</strong> conversations, files, projects, memories, schedules and
        settings, so they sync across your devices. This is the only mode where we act as your
        processor. See the <PageLink href="/dpa">DPA</PageLink>.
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
        <strong>Examples:</strong> Stripe customer ID, plan, invoice metadata, and for a purchase in
        a phone app, that store&rsquo;s transaction reference and status. A purchase on the web is
        paid through Stripe; one made in the iOS or Android app is paid through the App Store or
        Google Play. Card details go to Stripe, Apple or Google directly and we never see or store
        them.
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
        <strong>Why, and how it is protected:</strong> stored in Cloudflare R2 and listed in our
        database. The product gives clients an authenticated same-origin file route that requires
        both the owning account and its active Personal or organisation workspace to match. Missing,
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
        composer or holding a Voice Mode conversation, or while Quick Write is recording, which the
        next row describes, and the text that comes back from it.
        <br />
        <strong>Why, and how it is protected:</strong> turning speech into text, and holding a
        spoken conversation. Nothing is captured until you start one of them. Dictation into the
        composer sends the recording to OpenAI&rsquo;s transcription endpoint; Voice Mode opens a
        realtime session with OpenAI and your microphone audio streams from your browser to that
        session for as long as it runs. <strong>We do not store the audio.</strong> The dictation
        route passes the bytes on and keeps none, and a voice session record holds that
        session&rsquo;s settings and a pointer into the transcript, with no audio in it. The text
        transcript is kept as ordinary conversation content and follows the conversation rows above,
        except what you say to Quick Write, which our server does not keep. There is no voiceprint,
        speaker identification or other biometric identifier anywhere in this product, and nothing
        here infers who is speaking. What OpenAI does with audio it receives is its own published
        practice, named on <PageLink href="/subprocessors">/subprocessors</PageLink>, not a promise
        we can make for it.
      </>
    ),
  },
  {
    label: 'Quick Write in AGI Desktop on a Mac',
    value: (
      <>
        <strong>What it is:</strong> where AGI Desktop offers it, Quick Write lets you hold a key in
        any app and speak, and types your words there, or drafts and edits text there when you ask.
        It is part of Cloud. It is off until you turn it on and confirm in a dialog the desktop app
        shows.
        <br />
        <strong>What it notices on your Mac:</strong> while it is on, a helper program on your Mac
        sees key presses and mouse clicks so that it can tell when you hold the keys you chose. It
        tells the rest of the app that those keys are held, that some other key or a mouse button
        was pressed during the hold, and that you pressed Escape while Quick Write was open. It does
        not say or keep which other keys you press.
        <br />
        <strong>Speech:</strong> the microphone records while you hold the key and for a moment
        after you let go. If you tap the key twice, or use the shortcut that starts and stops it, it
        records until you end it. It records for about five minutes at most each time. It can pick
        up people near you. Unless you choose otherwise, your Mac turns the speech into text itself
        when it can, which needs macOS 26 or later and speech for your language installed, and that
        audio is not sent to us or to OpenAI. When your Mac cannot, or when you chose Cloud, the
        recording goes through our server to OpenAI&rsquo;s transcription endpoint, and the words
        you asked Quick Write to recognize can go with it. If you choose to use this Mac only, the
        audio is never sent to us or to OpenAI.
        <br />
        <strong>Clean-up and writing:</strong> cleaning up a dictation is on until you turn it off.
        It sends our server the text of what you said, the words you asked it to recognize, your
        language, the kind of app you are in, such as mail or a code editor, and the model you chose
        if you chose one. It does not send the name of the app. A request to write or edit sends the
        same details with what you asked for and the text you selected or, if you selected nothing,
        the text Quick Write last put into that app. For these requests our server adds the personal
        instructions saved in your account, such as your name, your work and how you like replies
        written. The server passes what the model needs to the provider that answers: the provider
        of the model you chose for Quick Write or, if you chose none, of one AGI chooses. If
        clean-up is off and your Mac turns the speech into text, a dictation sends us none of your
        words.
        <br />
        <strong>Reading the window:</strong> when you selected nothing and your request points at
        something on the screen, Quick Write can ask to read the text of the window in front. It
        reads nothing until you allow it, once or always for that app or site, and you can refuse
        once or for good. Your saved answers stay on your Mac, where you can change them. If you
        allow it, up to 8,000 characters are sent. They can include other people&rsquo;s messages,
        what is typed in form fields and text you have scrolled past. Quick Write is built to leave
        out password fields, and not to read private browser windows it recognizes, the AGI website,
        terminals or apps you excluded. That limit is for window text: text you select in such a
        window or app can still be sent when you ask for writing. Quick Write takes no screenshots.
        <br />
        <strong>Where it types:</strong> it is built not to type into password fields, password
        managers, terminals, apps that show another computer&rsquo;s screen, or apps you excluded.
        It looks at the one character on each side of your cursor, so that words do not run
        together, and that stays on your Mac. Text it cannot type is copied to your clipboard or
        stays in its panel. It also uses the clipboard for a moment to put in longer text, or to
        read a selection in an app that does not report one, and then puts back what was there.
        <br />
        <strong>What we keep:</strong> our server does not keep the audio, your words, the selected
        text, the window text or the answer. It keeps the usage record any model request has, which
        holds none of that text. The text passes the same automatic filter as a chat message. If the
        filter refuses or flags it, our server logs hold the rule that matched and a one-way
        fingerprint of the text, not the text, and they are not kept longer for that reason. We do
        not use this content to train AGI-owned models. How long the provider that answers keeps
        what it receives is its own published practice. Section 05 describes the list of requests
        kept on your Mac.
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
        <PageLink href="/subprocessors">/subprocessors</PageLink>. Tool calls follow the
        conversation&rsquo;s retention in section 05. The web app cannot watch your screen or your
        other tabs on its own. Browser control and computer use belong to the Chrome extension; what
        it captures, including screenshots of the tab that cannot be redacted, is set out on{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.agentPermissions}>/agent-permissions</PageLink>. On
        sites you have allowed, the page you are on goes with each message you send from the Chrome
        extension; a chip above the message box shows it, and you can take a page off or turn this
        off. With such a message, or when you attach a page or run a page command on it, the
        extension sends up to 30,000 characters taken from that page: its visible text and what is
        currently in its visible form fields, such as a name, an address or a message you have typed
        but not sent. Fields it recognizes as password, payment card, one-time code, PIN or Social
        Security number fields are left out, and strings that look like keys, tokens, card numbers
        or passwords are removed before it is sent. Each chat request from the extension also
        carries your browser&rsquo;s time zone name, such as America/Chicago, so times in answers
        are local; the extension reads no coordinates or street address. When you turn on Browsing
        history in the Chrome extension and allow a search, it sends the titles, addresses and last
        visit times of at most 20 matching pages for that answer, with sign-in details and
        secret-looking parts of each address removed; during browser control on a site you have
        allowed, the assistant can also read that tab&rsquo;s console messages and the address,
        method, status, type, timing and size of its network requests, never their bodies or
        headers; and the extension records in your account each action it takes, when it took it,
        whether it worked and the website it acted on, but not the page. The use of information the
        Chrome extension receives, including page text, form field contents, addresses and
        screenshots of the tabs you choose, will adhere to the{' '}
        <a href="https://developer.chrome.com/docs/webstore/program-policies/policies">
          Chrome Web Store User Data Policy
        </a>
        , including the{' '}
        <a href="https://developer.chrome.com/docs/webstore/program-policies/limited-use">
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
        <br />
        <strong>In the phone app, which is not published yet:</strong> Local mode is where it
        starts, and it needs no account. The model runs on the phone: Apple&rsquo;s own, or one you
        download from Hugging Face, which sees that download. Your Local chats, on-device memory and
        voice stay on the phone, and the app keeps chats and memory in encrypted storage there. We
        receive a Local answer only if you report it and tap Send. The app still looks for updates
        from Expo when it opens, in every mode, and if you are signed in it can still ask us about
        your account, such as your age check, a deletion or an export, without chat content.
        <br />
        <strong>If you switch to a cloud model:</strong> the switch itself sends no Local chat. From
        then on, what you send in a Cloud chat goes to us and to the AI provider that answers, and
        the app asks for your permission before it first does so. Your Local chats are copied to
        your account only if you choose Sync Local Chats to Cloud and confirm it. That copies the
        text of up to 50 chats, up to 100 messages from each. Attached files, on-device memory and
        temporary chats are not copied, and the originals stay on the phone.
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
        security audit log of account-lifecycle and administrative events. On the Free plan, also a
        one-way hash of the network you connect from, with a count of what that network has used
        that day.
        <br />
        <strong>Why, and how it is protected:</strong> debugging, abuse prevention, and incident
        investigation. The count keeps one network from using up the Free plan for everybody. The
        hash and the count are deleted two days after their last use; your account id stands beside
        them only until the cost of an answer is settled.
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
        <strong>Why, and how it is protected:</strong> answering you and fixing what you reported.
        To find out which problem a report is about, an AI model from Anthropic may read the text of
        your feedback, or of a support case about a fault, and what it says about your app. Secrets
        we recognize are taken out first, and your screenshot is not sent to it. The note it writes
        about the problem is meant to hold no personal details, is cleared of contact details, and
        stays when your report is deleted, because it describes the product. A support conversation
        is kept so you can come back to it: with your account while the account exists, and deleted
        with it; if you were signed out, for 90 days after your last message. A case you opened by
        asking for a person stays with its conversation until it is closed, and a case opened while
        signed out is deleted 365 days after it closes. Support emails say that there is an update
        and link to the conversation; they do not contain it.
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
          Two caveats. The hash in the download record is made with a secret key we hold, so it is
          pseudonymous rather than anonymous: with that key and a candidate address, a match can be
          confirmed. And the download endpoint separately writes the raw IP to application logs for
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
        section 01 sets out, and helper steps and the search index can use another provider that
        section 01 names. Some models are reached through OpenRouter or through an inference gateway
        instead of directly, and <PageLink href="/subprocessors">/subprocessors</PageLink> names
        each of those and the condition under which it carries a request. Those third parties handle
        that content under their applicable terms and data-use policies; this statement about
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
        <strong>Data used:</strong> conversations, files, projects, memories, schedules, and what
        you say, ask, select or let it read when you use Quick Write.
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
        Stripe, or to Apple or Google for a purchase in a phone app, and never reach us.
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
        hash and the raw log entry are in section 01.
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
        against your account. They cover signing up and your first steps, such as a first chat; that
        a reply was written, stopped or regenerated; that a file was uploaded or processed, a
        project created or a library item opened; that a connector was connected, or a skill or
        plugin installed; that a research, work, code, browser, remote or voice session started, and
        for some of them how it ended; that a tool ran or a citation was shown, and whether it
        worked; that a suggested edit was accepted or dismissed; and that your plan changed. Each
        can carry a few short labels, such as your plan, the model provider, the name of a tool or
        an error code. When an app sends us events, our server also adds two coarse labels, worked
        out from what that request states about where it came from: the kind of device (desktop,
        mobile or tablet) and the operating system family (Windows, macOS, Linux, iOS, Android or
        ChromeOS). A label is left empty when the request does not say. No version number is kept,
        and the raw user-agent is not stored with the event. We use the stored labels only to count
        how the product is used, such as how many people use it on a phone, and they never decide
        what your plan includes, what you pay, your usage limits or any security check. Events never
        carry your messages, code, files or file names.
        <br />
        <strong>Basis:</strong> <strong>your consent.</strong> Nothing loads or is recorded until
        you give it, and the gate fails closed: if your choice cannot be read, analytics stays off.
        Analytics consent given before this disclosure (notice revision product-analytics-v2) was
        asked for with a shorter list of app events, so the app events need you to allow analytics
        again. Change it any time from Settings in any AGI app or on the data rights page; a
        workspace administrator can also turn it off for every member.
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
        <PageLink href={CANONICAL_POLICY_ROUTES.dataRights}>data rights page</PageLink>. Your
        decision is recorded against the revision of the privacy notice you were shown. No marketing
        email is sent by the product yet.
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
        <strong>Retention:</strong> your own billing rows are erased with the account, or sooner
        when the statutory record-keeping period ({STATUTORY_RECORD_RETENTION_YEARS} years) ends.
        The records named below outlive the account, each for the time given for it.
        <br />
        <strong>Enforced by:</strong> your subscription, credit ledger and usage rows are erased
        with everything else. Four things survive on purpose, and you should know about them: an
        organisation&rsquo;s billing history keeps the ledger row with your user id removed, because
        the record belongs to that organisation rather than to you; double-charge protection keys
        and any payment still moving when you delete are kept, because deleting those can charge you
        twice or lose money we owe you; a refund request is kept as a financial record for{' '}
        {STATUTORY_RECORD_RETENTION_YEARS} years from when it was made, with your user id, what you
        wrote and the reviewer&rsquo;s note removed, and one still pending is first closed as
        declined; and Stripe, or Apple or Google for a purchase in a phone app, holds its own record
        of your payments under its retention, not ours. A daily scheduled job now enforces a maximum
        age on the rows that outlive an account. Books of account (the credit ledger and the
        organisation usage ledger) are kept {STATUTORY_RECORD_RETENTION_YEARS} years and then
        deleted, and the request-shaped metadata beside them is emptied after{' '}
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
    label: 'Quick Write requests',
    value: (
      <>
        <strong>Retention:</strong> on our server, the content is not kept once a request is
        answered. The usage record follows the billing row above, and a log entry about a refused or
        flagged request follows the server logs row below. On your Mac, AGI Desktop keeps a list of
        what you dictated and asked for, with any selected text it replaced and the result, until
        you delete it. The list holds the latest 500.
        <br />
        <strong>Enforced by:</strong> the route that answers saves none of the text. The list is
        encrypted with a key held in your Mac&rsquo;s keychain and is not sent to us, so it is not
        in your account export. You can delete one entry or all of them, export the list to a file,
        which is not encrypted, or stop keeping it, which leaves earlier entries until you delete
        them. Each AGI account has a list of its own on that Mac, which the app opens only while
        that account is signed in. Signing out or deleting your AGI account does not remove it, so
        delete the list first if you want it gone.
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
        underlying objects from storage. A file can have a backup copy in separate storage, and that
        copy is deleted together with the file. If an object deletion fails, the record survives and
        the next run retries it.
      </>
    ),
  },
  {
    label: 'Sandboxes',
    value: (
      <>
        <strong>Retention:</strong> about 24 hours after a chat or a Code session last started or
        resumed it, or sooner once its resume mapping is gone.
        <br />
        <strong>Enforced by:</strong> a scheduled job that runs every hour enforces a 24-hour age
        cap on the sandboxes of chats and Code sessions, counted from the last start or resume, and
        reclaims one at that cap or as soon as the mapping no longer points to it, whichever comes
        first. A chat&rsquo;s sandbox that is paused gives its slot up after two hours, because it
        can be rebuilt. A Code session&rsquo;s sandbox can hold work you have not pushed yet, so it
        keeps the full 24 hours while it is paused.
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
        <PageLink href="/privacy/requests">/privacy/requests</PageLink> and we will remove it.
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
    label: 'Download records',
    value: (
      <>
        <strong>Retention:</strong> {DOWNLOAD_RECORD_RETENTION_DAYS} days.
        <br />
        <strong>Enforced by:</strong> the same nightly job deletes older records. They name no
        account, so account deletion does not reach them sooner.
      </>
    ),
  },
  {
    label: 'Backups',
    value: (
      <>
        <strong>Retention:</strong> up to 35 days.
        <br />
        <strong>Enforced by:</strong> every night we make an encrypted copy of the database and
        store it in Cloudflare R2, where a storage rule deletes old copies. So a chat you delete, or
        a whole account, can stay in a backup for up to 35 days after it is gone from the live
        database. We do not open backups to take one person out. If we ever have to restore one, we
        carry out again the account deletions made since that copy, before we open the service. A
        single chat you deleted since then would come back, and you would have to delete it again.
        Uploaded files are not part of this copy.
        <br />
        <strong>One exception:</strong> Neon, which ran our database before we moved it to our own
        server, still holds the copy from the day of the move. It stays there until we delete it,
        and <PageLink href="/subprocessors">/subprocessors</PageLink> names Neon for as long as it
        does.
      </>
    ),
  },
  {
    label: 'Server logs',
    value: (
      <>
        <strong>Retention:</strong> by size, not by days.
        <br />
        <strong>Enforced by:</strong> each program on our server keeps about 100 MB of logs and then
        deletes the oldest part. How many days that covers depends on traffic, so we do not give a
        number. Cloudflare, which carries our traffic, keeps its own connection records for the time
        it sets.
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
    label: 'Your consent to staff access to a workspace',
    value:
      'When our staff ask to open a workspace with your consent, the log of that access keeps the internal number of your account, as evidence of whose consent the request relied on. It names you by that number, not by your name, your email address or your message. The same entry holds the number of your support ticket and the reason our staff member wrote. The owners and admins of the workspace can read this log. Nothing in the product removes an entry, so it stays without an end date, even after your account or the workspace is deleted.',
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
      "An organisation's billing ledger keeps the row with your user id removed; files you added to a shared project keep the file and drop the attribution; abuse reports you filed about someone else keep the report and drop you. A project you shared with a workspace, with its files, and an agent you shared with it move to an owner of the workspace, or else an administrator, or else its longest-standing member; if nobody else is active there, they are erased. Deleting an organisation because its creator left would erase every other member.",
  },
  {
    label: 'The number of the deleted account',
    value:
      'We keep the internal number the account had and the day it was erased, with no name, no email address and none of your content, and with no end date. It is there so that a restored copy of the database cannot bring the account back, and so that a late message about a payment cannot open it again. Beside the nightly backups we also keep a scrambled code made from that number, normally for up to 60 days, for the same reason.',
  },
  {
    label: "The payment company's own records",
    value:
      'Your payments and invoices on the web sit with Stripe, and a purchase in a phone app sits with Apple or Google, under their retention, not ours. Card numbers go to them directly and never reach us.',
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
        the request form at <PageLink href="/privacy/requests">/privacy/requests</PageLink> and we
        will remove them.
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
        <PageLink href="/privacy/requests">/privacy/requests</PageLink>. For consent held against
        your account: per purpose, one click, immediate. Consent you gave without an account, as on
        an early-access form, is withdrawn by a request on the form on that page. Withdrawing an
        optional purpose never costs you access to anything you did not withdraw.
      </>
    ),
  },
  {
    label: 'Turn analytics off',
    value: (
      <>
        The cookie preferences dialog, reachable from <PageLink href="/cookies">/cookies</PageLink>.
        It is already off until you turn it on; this is how you change your mind.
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
        <PageLink href="/download">download page</PageLink> shows which CLI releases are published.
        The VS Code extension uses the local CLI for Local and BYOK sessions. Web and Desktop chat
        use Cloud; Desktop local coding sessions run the CLI and can use a local model or your own
        provider key.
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
        <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>.
      </>
    ),
  },
  {
    label: 'Retention',
    value:
      "We keep no separate copy of what a connector retrieves. It persists only where it lands: in a chat reply and that chat's search index, in a routine's run history, or as a Drive file you import into a project. When you disconnect a Google connector, what it returned is removed from your chats and run history at once, or, for anything left, by a daily check; your messages, our answers and the Drive files you imported stay until you delete them, and a legal hold can delay the removal. If another account of the same connector stays connected, the removal waits until that one is disconnected too. A deleted chat can be restored for 30 days and is then permanently deleted. A deleted project cannot be restored, and its files are removed from storage after 30 days. Deleting a routine deletes its run history at once. Workspace retention settings also apply, and deleting your account erases all of it except projects and agents you shared with a workspace, which stay with that workspace.",
  },
];

export default function PrivacyPage() {
  return (
    <Paper>
      <PaperHead
        id="agi-privacy-title"
        eyebrow="Legal"
        title="Privacy policy."
        lede={
          <>
            What we collect, what we do not, and how that changes depending on which mode you run.{' '}
            <strong>
              AGI does not use customer conversation content to train AGI-owned models. We do not
              sell your data. Website users can use Cloud. On the Free plan, AGI chooses the default
              model and you may pick another model the plan includes, within a usage allowance. Paid
              plans are opening in stages, so an upgrade needs an access code or a place on the
              upgrade waitlist. The CLI supports Local and BYOK, including sessions started in VS
              Code. Managed cloud is open by default, not invite-only.
            </strong>{' '}
            Last updated: <RelativeDate date={POLICY_LAST_UPDATED.privacy} />. Cloud is in public
            alpha. <PolicyVersionsLink policy="privacy" />
          </>
        }
      />

      <PaperBody
        sections={SECTIONS}
        intro="Start with section 00: which mode you run changes almost every answer below it."
      >
        <Clause id="s-definitions" labelledBy="agi-privacy-definitions-title">
          <ClauseTitle id="agi-privacy-definitions-title">Definitions</ClauseTitle>
          <Terms caption="Definitions" rows={DEFINITIONS_LEDGER} />
        </Clause>

        <Clause id="s-00" labelledBy="agi-privacy-s00-title">
          <ClauseTitle id="agi-privacy-s00-title">00 · The mode decides the answer</ClauseTitle>
          <p>
            Most privacy policies have one answer. This product has three, because Local, BYOK and
            Cloud are separate trust boundaries and your data goes to genuinely different places in
            each. Read this table first; the rest of the page is detail.
          </p>

          <Terms caption="Mode and where your data goes" rows={MODE_LEDGER} />
        </Clause>

        <Clause id="s-01" labelledBy="agi-privacy-s01-title">
          <ClauseTitle id="agi-privacy-s01-title">01 · What we collect</ClauseTitle>
          <Terms caption="What we collect" rows={COLLECT_LEDGER} />
          <p className="s-small">
            <strong>Why this table grew.</strong> A review compared it against every write path in
            the product and found the six categories above missing: the things you send us on
            purpose (feedback with its diagnostic logs, content reports and support transcripts),
            search history and memories, profile fields, the early-access list, device tokens and
            download records, and directory-provisioned identities. All of it was already being
            collected; this page had not kept up. If you add a collection point and do not add a row
            here, that is the defect this paragraph exists to prevent.
          </p>
          <p className="s-small">
            <strong>Hosted AI providers we may route requests to (Cloud):</strong> Anthropic,
            OpenAI, Google and xAI directly. DeepSeek, Moonshot, Qwen and Zhipu models whose weights
            are public go through OpenRouter, to hosts named on /subprocessors. A Qwen or Zhipu
            model whose weights are closed goes to its developer&rsquo;s own service first: Alibaba
            Cloud&rsquo;s Qwen Cloud in the United States, or Z.ai, the service of a Chinese
            company, which generally processes this data in Singapore and may pass it to its group
            companies in other countries. Cloud sends nothing to DeepSeek&rsquo;s or
            Moonshot&rsquo;s own services, because their operators are in a country on our exclusion
            list. MiniMax models receive nothing from Cloud and are reachable only with your own
            key. Which one depends on the model you select, with two exceptions. In Quick Write, AGI
            chooses the model unless you choose one.{' '}
            <strong>On the Free plan, a chat on the default model goes to OpenAI</strong>. A Free
            account may also pick a model from Anthropic or Qwen. A chat on the Anthropic model goes
            to Anthropic, and a chat on the Qwen model goes through OpenRouter to Alibaba Cloud,
            which processes it in its US East region. Cloud serves no model on the free models list
            while that route is held under review. The reply shows the model that answered.
            Alibaba&rsquo;s published privacy notice says it never uses your data for model
            training; we rely on that statement and cannot verify it.{' '}
            <strong>
              OpenRouter carries a Cloud request only on a route that names the hosts allowed to
              serve it
            </strong>
            . For some OpenAI, Anthropic and Google models it is a failover route held to the
            developer&rsquo;s own service. Seedance video generation is the one exception, and goes
            through OpenRouter with no named host. The full current list with regions is at{' '}
            <PageLink href="/subprocessors">/subprocessors</PageLink>. BYOK routes from your client
            directly to the provider; Local contacts none of them.
          </p>
          <p className="s-small">
            <strong>Helper steps and search (Cloud):</strong> some short steps around a chat do not
            use the model you picked. A small OpenAI or Anthropic model can write the title and the
            suggested follow-ups, summarize a long chat, pick out what to keep in memory, apply an
            edit to a project&rsquo;s memory, clean up Quick Write text and check a request for an
            image. If the model you picked is made by one of those two, its maker is tried first.
            Each step receives only the text it works on, and your choices about training and about
            US-only processing apply to it as they do to the chat. So that you can search your past
            chats, files and notes, their text, and what you type to search them, also goes to a
            Google model that turns it into numbers for the search index, directly or through
            Vercel&rsquo;s gateway.
          </p>
          <Inset>
            <h3>If you never opened an account and your data is in here anyway</h3>
            <p className="s-small">
              The rest of this notice is written to the person holding the account. This part is
              written to everyone else. Text typed or pasted into a chat, files uploaded to it, text
              Quick Write is given from another app, and whatever a connector fetches when an
              account holder points the agent at a mailbox, calendar, drive or CRM routinely carries
              personal data about people who never signed up: a colleague on the thread, a guest on
              the invite, a name in the spreadsheet. So do the identities an employer&rsquo;s
              directory provisions for people who may never sign in. We do not ask those people for
              anything and we do not contact them; nothing in the product does.
            </p>
            <p className="s-small">
              <strong>What happens to it.</strong> It is kept as part of the record it arrived in
              and gets that record&rsquo;s treatment: the storage described in the table above and
              the clock in section 05, nothing separate. What reaches us through Quick Write is not
              kept by our server once the request is answered. In Local it never reaches us. In BYOK
              it goes from the account holder&rsquo;s client to their provider, not to us.
            </p>
            <p className="s-small">
              <strong>On what basis.</strong> In Cloud we hold it as the account holder&rsquo;s
              processor and act on their instruction under the <PageLink href="/dpa">DPA</PageLink>;
              they are the controller, and bringing your data in was their decision, not ours. Our
              own processing rests on our contract with them rather than on any consent from you,
              and the <PageLink href="/terms">terms</PageLink> make them confirm they were entitled
              to give it to us, including having given any notice or obtained any consent your law
              required first. That duty is theirs and we cannot discharge it for them.
            </p>
            <p className="s-small">
              <strong>What you can do about it.</strong> File an access, correction, erasure or
              grievance request at <PageLink href="/privacy/requests">/privacy/requests</PageLink>{' '}
              without signing in: the form asks for a contact address, not an account. Two limits,
              said here rather than discovered later: we can only act on a record we can locate, so
              the request needs enough detail to find it; and where the data sits inside a
              customer&rsquo;s account we hold it on that customer&rsquo;s instruction, so we will
              usually have to route your request to them rather than act on it ourselves.
            </p>
          </Inset>
        </Clause>

        <Clause id="s-02" labelledBy="agi-privacy-s02-title">
          <ClauseTitle id="agi-privacy-s02-title">02 · What we do not collect</ClauseTitle>
          <Notes items={NOT_COLLECTED} />
        </Clause>

        <Clause id="s-03" labelledBy="agi-privacy-s03-title">
          <ClauseTitle id="agi-privacy-s03-title">
            03 · How we use it, and on what basis
          </ClauseTitle>
          <p>
            One row per purpose, rather than a sentence listing four bases and leaving you to work
            out which applies to what. Where a row says <em>legitimate interests</em>, it also says
            why we think ours do not override yours. That balancing test is the part a bare list
            omits.
          </p>
          <BasisTable
            caption="How we use it, and on what basis"
            purposeHeading="Purpose"
            basisHeading="Legal basis"
            rows={BASIS_LEDGER}
          />
          <p className="s-small">
            <strong>India works differently and has its own page.</strong> Under the Digital
            Personal Data Protection Act, 2023 consent is the default ground rather than one of
            several, so the analysis is not the same as the table above. It is at{' '}
            <PageLink href="/privacy/india">/privacy/india</PageLink>, and it governs for data
            principals in India where the two differ.
          </p>
        </Clause>

        <Clause id="s-04" labelledBy="agi-privacy-s04-title">
          <ClauseTitle id="agi-privacy-s04-title">04 · Sharing</ClauseTitle>
          <p>
            We share data only with the subprocessors listed at{' '}
            <PageLink href="/subprocessors">/subprocessors</PageLink>, and only as necessary to run
            the service. We do not sell data. We may disclose data if compelled by valid legal
            process; we narrow such disclosures to the minimum required. If AGI is involved in a
            merger or sale of assets, personal data may transfer as part of it, and this policy
            continues to apply until the acquirer publishes its own.
          </p>
          <p>
            <strong>Government requests.</strong> What legal process we require, when we tell the
            account holder, and where a request must be sent are on the{' '}
            <PageLink href={CANONICAL_POLICY_ROUTES.governmentRequests}>
              government requests page
            </PageLink>
            .
          </p>
          <p>
            <strong>Links you share yourself.</strong> A share link to a conversation, or a
            published artifact, is public by design: anyone who has the link can open it without
            signing in, unless you limited it to your workspace. A conversation link lasts 1, 7 or
            30 days, as you choose, and you can revoke it sooner. A published artifact stays up
            until you unpublish it. Before a conversation is shared, secrets we can recognise are
            removed from the copy, and the shared page shows an attached file by name only. Both
            kinds of page tell search engines not to index them and not to follow their links. That
            is a request a search engine can ignore, and it does not stop a person who has the link
            from copying or reposting what it shows. Do not share anything you would not publish.
          </p>
        </Clause>

        <Clause id="s-people" labelledBy="agi-privacy-people-title">
          <ClauseTitle id="agi-privacy-people-title">Who at AGI can see your content</ClauseTitle>
          <p>
            In Cloud we store your conversations and files. Access to your content by people at AGI
            is limited to those who need it to operate or support the service, and to the cases in
            the table below. The text filter described in the{' '}
            <PageLink href={CANONICAL_POLICY_ROUTES.acceptableUse}>acceptable use policy</PageLink>{' '}
            is automatic. When it refuses or flags a request, it logs the rule that matched and a
            one-way fingerprint of the text, not the text. Suspending or banning an account is done
            by a person, not by an automatic check.
          </p>
          <Terms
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
                    Only under a support access grant that names the workspace, what may be read, a
                    ticket and a reason, and that expires within eight hours. The grant and every
                    read under it are written to a log the workspace can read. The full mechanism,
                    and its limits, are on{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.security}>/security</PageLink>.
                  </>
                ),
              },
              {
                label: 'Running the server',
                value:
                  'We run the server that holds our database ourselves. One person at AGI, the founder, has its password and could open the database directly. That access is for running, repairing and securing the service and for the cases in this table. It is not written to the log a workspace can read.',
              },
              {
                label: 'Security and the law',
                value:
                  'Where it is necessary to investigate abuse, a security incident or a fault, or where valid legal process compels it.',
              },
            ]}
          />
        </Clause>

        <Clause id="s-google" labelledBy="agi-privacy-google-title">
          <ClauseTitle id="agi-privacy-google-title">Google user data</ClauseTitle>
          <p>
            This covers every Google connector, including Gmail, Google Calendar, Google Drive and
            Google Contacts. Which connectors you can connect depends on what is offered to your
            account; wherever a Google connector is offered and you connect it, this section says
            how the Google data it receives is handled. AGI&rsquo;s use and transfer to any other
            app of information received from Google APIs will adhere to the{' '}
            <a href="https://developers.google.com/terms/api-services-user-data-policy">
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements, and to the{' '}
            <a href="https://developers.google.com/workspace/workspace-api-user-data-developer-policy">
              Google Workspace API User Data and Developer Policy
            </a>
            .
          </p>

          <Terms caption="How we handle Google user data" rows={GOOGLE_DATA_LEDGER} />
        </Clause>

        <Clause id="s-05" labelledBy="agi-privacy-s05-title">
          <ClauseTitle id="agi-privacy-s05-title">05 · Retention</ClauseTitle>
          <p>
            Every row below is a job or a mechanism that exists in the product, with the ones we do
            not control named as such. We would rather publish a shorter schedule that is true than
            a complete-looking one that is not.
          </p>
          <Terms caption="Retention schedule" rows={RETENTION_LEDGER} />
          <Inset>
            <h3>What deliberately survives deleting your account</h3>
            <p className="s-small">
              &ldquo;Delete my account&rdquo; erases an enumerated list of {ERASED_TABLE_COUNT}{' '}
              user-scoped tables and your stored files. A short list of things is kept on purpose,
              and you should know what before you decide, not after.
            </p>
          </Inset>
          <Terms caption="What survives deletion, and why" rows={SURVIVORS_LEDGER} />
        </Clause>

        <Clause id="s-incidents" labelledBy="agi-privacy-incidents-title">
          <ClauseTitle id="agi-privacy-incidents-title">Security incidents</ClauseTitle>
          <p>
            We keep a written procedure for a personal data breach: who declares one, what goes into
            a notification to a regulator, and what an affected person is told. It runs against a
            72-hour clock for notifying a regulator where a law requires one, which is the same
            commitment the <PageLink href="/terms">terms</PageLink> make. The safeguards the
            procedure sits on top of are at <PageLink href="/security">/security</PageLink>,
            including the parts of that posture we have not built.
          </p>
          <p>
            <strong>How a notice would actually reach you.</strong> The product sends email to one
            account at a time; the Resend entry on{' '}
            <PageLink href="/subprocessors">/subprocessors</PageLink> lists those messages. For an
            incident, our staff also have a tool that emails every person on a list. It has not been
            used in an incident or practised with real mail, so we do not promise that email reaches
            you. You would find the notice as an in-product message and at a dated public address,
            with direct email where we hold your address. Neither that in-product notice nor that
            public page exists as a built feature today; they would be put up during the incident.
            The same statement is in section 10 of the{' '}
            <PageLink href="/privacy/india">India notice</PageLink>.
          </p>
        </Clause>

        <Clause id="s-06" labelledBy="agi-privacy-s06-title">
          <ClauseTitle id="agi-privacy-s06-title">06 · What you can change yourself</ClauseTitle>
          <p>
            Controls that exist in the product right now, separated from the statutory rights in the
            next section on purpose. A right you have to write in and ask for is not the same thing
            as a switch you can reach, and a policy that mixes them makes the product sound more
            self-serve than it is.
          </p>
          <Terms caption="Controls you can use today" rows={CONTROLS_LEDGER} />
        </Clause>

        <Clause id="s-07" labelledBy="agi-privacy-s07-title">
          <ClauseTitle id="agi-privacy-s07-title">
            07 · Your rights, and how to use them
          </ClauseTitle>
          <p>
            Depending on where you live and subject to applicable exceptions, privacy laws such as
            the GDPR, UK GDPR, and CCPA may give you rights of access, correction, deletion,
            portability, objection or restriction, and non-discrimination. Two requests are
            self-serve in the product:
          </p>
          <Terms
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
                    Email <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a> from
                    your account address with the subject line &ldquo;
                    {CONTACT_SUBJECTS.privacy}&rdquo;, or use the form at{' '}
                    <PageLink href={CANONICAL_POLICY_ROUTES.dataRights}>/privacy/requests</PageLink>
                    , which gives you a reference. You may use an authorised agent where the law
                    allows.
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
                    <a href={contactMailto(CONTACT_SUBJECTS.privacyAppeal)}>{CONTACT_EMAIL}</a> with
                    the subject line &ldquo;{CONTACT_SUBJECTS.privacyAppeal}&rdquo; and your request
                    reference. We answer an appeal in writing, with reasons, within 45 days. We are
                    a small company, so we cannot promise that a different person reviews the appeal
                    from the one who made the first decision. If the appeal is refused, you may
                    complain to the attorney general of your state, or to your data protection
                    authority.
                  </>
                ),
              },
            ]}
          />
          <p className="s-small">
            EU, UK and Swiss residents may also lodge a complaint with their supervisory authority.
            California residents: we do not sell or share personal information, so there is no
            opt-out to exercise, and the CCPA service-provider terms we operate under are in section
            06 of the <PageLink href="/dpa">DPA</PageLink>.
          </p>
          <p className="s-small">
            <strong>Automated decisions.</strong> We do not make a decision that has a legal or
            similarly significant effect on you by automated means alone, and we build no profile of
            you for that purpose. Some checks do act without a person, and each affects one request
            or one reward, not your account: a rate limit refuses requests over a ceiling; the text
            filter refuses a request that matches one of its rules; and the referral checks in
            section 01 withhold a referral reward. Suspending or banning an account is never
            automatic. A person does it. If one of these checks got it wrong, write to{' '}
            <a href={contactMailto()}>{CONTACT_EMAIL}</a> and a person will look at it.
          </p>
          <p className="s-small">
            <strong>Sensitive personal information.</strong> We do not ask for it, and you can use
            the product without giving us any. That covers details such as your health, race or
            ethnic origin, religion, sexual orientation, immigration status, precise location,
            government identity numbers and the contents of your private messages. It reaches us
            only if you put it in a chat, a file or a profile field, connect an account that holds
            it, let the Chrome extension read or act on a page that shows it, such as an email you
            attach or a chat you ask it to work in, or use Quick Write on text or in a window that
            holds it. When it does, we use it only to provide what you asked for, which can include
            memory if you turned memory on. Memory is built to leave sensitive topics out unless you
            also turn on Include sensitive topics in memory, which is off until you turn it on, or
            ask it to remember one. We do not use it for advertising or to build a profile of you
            for any other purpose, and we do not sell or share it. Voice audio is not stored and no
            voiceprint is made, as section 01 says.
          </p>
          <p className="s-small">
            <strong>Health information.</strong> AGI is not a medical service. It is not offered for
            protected health information under HIPAA, and we sign no business associate agreement.
            That is a statement about organisations sending us patient records. It does not mean
            health details never reach us: what you type or upload about your own health is
            conversation content like any other, kept and deleted as section 05 says. One connector,
            HealthEx, is built to read your own health records at your request. Where HealthEx is
            offered, it is a personal feature: it is offered only in the United States and only
            where it is switched on, it is not available inside an organisation workspace, it can
            read records and cannot change them, and its tools are offered only inside your Health
            space. A chat in the Health space is sent only to providers we have recorded as not
            training on what you send; if the model you picked is not one of those, the request is
            refused and you are asked to choose another. AGI is not a HIPAA covered entity or
            business associate for this connector.
          </p>
        </Clause>

        <Clause id="s-08" labelledBy="agi-privacy-s08-title">
          <ClauseTitle id="agi-privacy-s08-title">08 · International transfers</ClauseTitle>
          <p>
            Our primary database and sign-in service are in the United States. We run the database
            ourselves, on one server. Cloudflare carries your requests to it and may handle them in
            another country on the way. The other providers that receive your data are listed on{' '}
            <PageLink href="/subprocessors">/subprocessors</PageLink> with the region each one
            gives; some are listed as Global edge, and some are outside the United States.{' '}
            <strong>We do not offer EU or UK data residency</strong>, so European customers&rsquo;
            data is transferred to and processed in the United States and by the providers on that
            list. For EU, UK and Swiss personal data we rely on the Standard Contractual Clauses
            with the UK Addendum and the Swiss adaptations, set out in section 06 of the{' '}
            <PageLink href="/dpa#s-06">DPA</PageLink>. AGI has not appointed a representative under
            GDPR Art. 27; the current position is at{' '}
            <PageLink href="/legal/eu-representative">/legal/eu-representative</PageLink>.
          </p>
        </Clause>

        <Clause id="s-09" labelledBy="agi-privacy-s09-title">
          <ClauseTitle id="agi-privacy-s09-title">09 · Children</ClauseTitle>
          <p>
            AGI is for adults. You must be at least {ACCOUNT_MINIMUM_AGE} to create an account or
            use AGI, as set out in section 02 of the <PageLink href="/terms">terms</PageLink>, and
            we do not knowingly collect personal data from anyone younger, or younger than a higher
            age the law sets where you live. If you believe someone under {ACCOUNT_MINIMUM_AGE} has
            given us personal data, email us and we will delete it.
          </p>
          <p>
            <strong>On the web.</strong> The log-in or sign-up screen does not ask your age. Once a
            new account is created, whether with your email address or with a provider such as
            Google, the next screen asks once for your age in years, and the account cannot be used
            until it gives an age of {ACCOUNT_MINIMUM_AGE} or over. Your browser checks the number
            first. An age under {ACCOUNT_MINIMUM_AGE} is refused on the screen and is not sent, and
            the account is left with no decision. An age of {ACCOUNT_MINIMUM_AGE} or over is sent to
            our server once, judged there and not kept: the account keeps only the decision
            described below. The age you type is not sent to our identity provider and is not
            written to your browser&rsquo;s storage, a cookie or the page address.
          </p>
          <p>
            <strong>Chat without an account.</strong> Where it is offered, the chat screen asks your
            age in years before your first message and judges it in your browser. If you give an age
            under {ACCOUNT_MINIMUM_AGE}, you cannot send a message. The age you type is not stored
            and is not sent. Your browser keeps the minimum age it checked against until you clear
            site data, so you are not asked on every visit, and sends that minimum with each
            message; a message sent without it is refused. We keep no record of the check for a
            visitor without an account.
          </p>
          <p>
            <strong>Accounts with no decision on record.</strong> That includes every account
            created before this rule, a new account whose holder did not answer or gave an age under{' '}
            {ACCOUNT_MINIMUM_AGE}, and one created in another AGI app. At its next sign-in on the
            web the account is asked once to confirm its age, in the same way: an age under{' '}
            {ACCOUNT_MINIMUM_AGE} is refused on the screen and is not sent, and an age of{' '}
            {ACCOUNT_MINIMUM_AGE} or over is sent to our server once, judged there and not kept. A
            decision made under the earlier rule, which admitted accounts from 13, does not count,
            so those accounts are asked again. Until a decision that the holder is{' '}
            {ACCOUNT_MINIMUM_AGE} or over is on record, the product pages, such as chat, code and
            workspace, send the account back to that question, Cloud requests are refused, and the
            CLI, the desktop app and the editor extension cannot be signed in to it. Settings and
            billing stay open, so the account can export its data, delete the account, manage its
            subscription and make a request at{' '}
            <PageLink href="/privacy/requests">/privacy/requests</PageLink>. Calls made with an API
            key are not asked one by one.
          </p>
          <p>
            <strong>On a phone.</strong> The app checks before anything else, before onboarding,
            Local mode or sign-in. It asks the operating system whether you are{' '}
            {ACCOUNT_MINIMUM_AGE} or over where it can answer, and asks you to type your age
            otherwise. The phone keeps the outcome, the minimum age it was judged against and, where
            the operating system answered, that answer, including the age range it reported. A typed
            age is not kept. A result from the earlier rule does not count, so the app asks once
            more. For a Cloud account the app checks with our server each time it opens and whenever
            the signed-in account changes. When the server has no decision, the app sends what it
            has: the operating system&rsquo;s age range, that the age was checked on the phone
            against {ACCOUNT_MINIMUM_AGE}, or, if you are asked while signed in, the age you type,
            once. A typed age under {ACCOUNT_MINIMUM_AGE} is not sent. Cloud opens only once the
            server confirms the account. A phone found to be used by someone under{' '}
            {ACCOUNT_MINIMUM_AGE} cannot use the app in any mode, except to sign out, export or
            erase the app&rsquo;s data on the phone and open the data rights page. An account found
            to be under {ACCOUNT_MINIMUM_AGE} cannot use Cloud on any phone.
          </p>
          <p>
            <strong>What we keep, and what we do not check.</strong> On the account we keep only the
            decision: eligible or not, the minimum age it was made against, whether it came from an
            age you gave or a phone&rsquo;s age range, the app it came from and when. We never store
            an age, an age range or a birth date, and the decision is erased with the account. We do
            not verify the age you give: apart from a phone&rsquo;s age range, it is your own
            statement. If we learn that an account holder is under {ACCOUNT_MINIMUM_AGE}, for
            example from a phone&rsquo;s age range that ends below it, the account is marked as not
            eligible. It cannot use Cloud, a later answer does not reopen it, and it can still
            export its data and delete the account.
          </p>
        </Clause>

        <Clause id="s-10" labelledBy="agi-privacy-s10-title">
          <ClauseTitle id="agi-privacy-s10-title">10 · Changes</ClauseTitle>
          <p>
            We may update this policy. The current version is always at this URL with the revision
            date at the top, and material changes are recorded on{' '}
            <PageLink href="/release-notes">/changelog</PageLink>. We have no way to email every
            customer about a policy change, and the one tool our staff have for mailing a list of
            people is for security incidents, so we do not promise emailed notice of a change.
          </p>
        </Clause>

        <Clause id="s-11" labelledBy="agi-privacy-s11-title">
          <ClauseTitle id="agi-privacy-s11-title">11 · Contact</ClauseTitle>
          <p>
            {LEGAL_ENTITY}, {NOTICE_ADDRESS}. Email{' '}
            <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a>.
          </p>
          <DocActions label="Related legal pages">
            <DocAction href="/terms">Terms</DocAction>
            <DocAction href="/dpa">DPA</DocAction>
            <DocAction href="/cookies">Cookies</DocAction>
            <DocAction href="/subprocessors">Subprocessors</DocAction>
          </DocActions>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

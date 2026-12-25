import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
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
} from '@/features/marketing/components/system';
import { FactGrid, PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { PolicyContents } from '@shared/components/legal/PolicyContents';
import {
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { BYOK_SURFACES, CLI_LOCAL_RUNTIMES } from '@/lib/marketing-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { ERASED_TABLE_COUNT } from '@/lib/legal/published-counts';
import { PUBLISHED_RETENTION_CRON_TIMES } from '@/lib/legal/published-cron-schedules';
import { ARTIFACT_SCRIPT_CDN_HOSTS } from '@agiworkforce/types';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'Security: three boundaries, three different answers',
  description:
    'Where your data lives, what is encrypted, who can access it, what is logged, and what happens on deletion, per trust boundary, with the gaps named.',
  path: '/security',
});

const LAST_UPDATED = POLICY_LAST_UPDATED.security;

const SECTIONS = [
  { label: 'The mode decides the whole risk model', id: 'boundaries' },
  { label: 'Where data lives, by category, by mode, by holder', id: 'data' },
  { label: 'Encryption in transit', id: 'transit' },
  { label: 'Encryption at rest', id: 'rest' },
  { label: 'Access control', id: 'access' },
  { label: 'Execution isolation', id: 'isolation' },
  { label: 'Tenant isolation', id: 'db' },
  { label: 'Logging', id: 'logging' },
  { label: 'Deletion', id: 'deletion' },
  { label: 'Release integrity', id: 'release' },
  { label: 'Reporting a vulnerability', id: 'report' },
  { label: 'What we have not done', id: 'not-done' },
  { label: 'The rest of the trust surface', id: 'related' },
] as const;

const BOUNDARIES = [
  {
    meta: 'Local',
    title: 'Nothing we operate is in the path.',
    body: `CLI Local mode runs the model on your own hardware through ${CLI_LOCAL_RUNTIMES.label}. The request stays between the CLI and the loopback runtime, with no AGI server or subprocessor in the path. Desktop chat uses Cloud; a Desktop local coding session runs the CLI and can use the same runtimes.`,
  },
  {
    meta: 'BYOK',
    title: 'Your key, your provider, direct.',
    body: `On ${BYOK_SURFACES.label}, requests made with your own provider key travel from the local runtime to that provider. ${BYOK_SURFACES.availability} The key stays in that runtime, never on our servers. We are not in the request path, so we hold neither the prompt nor the completion, but the provider you chose does, under their terms.`,
  },
  {
    meta: 'Cloud',
    title: 'We host it, so we hold it. Public alpha.',
    body: 'Cloud is the only mode where we store your content. It has been open to signed-in users by default since 27 June 2026 and is in public alpha, not general availability. Everything below about databases, access control, logging, and deletion describes this mode.',
  },
];

const DATA_ROWS: { label: string; value: string }[] = [
  {
    label: 'Chats and messages',
    value:
      'Local: CLI JSON and JSONL session files on your device. BYOK: those local files, plus your provider. Cloud: Neon Postgres (United States).',
  },
  {
    label: 'Artifacts and generated files',
    value:
      'Local: your device. BYOK: your device. Cloud: Neon Postgres; rendered on a separate sandbox origin.',
  },
  {
    label: 'Uploaded and generated media',
    value:
      'Local: your device. BYOK: your device. Cloud: Cloudflare R2, catalogued in Neon and served by an authenticated owner-and-workspace-scoped app route; videos use a private bucket, while images and non-video files remain in a public bucket whose raw URLs are not returned by normal product responses.',
  },
  {
    label: 'Memories, projects, settings',
    value: 'Local: your device. BYOK: your device. Cloud: Neon Postgres.',
  },
  {
    label: 'Provider API keys',
    value:
      'Local: not applicable. BYOK: on your device, in the OS credential store, or in owner-only files on Linux or when the keyring is turned off. Cloud: not applicable, Cloud uses our provider accounts, not yours.',
  },
  {
    label: 'Account identity and sessions',
    value:
      'Local: not held by us, no AGI identity is in the request path. BYOK: account required to sync; identity at Clerk. Cloud: Clerk (United States).',
  },
  {
    label: 'Security and error logs',
    value:
      'Local: local audit log on your device. BYOK: local audit log on your device. Cloud: Neon (security events) and Sentry (errors, PII off).',
  },
  {
    label: 'Code execution',
    value:
      'Local: your machine, behind the execution gate. BYOK: your machine, behind the execution gate. Cloud: E2B, off unless an operator explicitly enables it.',
  },
];

const TRANSIT: { label: string; value: string }[] = [
  {
    label: 'HSTS',
    value:
      'Every response carries Strict-Transport-Security with max-age=63072000 (two years), includeSubDomains, and preload. After the first visit a browser will not speak plaintext HTTP to us or any subdomain.',
  },
  {
    label: 'Mixed content',
    value:
      'The Content-Security-Policy sets upgrade-insecure-requests and block-all-mixed-content, so a page cannot silently pull a subresource over HTTP.',
  },
  {
    label: 'Browser hardening',
    value:
      'X-Frame-Options DENY, X-Content-Type-Options nosniff, X-DNS-Prefetch-Control off, a Permissions-Policy that denies camera, geolocation, payment, USB, and XR outright, and Referrer-Policy origin-when-cross-origin.',
  },
  {
    label: 'Host confusion',
    value:
      'Browser traffic that lands on the API hostname is redirected (307) to the application host, so a signed-in session never renders on an origin it does not belong to.',
  },
];

const AT_REST: { label: string; value: string }[] = [
  {
    label: 'Desktop account data',
    value:
      'Desktop chat conversations, projects, and account state use the same encrypted hosted stores as Web, and Desktop keeps no chat database of its own. For a local coding session, Desktop signs the CLI in to your account, and the CLI keeps that sign-in in the operating system credential store.',
  },
  {
    label: 'CLI provider credentials',
    value:
      'The CLI stores provider credentials in the operating system credential store, or in owner-only files on Linux or when the keyring is turned off, and keeps only a non-secret provider index on disk. A bare agi login signs in to cloud; agi login followed by a provider name is the BYOK key path.',
  },
  {
    label: 'Hosted API keys',
    value:
      'API keys you create for the hosted API are hashed with Argon2id. Only the hash and a short non-secret prefix are stored, and the prefix is stripped from API responses. The raw key exists once, in the response that created it.',
  },
  {
    label: 'Hosted connector tokens',
    value:
      'Bearer tokens for custom MCP connectors are encrypted with AES-256-GCM under a dedicated key. If that key is missing or malformed the production process refuses to start rather than falling back to a per-process key that would silently lose your tokens on the next deploy.',
  },
  {
    label: 'Two-factor secrets',
    value:
      'TOTP secrets are stored encrypted and backup codes are stored hashed. Disabling two-factor authentication requires a valid current code.',
  },
  {
    label: 'Advanced Account Security',
    value:
      'Passkeys and security keys registered for Advanced Account Security are stored as public keys with their signature counters, so no private key reaches the server. Recovery keys are stored as SHA-256 hashes and each works once. While it is on, every signed-in session is refused until it passes a passkey or security key check, or completes a recovery after its 48-hour hold.',
  },
];

const ACCESS: { label: string; value: string }[] = [
  {
    label: 'Sessions and protected routes',
    value:
      'Authentication is handled by Clerk. Sixteen route groups (chat, code, library, models, developers, open, quick-ask, schedules, tasks, settings, billing, upgrade, admin, workspace, operator, and welcome) are checked at the edge before the page renders; a request without a session cookie is redirected to login carrying its intended destination, so a protected page never renders and then complains.',
  },
  {
    label: 'Administrative access',
    value:
      'Nothing the browser sends grants it, and there is no client-side flag. Our staff console opens for accounts on a platform-admin list held in server configuration and reserved for the founder. Anyone else needs all of these: a staff role the founder granted, stored in our database; a primary email address the sign-in provider reports as verified, on a company domain set in server configuration; two-factor sign-in turned on; and an active account. They are checked again on every request, so a revoked role stops working on the next one, and a signed-in account that fails any check, an error included, gets a page that does not exist. Each role reaches only the pages and actions mapped to it. A change that grants credits, refunds money, resets usage, changes upgrade access, a promotion, a feature flag, a kill switch, a platform setting, a test account or a staff limit, or changes who holds a staff role needs a fresh re-verification, and is recorded in the security event log described under Logging with who made it, what changed and when. The directory sync and workspace deletion pages belong to your organisation: they open for an organisation admin or owner role read from the sign-in identity, and for the platform-admin list, but not for a staff role.',
  },
  {
    label: 'What staff dashboards show',
    value:
      'About an account: its details, plan, usage and billing, and activity counted by time, never the text of your conversations. The server returns each view only to the roles that need it and removes the fields a role may not read, rather than hiding them on screen. The cases in which a person at AGI reads content are listed on /privacy, under who at AGI can see your content, and reading a workspace still needs the support access grant described below.',
  },
  {
    label: 'Cross-site request forgery',
    value:
      'State-changing requests carry an HMAC-SHA256 token compared in constant time. The signing secret must be at least 32 bytes or the process refuses it. A previous secret can be honoured during a rotation window and then removed. If no secret is configured, a random one is generated so every token fails, the system fails closed, not open.',
  },
  {
    label: 'Rate limiting and abuse',
    value:
      'Limits are enforced per endpoint through Upstash Redis, which is required at production runtime. The module throws on start if it is not configured. Security-sensitive endpoints are marked fail-closed and reject requests when the limiter is unreachable; a few business-critical paths such as checkout are deliberately fail-open, and are marked as such in the code.',
  },
  {
    label: 'Support access to your workspace',
    value:
      'Holding our production credentials is not access. Reading a workspace as support requires a grant naming that workspace, the scopes, a ticket and a written reason, requested by one operator and approved by a different one, and it expires: one hour by default and never more than eight, enforced by a database constraint rather than by a code path. Every grant, every read taken under one, and every read refused for want of one is appended to a log your owners and admins can read for themselves.',
  },
  {
    label: 'Whether that log can be edited',
    value:
      'The application role holds no write privilege on it, a trigger refuses updates and deletes for every role including the connection an operator holds, and each entry carries the hash of the entry before it for that workspace. A row removed or rewritten by someone who disabled the trigger still leaves a break, and a verification endpoint recomputes the chain and names the first entry that does not reconcile.',
  },
  {
    label: 'Whether support can read around encryption',
    value:
      'A workspace can enrol its own key, held in its own KMS. Today that key seals one thing: the signing secret for the workspace’s audit stream to its SIEM. Chats, files and other stored data are not under that key. Resolving any workspace’s keys as a support principal, its own key or our platform key, passes the same grant check. A deployment with no grant check wired refuses support resolution outright rather than falling back to the platform key.',
  },
];

const ISOLATION: { label: string; value: string }[] = [
  {
    label: 'Script injection',
    value:
      "Every response carries a Content-Security-Policy built per request with a fresh random nonce. script-src contains no 'unsafe-inline': an injected inline script has no nonce and does not execute. object-src is 'none', base-uri and form-action are 'self', and frame-ancestors is 'none' everywhere except one documented case, owner-scoped PDF preview, which is restricted to PDF responses on an authenticated file route.",
  },
  {
    label: 'Allowlist integrity',
    value:
      'The third-party origins the policy admits are derived, not pasted. The authentication origin is decoded from the publishable key and rejected unless it is shaped like a hostname; the upload origin is admitted only if the account identifier is exactly 32 hex characters and the bucket name matches a valid bucket shape. A typo in an environment variable therefore cannot widen script-src or connect-src to an arbitrary host, it just drops the origin.',
  },
  {
    label: 'Model-generated artifacts',
    value: `Artifacts render on a separate origin with its own policy: default-src 'none', connect-src 'none', frame-src 'self', form-action 'none', base-uri 'none', object-src 'none', Referrer-Policy no-referrer, cross-origin isolation headers, and frame-ancestors pinned to our application hosts. Code in an artifact can paint, but it cannot make a fetch, XHR or WebSocket call (connect-src is 'none'), submit a form, or reach the parent page. It is not fully network-isolated: the policy still permits scripts, styles, images and fonts from ${ARTIFACT_SCRIPT_CDN_HOSTS.length} pinned CDN hosts, so an artifact can issue outbound GETs to those hosts. Treat an artifact as sandboxed against interaction with your session, not as an airgap. Where that origin is not configured, artifacts fall back to a same-origin frame WITHOUT allow-same-origin, which is the flag combination that would defeat the sandbox. Scripts inside an HTML artifact do not run unless the artifact is explicitly marked as needing them.`,
  },
  {
    label: 'Server-side request forgery',
    value:
      'Outbound URLs are checked against private, loopback, link-local, and reserved ranges BEFORE the hostname allowlist is consulted, including IPv4-mapped IPv6 forms, so even an over-broad allowlist cannot be steered at cloud metadata at 169.254.169.254 or an internal address. Remote MCP server URLs must be HTTPS, must resolve to a public address, and must not embed credentials. The status page you can read at /status deliberately calls its health checks in-process rather than fetching itself, because building a request URL out of inbound headers is the same class of bug.',
  },
  {
    label: 'Hosted code execution',
    value:
      'Managed code execution through E2B is off unless an operator sets an explicit execution flag. Holding an E2B API key does not by itself open the loop. That was a deliberate design decision, so a credential appearing in the environment cannot quietly enable remote execution.',
  },
  {
    label: 'Desktop command execution',
    value:
      'The desktop shell gate classifies a command three ways, most restrictive wins. Commands classified as forbidden never run, even if you approve them. Commands classified as prompt route into the confirmation flow before execution. The classifier combines argv-prefix policy rules with a dangerous-pattern check that catches pipes and shell operators the prefix rules cannot express.',
  },
];

const DB_ROWS: { label: string; value: string }[] = [
  {
    label: 'What the policies do',
    value:
      'Row-level security policies on user-scoped tables carry both a read condition and an explicit write condition, so a cross-tenant read and a cross-tenant insert or update are both rejected by the database. The user identity comes from a session variable that returns NULL when unset, and NULL denies, an unset context sees nothing rather than everything.',
  },
  {
    label: 'How a request binds to them',
    value:
      'A request served by the user-scoped database client opens a transaction, switches to a role that cannot bypass row-level security, binds the caller identity for that transaction only, and then runs the query. The identity is taken from a token whose signature was verified upstream.',
  },
  {
    label: 'Workspace scope',
    value:
      'The workspace header a client sends is a selector, not a grant. Membership and role are resolved inside the database from the membership table, so a client that names a workspace it does not belong to collapses to personal scope. Malformed values are rejected before they reach the query.',
  },
  {
    label: 'Where this applies today',
    value:
      'The user-scoped client is used by chat and conversation sync, projects, memory, settings and organization sharing, code sessions, schedules, connector permissions, media generation, research reports, artifact publishing, and OpenAI-compatible endpoints. On those routes the database enforces isolation independently of the application. We do not publish a route count because it changes as routes are added or consolidated.',
  },
  {
    label: 'Where it does not, yet',
    value:
      'Other hosted routes connect as the database owner, which bypasses row-level security by design. Those routes must implement authentication, ownership, and workspace filters in their application queries; using the owner connection is not itself an isolation control. Widening database-enforced coverage is an open item below, with no promised date.',
  },
];

const LOGGING: { label: string; value: string }[] = [
  {
    label: 'What the hosted platform records',
    value:
      'A single module owns writes into the security event table. It records seven failure and abuse event types: failed authentication, rate-limit exceeded, failed authorization, suspicious activity, administrative action, failed CSRF validation, and invalid signature, plus a separate taxonomy for successful business events. Authentication, account-lifecycle, billing, connector, team and organisation, API-key, and session routes call that module.',
  },
  {
    label: 'What it does not record',
    value:
      'Individual built-in tool calls are not listed in the account activity feed. The security audit path records a tool’s name, category and outcome, plus duration when available; it does not store the call’s arguments or result. The connector permissions panel shows a separate recent call log with connector, tool, time and outcome. Audit and connector-log writes can fail, so neither log is a complete replayable transcript.',
  },
  {
    label: 'Error output',
    value:
      'Errors returned to a browser are generic per status class. Database messages, constraint names, and driver codes are logged server-side and never sent to the client, except for a short explicit allowlist of application-defined codes the interface needs in order to explain what to do next.',
  },
  {
    label: 'Secret leakage',
    value:
      'A detector scans values for secret-shaped strings (provider key prefixes, live payment keys, JSON web tokens, bearer headers, database connection strings) and throws before the value can be logged or returned.',
  },
  {
    label: 'Error monitoring',
    value:
      'Sentry runs with default PII collection disabled, plus scrubbing hooks on both events and breadcrumbs.',
  },
  {
    label: 'Who can read it',
    value: `Security event records are readable by the account they belong to, through user-scoped settings routes; org-wide admin views are not built yet. The table is append-only: update and delete are revoked from the application role, and a trigger refuses both for every role except the table owner, which is what lets the retention routine run at all. Retention is 90 days and it is scheduled: a cron-authenticated job at ${PUBLISHED_RETENTION_CRON_TIMES.securityAuditLogs} calls that routine, then measures the oldest row still present and records the purge as a security event of its own, so a window that did not hold is visible rather than silent.`,
  },
];

const DELETION: { label: string; value: string }[] = [
  {
    label: 'The list is enumerated, not implied',
    value: `Erasure walks a hardcoded, foreign-key-ordered list of ${ERASED_TABLE_COUNT} user-scoped tables covering conversations, artifacts, folders, tags, branches, bookmarks, reactions, shares, memories, settings, projects, shortcuts, search history, schedules, work plans, connectors, connector permissions, notifications, feedback, support tickets and their replies, API keys, two-factor enrolment, sessions, voice sessions, automation audit events, credits, redemptions, usage and billing records, mobile store transactions, video generation jobs, image generation jobs, consent records, data-rights requests, beta applications, email preferences, device registrations, connector call logs, sync data, routing decision traces, product analytics events, workspace membership, subscriptions, and finally the profile row. Child tables that cascade are deliberately left out of the list so there is one source of truth, not two.`,
  },
  {
    label: 'Bytes before rows',
    value:
      'For media with a stored pathname, primary-object deletion runs before removal of its catalogue row. If deletion fails, the row is kept so deletion can be retried.',
  },
  {
    label: 'Deletion outcomes',
    value:
      'Returned erasure reports include stored-object deletion failure counts and table outcomes. Table outcomes distinguish deletions, skipped tables and recorded errors.',
  },
  {
    label: 'Data before identity',
    value:
      'The scheduled purge runs account-data erasure before deleting the sign-in identity. It stops if the erasure result is marked incomplete.',
  },
  {
    label: 'When it runs',
    value: `A cron-authenticated job runs daily at ${PUBLISHED_RETENTION_CRON_TIMES.deletedAccounts} and claims up to 100 pending accounts per run, stopping early enough in the invocation to finish the account it is on. Separate scheduled jobs purge deleted media at ${PUBLISHED_RETENTION_CRON_TIMES.deletedMedia} and temporary chats at ${PUBLISHED_RETENTION_CRON_TIMES.temporaryChats}, and sandboxes are reclaimed at ${PUBLISHED_RETENTION_CRON_TIMES.sandboxMinute} minutes past every hour rather than once a day. This is the mechanism behind the 24-hour deletion window in the privacy policy.`,
  },
  {
    label: 'Export first, if you want it',
    value:
      'A self-service export endpoint returns your account data as a JSON file download before you delete anything.',
  },
  {
    label: 'Local mode',
    value:
      'There is nothing for us to delete. Remove the application data directory and the encrypted database goes with it. We never had a copy.',
  },
];

const RELEASE: { label: string; value: string }[] = [
  {
    label: 'Dependency and code scanning',
    value:
      "Merge checks include JavaScript and Rust dependency audits, cargo-deny policy checks, Semgrep, CodeQL, Trivy scans of infrastructure and runtime images, and an OWASP ZAP baseline against the built web image. The gate also checks that third-party GitHub Actions are pinned to full commit SHAs. Findings at or above each gate's severity floor block the merge unless the scan ledger names an owner, a reason and an expiry. Expired and stale acceptances fail the gate.",
  },
  {
    label: 'macOS builds',
    value:
      'The public Electron Desktop release workflow requires Apple signing and notarization credentials and verifies a separate disk image for each Mac architecture before publication. A configured workflow is not evidence that an installer has shipped; /download offers an asset only after the release API verifies it. You can verify an offered installer with codesign, spctl, and stapler.',
  },
  {
    label: 'Windows builds',
    value:
      'No Windows installer is offered for the public Electron Desktop. A separate manual Windows signing workflow belongs to the retained Tauri codebase; it is not a public Desktop download or evidence that a Windows installer has shipped.',
  },
];

const NOT_DONE: { label: string; value: string }[] = [
  {
    label: 'SOC 2',
    value:
      'No SOC 2 Type I or Type II report exists. No audit is underway and there is no auditor engaged. Nothing on this site should be read as implying otherwise.',
  },
  { label: 'ISO 27001', value: 'Not certified. No certification body engaged.' },
  {
    label: 'HIPAA',
    value:
      'AGI is not offered for protected health information. We do not sign business associate agreements.',
  },
  {
    label: 'Penetration test',
    value:
      'No third-party penetration test has been performed. The scanning described above is automated tooling in our own pipeline, which is not a substitute.',
  },
  {
    label: 'Bug bounty',
    value:
      'We do not run a paid bounty programme. Reports are still read and fixed (see below), but do not expect payment.',
  },
  {
    label: 'Database policy coverage',
    value:
      'Row-level security is bound on the user-scoped routes named above. Other privileged routes must enforce authenticated ownership and workspace scope in application queries; widening database-enforced coverage remains open work.',
  },
  {
    label: 'Inline styles',
    value:
      "The Content-Security-Policy still permits 'unsafe-inline' for styles because the component library depends on inline style attributes. Scripts do not have this exemption; styles do.",
  },
  {
    label: 'Remote image sources',
    value:
      'The main-page Content-Security-Policy permits HTTPS image sources because generated media, connector icons and user-provided images can arrive from runtime URLs before they are stored behind a same-origin file route. Restricting those sources to a same-origin image proxy remains open work.',
  },
  {
    label: 'Identity SDK integrity',
    value:
      'Clerk loads its browser SDK and UI preload from the identity origin without Subresource Integrity attributes. The script policy restricts external execution to identity origins and inline execution to nonce-bearing scripts, but a verified same-origin copy of those vendor assets does not exist yet.',
  },
  {
    label: 'Production access controls',
    value:
      'The break-glass mechanism described under access is built and audited, and the offboarding steps are written down as a runbook. Two things remain: there is no periodic access review on a schedule, and the platform key is currently held in the deployment environment rather than in a key-management service, so unsealing it leaves a record only in our own trail and not in a vendor’s. Assume both until this row says otherwise.',
  },
  {
    label: 'Availability commitments',
    value:
      'No published recovery point or recovery time objective. A weekly host-neutral restore drill checks commands and schema against a disposable database, but there is no scheduled restore test against production data and no measured production recovery time. The planned targets on /sla are targets, not commitments.',
  },
  {
    label: 'On-call',
    value: 'There is no 24/7 rotation. Incident response is best-effort during working hours.',
  },
  {
    label: 'Incident history',
    value:
      'We have not published an incident archive or postmortems. The notification commitment is on /status; the archive does not exist yet.',
  },
  {
    label: 'EU representative',
    value:
      'AGI Automation LLC has not yet designated a representative in the European Union under Article 27 GDPR. Status is tracked at /legal/eu-representative.',
  },
  {
    label: 'Health-check coverage',
    value:
      'The live check on /status covers required configuration, Postgres, the payments API, whether the default chat and voice routes have a live model and a working provider behind them, whether the background work queues are draining, and whether the search index is present. Authentication, object storage, the gateway, the rate limiter, and individual model routes are not covered by it.',
  },
  {
    label: 'India: DPDP Act, 2023',
    value:
      'Our position is published in full at /privacy/india, including the parts that are gaps rather than controls: no age verification (the Act treats anyone under 18 as a child, and AGI is not offered to them, but the age is self-declared), no notice translations into Eighth Schedule languages, no Indian data residency, and a grievance contact published as a role rather than a named officer. The consent and rights machinery is implemented; those four are not.',
  },
  {
    label: 'Automated-abuse verification',
    value:
      'There is no first-party CAPTCHA or bot-verification check anywhere in our own code, and no server-side verification call for one. Sign-up bot protection is a feature of our identity provider, configured in its dashboard rather than in this repository, which means we cannot demonstrate its state from source, and a reviewer should not assume it. Unauthenticated endpoints that accept personal data are protected by CSRF validation and per-IP rate limiting, which are real controls but are not bot verification.',
  },
  {
    label: 'Log redaction',
    value:
      'Bearer tokens are redacted before logs are written. There is no field-level redaction configured on the structured logger itself, so an email address passed into a log call is written as given. Reducing what reaches logs, rather than filtering it afterwards, is open work.',
  },
  {
    label: 'Fail-closed coverage is not uniform',
    value:
      'Some controls fail closed by design and are described above: the analytics consent gate is one, and the web rate limiter refuses to start in production without its backing store. Others degrade rather than refuse when a dependency is unavailable, and a small number of operational switches can be set to admit traffic that would otherwise be blocked. Making the fail direction consistent, and making every security-relevant setting refuse a boot rather than warn, is tracked remediation work rather than something we have finished.',
  },
  {
    label: 'Legacy credential formats',
    value:
      'Some second-factor secrets stored before the current encryption scheme are still readable in their original format, and no migration job has rewritten them. New enrolments use the current scheme. Until that migration runs, our encryption-at-rest posture is not uniform across every historical row.',
  },
];

export default function SecurityPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-security-title"
          eyebrow="Security"
          title="Three boundaries, three different answers."
          lede="Written for someone doing a security review, not for a buyer. Where the data sits, what encrypts it, who can reach it, what gets logged, and what happens when you delete: answered per mode, in specifics you can check. We hold no SOC 2 report, no ISO 27001 certificate, and no third-party penetration test. The gaps are listed on this page rather than left for you to find."
          ctas={[
            { href: '#report', label: 'Report a vulnerability' },
            { href: '#not-done', label: 'Read what we have not done', variant: 'secondary' },
          ]}
        />

        <Section id="review" labelledBy="agi-security-review-title" rule>
          <Stack gap="tight">
            <h2 className="agi-ds-h2" id="agi-security-review-title">
              Last updated <RelativeDate date={LAST_UPDATED} inline />.
            </h2>
            <Prose size="sm">
              Cloud is in public alpha. No certifications are claimed.{' '}
              <PolicyVersionsLink policy="security" />
            </Prose>
          </Stack>
        </Section>

        <Container>
          <div className="agi-ds-sticky-scene">
            <div className="agi-ds-sticky-pane">
              <PolicyContents sections={SECTIONS} />
            </div>
            <div className="agi-ds-sticky-flow">
              <Section id="boundaries" labelledBy="agi-security-boundaries-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-boundaries-title">
                      The mode decides the whole risk model.
                    </h2>
                    <Prose>
                      Most of this page only applies to one of the three. In Local mode the answer
                      to &ldquo;which of your subprocessors touches my data&rdquo; is none of them,
                      because none of our infrastructure is in the path at all.
                    </Prose>
                  </div>
                  <FactGrid items={BOUNDARIES} />
                </Stack>
              </Section>

              <Section id="data" labelledBy="agi-security-data-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-data-title">
                      Where data lives, by category, by mode, by holder.
                    </h2>
                    <Prose>
                      Named third parties and their regions are listed on{' '}
                      <PageLink href="/subprocessors" className="agi-ds-link">
                        /subprocessors
                      </PageLink>
                      . Processing terms are on{' '}
                      <PageLink href="/dpa" className="agi-ds-link">
                        /dpa
                      </PageLink>
                      .
                    </Prose>
                  </div>
                  <Ledger caption="Where data lives" rows={DATA_ROWS} />
                </Stack>
              </Section>

              <Section id="transit" labelledBy="agi-security-transit-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-security-transit-title">
                    Encryption in transit: what the browser is told, and enforced with.
                  </h2>
                  <Ledger caption="Encryption in transit" rows={TRANSIT} />
                </Stack>
              </Section>

              <Section id="rest" labelledBy="agi-security-rest-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-security-rest-title">
                    Encryption at rest: named algorithms, named parameters.
                  </h2>
                  <Ledger caption="Encryption at rest" rows={AT_REST} />
                </Stack>
              </Section>

              <Section id="access" labelledBy="agi-security-access-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-security-access-title">
                    Access control: who gets in, and what stops them.
                  </h2>
                  <Ledger caption="Access control" rows={ACCESS} />
                </Stack>
              </Section>

              <Section id="isolation" labelledBy="agi-security-isolation-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-isolation-title">
                      Execution isolation: untrusted code and untrusted URLs.
                    </h2>
                    <Prose>
                      A model writes code and picks URLs. Both are untrusted input, and both are
                      treated as such.
                    </Prose>
                  </div>
                  <Ledger caption="Execution isolation" rows={ISOLATION} />
                </Stack>
              </Section>

              <Section id="db" labelledBy="agi-security-db-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-db-title">
                      Tenant isolation: database isolation, including where it does not reach yet.
                    </h2>
                    <Prose>
                      This is the section most vendors round up. We are not going to, because the
                      number is checkable and rounding it up is exactly the failure a review is
                      meant to catch.
                    </Prose>
                  </div>
                  <Ledger caption="Database isolation" rows={DB_ROWS} />
                </Stack>
              </Section>

              <Section id="logging" labelledBy="agi-security-logging-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-security-logging-title">
                    Logging: what is captured, and what is deliberately not.
                  </h2>
                  <Ledger caption="Logging" rows={LOGGING} />
                </Stack>
              </Section>

              <Section id="deletion" labelledBy="agi-security-deletion-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-deletion-title">
                      Deletion: what actually happens when you delete an account.
                    </h2>
                    <Prose>
                      Deletion is the claim vendors are least often asked to demonstrate and most
                      often fail. Here is the mechanism, in the order it runs.
                    </Prose>
                  </div>
                  <Ledger caption="Deletion" rows={DELETION} />
                </Stack>
              </Section>

              <Section id="release" labelledBy="agi-security-release-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-security-release-title">
                    Release integrity: what runs before anything ships.
                  </h2>
                  <Ledger caption="Release integrity" rows={RELEASE} />
                </Stack>
              </Section>

              <Section id="report" labelledBy="agi-security-report-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-report-title">
                      Reporting a vulnerability.
                    </h2>
                    <Prose>
                      Email{' '}
                      <PageLink
                        href={contactMailto(CONTACT_SUBJECTS.security)}
                        className="agi-ds-link"
                      >
                        {CONTACT_EMAIL}
                      </PageLink>{' '}
                      with <strong>{CONTACT_SUBJECTS.security}</strong> in the subject line. This is
                      the monitored mailbox for security reports.
                    </Prose>
                  </div>
                  <Ledger
                    caption="Reporting a vulnerability"
                    rows={[
                      {
                        label: 'Include',
                        value:
                          'The affected surface (web, desktop, mobile, extension, CLI), the version or URL, steps to reproduce, and what an attacker gains. A proof of concept helps. Please do not send video only.',
                      },
                      {
                        label: 'In scope',
                        value:
                          'agiworkforce.com and its subdomains, the hosted API, the artifact sandbox origin, the desktop application and its updater, the CLI, and the browser and editor extensions.',
                      },
                      {
                        label: 'Out of scope',
                        value:
                          'Findings in third-party services we consume, report those to the vendor. Denial of service, volumetric or brute-force testing, social engineering of our staff or users, physical attacks, spam or rate-limit exhaustion, and reports produced by a scanner with no demonstrated impact.',
                      },
                      {
                        label: 'Safe harbour',
                        value:
                          'If you research in good faith, stay within the scope above, avoid privacy violations and service degradation, use only accounts you own or have permission to test, and give us a reasonable chance to fix the issue before disclosing it, we will not pursue or support legal action against you, and we will say so in writing if you ask.',
                      },
                      {
                        label: 'Response',
                        value:
                          'We do not publish a fixed acknowledgement or remediation time. This is not a 24/7 reporting channel; reports are reviewed on a best-effort basis during working hours.',
                      },
                      {
                        label: 'Reward',
                        value:
                          'There is no paid bounty programme. We will credit you by name in the changelog if you want the credit, and decline to name you if you do not.',
                      },
                    ]}
                  />
                </Stack>
              </Section>

              <Section id="not-done" labelledBy="agi-security-gaps-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-security-gaps-title">
                      What we have not done.
                    </h2>
                    <Prose>
                      No dates are attached to any of these. A date we cannot keep is worse than an
                      admission we can. The list as it stands:
                    </Prose>
                  </div>
                  <Ledger caption="What we have not done" rows={NOT_DONE} />
                </Stack>
              </Section>

              <Section id="related" labelledBy="agi-security-more-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-security-more-title">
                    The rest of the trust surface.
                  </h2>
                  <ButtonRow>
                    <Button href="/trust">Trust and compliance status</Button>
                    <Button href="/status" variant="secondary">
                      Live status
                    </Button>
                    <Button href="/privacy" variant="secondary">
                      Privacy policy
                    </Button>
                    <Button href="/subprocessors" variant="secondary">
                      Subprocessors
                    </Button>
                    <Button href="/dpa" variant="secondary">
                      Data processing addendum
                    </Button>
                    <Button href="/sla" variant="secondary">
                      Service levels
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

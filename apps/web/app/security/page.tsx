import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { BoundaryLanes } from '@/features/site/organisations/BoundaryLanes';
import { Facts } from '@/features/site/organisations/Facts';
import { SecurityPart } from '@/features/site/organisations/SecurityPart';
import { SideIndex } from '@/features/site/organisations/SideIndex';
import styles from '@/features/site/organisations/security.module.css';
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
  title: 'Security: where data lives and who can read it',
  description:
    'Where your data is stored, what encrypts it, who can reach it, what is logged and what deletion does, for cloud, own-key and local use, with the gaps named.',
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
      'Local: CLI JSON and JSONL session files on your device. BYOK: those local files, plus your provider. Cloud: a database on our own server (United States).',
  },
  {
    label: 'Artifacts and generated files',
    value:
      'Local: your device. BYOK: your device. Cloud: the database on our own server; rendered on a separate sandbox origin.',
  },
  {
    label: 'Uploaded and generated media',
    value:
      'Local: your device. BYOK: your device. Cloud: Cloudflare R2, listed in our database and served by an authenticated owner-and-workspace-scoped app route. New uploads and generated files go to a private bucket. Profile pictures, and files stored before that change, can be in a public bucket, where anyone who has the storage address can open them.',
  },
  {
    label: 'Memories, projects, settings',
    value: 'Local: your device. BYOK: your device. Cloud: the database on our own server.',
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
      'Local: local audit log on your device. BYOK: local audit log on your device. Cloud: our own server (security events and program logs) and Sentry (errors, PII off).',
  },
  {
    label: 'Backups',
    value:
      'Local: your own. BYOK: your own. Cloud: an encrypted copy of the database every night, stored in Cloudflare R2 and deleted within 35 days. Uploaded files are not in that copy.',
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
    label: 'The way to our server',
    value:
      'All traffic goes through Cloudflare. Your encrypted connection ends there, and Cloudflare sends the request on to our server through a second encrypted connection, a tunnel that our server opens outwards. So our server has no port open to the internet, and Cloudflare can technically see traffic as it passes.',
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
    label: 'Our server',
    value:
      'The disk of the server that holds the database is encrypted, and after a restart it opens only with a password. That protects a server that is switched off or stolen, not one that is running. We add no separate layer of encryption over stored chats.',
  },
  {
    label: 'Backups and files',
    value:
      'Each nightly backup is encrypted before it leaves our server, and Cloudflare does not have the key that opens it. Files you upload are stored with Cloudflare, which encrypts them at rest under its own keys.',
  },
  {
    label: 'Desktop account data',
    value:
      'Desktop chat conversations, projects, and account state use the same hosted stores as Web, and Desktop keeps no chat database of its own. For a local coding session, Desktop signs the CLI in to your account, and the CLI keeps that sign-in in the operating system credential store.',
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
      'Limits are enforced per endpoint through a Redis store on our own server, which is required at production runtime. The module throws on start if it is not configured. Security-sensitive endpoints are marked fail-closed and reject requests when the limiter is unreachable; a few business-critical paths such as checkout are deliberately fail-open, and are marked as such in the code.',
  },
  {
    label: 'Support access to your workspace',
    value:
      'Inside the product, being on our staff is not access. Reading a workspace as support requires a grant naming that workspace, the scopes, a ticket and a written reason, requested by one operator and approved by a different one, and it expires: one hour by default and never more than eight, enforced by a database constraint rather than by a code path. Every request, every decision on one and every read taken under a grant is appended to a log your owners and admins can read for themselves. Without a grant our staff console leaves the content out. Nothing was read then, so the log gets no entry.',
  },
  {
    label: 'Who runs the server',
    value:
      'One person, the founder. That person holds the password of the server and could open the database directly, without a grant and without an entry in the log above. We name this because no control inside the product can prevent it.',
  },
  {
    label: 'Whether that log can be edited',
    value:
      'The application role holds no write privilege on it, a trigger refuses updates and deletes for every role including the connection an operator holds, and each entry carries the hash of the entry before it for that workspace. Whoever opens the database directly could turn that trigger off. A check that our staff run recomputes the chain and names the first entry that does not fit. It shows an entry that was changed, or removed from the middle, unless the chain from there on was computed again. It does not show that the newest entries were removed.',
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
      'The user-scoped client is used by chat and conversation sync, projects, memory, settings and organization sharing, code sessions, schedules, connector permissions, media generation, research reports, artifact publishing, and OpenAI-compatible endpoints. For the queries these routes run through that client, the database enforces isolation itself. Most of the same routes can also reach the owner connection, which bypasses row-level security: the sign-in check uses it, and so do steps such as the audit log. The counts are on /trust.',
  },
  {
    label: 'Where it does not, yet',
    value:
      'Any query on the owner connection, in the routes above or in the other hosted routes that use only that connection, bypasses row-level security by design. There, authentication, ownership and workspace filters must be in the application code and its queries; using the owner connection is not itself an isolation control. Widening database-enforced coverage is an open item below, with no promised date.',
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
      'Row-level security is bound on the queries that the routes named above run through the user-scoped client. Other privileged routes must enforce authenticated ownership and workspace scope in application queries, and so must the named routes wherever they use the owner connection; widening database-enforced coverage remains open work.',
  },
  {
    label: 'Inline styles',
    value:
      "The Content-Security-Policy still permits 'unsafe-inline' for styles because the component library depends on inline style attributes. Scripts do not have this exemption; styles do.",
  },
  {
    label: 'Remote image sources',
    value:
      'The main-page Content-Security-Policy permits HTTPS image sources because generated media and user-provided images can arrive from runtime URLs before they are stored behind a same-origin file route. Restricting those sources to a same-origin image proxy remains open work.',
  },
  {
    label: 'Identity SDK integrity',
    value:
      'Clerk loads its browser SDK and UI preload from the identity origin without Subresource Integrity attributes. The script policy restricts external execution to identity origins and inline execution to nonce-bearing scripts, but a verified same-origin copy of those vendor assets does not exist yet.',
  },
  {
    label: 'Production access controls',
    value:
      'The break-glass mechanism described under access is built and writes its own trail, and the offboarding steps are written down as a runbook. Three things remain. There is no periodic access review on a schedule. The platform key is kept in a settings file on our server and not in a key-management service, so unsealing it leaves a record only in our own trail. And no log that a customer can read shows when the person who runs the server signs in to it. Assume all three until this row says otherwise.',
  },
  {
    label: 'A second server, or a data centre',
    value:
      'Cloud runs on one server that we operate ourselves, and it is not in a commercial data centre. No second server takes over. A power cut, a line fault or a broken part stops the service, and after a power cut it stays down until a person types the password that opens the disk. No certificate held by Cloudflare or any other company covers this server.',
  },
  {
    label: 'Availability commitments',
    value:
      'We give no uptime figure, no recovery point objective and no recovery time objective. Backups are made once a night, so up to one day of data can be lost. Each night’s copy is restored on the same server before it is sent away, which shows that the copy opens. A full recovery onto another machine has not been measured. /sla lists what we do commit to.',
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

const REPORT = [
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
] as const;

export default function SecurityPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-security-title">
        <h1 className="s-hero" id="agi-security-title">
          Three boundaries, three different answers.
        </h1>
        <div className={styles['heroWords']}>
          <p>
            Written for someone doing a security review, not for a buyer. Where the data sits, what
            encrypts it, who can reach it, what gets logged, and what happens when you delete:
            answered per mode, in specifics you can check. We hold no SOC 2 report, no ISO 27001
            certificate, and no third-party penetration test. The gaps are listed on this page
            rather than left for you to find.
          </p>
          <div className="s-actions">
            <Action href="#report">Report a vulnerability</Action>
            <Action href="#not-done" kind="line">
              Read what we have not done
            </Action>
          </div>
        </div>
        <section
          id="review"
          className={styles['review']}
          aria-labelledby="agi-security-review-title"
        >
          <h2 className="s-h3" id="agi-security-review-title">
            Last updated <RelativeDate date={LAST_UPDATED} inline />.
          </h2>
          <p className="s-small">
            Cloud is in public alpha. No certifications are claimed.{' '}
            <PolicyVersionsLink policy="security" />
          </p>
        </section>
      </section>

      <div className="s-wrap">
        <BoundaryLanes
          lanes={BOUNDARIES}
          rows={DATA_ROWS}
          modes={
            <>
              <h2 className="s-h3" id="agi-security-boundaries-title">
                The mode decides the whole risk model.
              </h2>
              <p className="s-small">
                Most of this page only applies to one of the three. In Local mode the answer to
                &ldquo;which of your subprocessors touches my data&rdquo; is none of them, because
                none of our infrastructure is in the path at all.
              </p>
            </>
          }
          data={
            <>
              <h2 className="s-h2" id="agi-security-data-title">
                Where data lives, by category, by mode, by holder.
              </h2>
              <p className="s-small">
                Named third parties and their regions are listed on{' '}
                <PageLink href="/subprocessors" className="s-link">
                  /subprocessors
                </PageLink>
                . Processing terms are on{' '}
                <PageLink href="/dpa" className="s-link">
                  /dpa
                </PageLink>
                .
              </p>
            </>
          }
        />
      </div>

      <div className={`s-wrap ${styles['reference']}`}>
        <SideIndex sections={SECTIONS} />
        <div className={styles['parts']}>
          <SecurityPart
            id="transit"
            titleId="agi-security-transit-title"
            title="Encryption in transit"
            tone="What the browser is told, and enforced with."
          >
            <Facts caption="Encryption in transit" rows={TRANSIT} />
          </SecurityPart>
          <SecurityPart
            id="rest"
            titleId="agi-security-rest-title"
            title="Encryption at rest"
            tone="Named algorithms, named parameters."
          >
            <Facts caption="Encryption at rest" rows={AT_REST} />
          </SecurityPart>
          <SecurityPart
            id="access"
            titleId="agi-security-access-title"
            title="Access control"
            tone="Who gets in, and what stops them."
          >
            <Facts caption="Access control" rows={ACCESS} />
          </SecurityPart>
          <SecurityPart
            id="isolation"
            titleId="agi-security-isolation-title"
            title="Execution isolation"
            tone="Untrusted code and untrusted URLs."
          >
            <p>
              A model writes code and picks URLs. Both are untrusted input, and both are treated as
              such.
            </p>
            <Facts caption="Execution isolation" rows={ISOLATION} />
          </SecurityPart>
          <SecurityPart
            id="db"
            titleId="agi-security-db-title"
            title="Tenant isolation"
            tone="Database isolation, including where it does not reach yet."
          >
            <p>
              This is the section most vendors round up. We are not going to, because the number is
              checkable, on /trust, and rounding it up is exactly the failure a review is meant to
              catch.
            </p>
            <Facts caption="Database isolation" rows={DB_ROWS} />
          </SecurityPart>
          <SecurityPart
            id="logging"
            titleId="agi-security-logging-title"
            title="Logging"
            tone="What is captured, and what is deliberately not."
          >
            <Facts caption="Logging" rows={LOGGING} />
          </SecurityPart>
          <SecurityPart
            id="deletion"
            titleId="agi-security-deletion-title"
            title="Deletion"
            tone="What actually happens when you delete an account."
          >
            <p>
              Deletion is the claim vendors are least often asked to demonstrate and most often
              fail. Here is the mechanism, in the order it runs.
            </p>
            <Facts caption="Deletion" rows={DELETION} />
          </SecurityPart>
          <SecurityPart
            id="release"
            titleId="agi-security-release-title"
            title="Release integrity"
            tone="What runs before anything ships."
          >
            <Facts caption="Release integrity" rows={RELEASE} />
          </SecurityPart>
          <SecurityPart
            id="report"
            titleId="agi-security-report-title"
            title="Reporting a vulnerability"
          >
            <p>
              Email{' '}
              <PageLink href={contactMailto(CONTACT_SUBJECTS.security)} className="s-link">
                {CONTACT_EMAIL}
              </PageLink>{' '}
              with <strong>{CONTACT_SUBJECTS.security}</strong> in the subject line. This is the
              monitored mailbox for security reports.
            </p>
            <Facts caption="Reporting a vulnerability" rows={REPORT} />
          </SecurityPart>
        </div>
      </div>

      <section id="not-done" className="s-coal s-chapter" aria-labelledby="agi-security-gaps-title">
        <div className="s-wrap">
          <div className={styles['gapsHead']}>
            <h2 className="s-h1" id="agi-security-gaps-title">
              What we have not done.
            </h2>
            <p>
              No dates are attached to any of these. A date we cannot keep is worse than an
              admission we can. The list as it stands:
            </p>
          </div>
          <dl className={styles['gaps']} aria-label="What we have not done">
            {NOT_DONE.map((gap) => (
              <div key={gap.label}>
                <dt>{gap.label}</dt>
                <dd>{gap.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="related" className={styles['next']} aria-labelledby="agi-security-more-title">
        <div className="s-wrap">
          <h2 className="s-h3" id="agi-security-more-title">
            The rest of the trust surface.
          </h2>
          <PageLink href="/trust" className="s-link">
            Trust and compliance status
          </PageLink>
          <PageLink href="/status" className="s-link">
            Live status
          </PageLink>
          <PageLink href="/privacy" className="s-link">
            Privacy policy
          </PageLink>
          <PageLink href="/subprocessors" className="s-link">
            Subprocessors
          </PageLink>
          <PageLink href="/dpa" className="s-link">
            Data processing addendum
          </PageLink>
          <PageLink href="/sla" className="s-link">
            Service levels
          </PageLink>
        </div>
      </section>
    </SitePage>
  );
}

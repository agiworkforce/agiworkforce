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
  type LedgerRow,
} from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { NoteList } from '@/features/marketing/components/pages/company/Shared';
import { PolicyContents } from '@shared/components/legal/PolicyContents';
import {
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  LEGAL_ENTITY,
  MANAGED_CLOUD_STATUS,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { AI_GENERATED_HEADER } from '@/lib/compliance/ai-act';
import { helpArticlePath } from '@/lib/support/help-paths';
import { RelativeDate } from '@shared/components/RelativeDate';

const CRISIS_RESOURCES_ARTICLE = 'crisis-resources';

const PLATFORM_FILTER_REFUSAL =
  'This request was refused because it violates the AGI Workforce usage policy. No model request was sent.';

export const metadata = buildMetadata({
  title: 'Acceptable use policy',
  description:
    'What you may and may not do with an agent that browses the web, runs code in a sandbox, and acts on connected accounts. Prohibited uses, automated-access limits, and what happens on a violation.',
  path: '/acceptable-use',
});

const SECTIONS = [
  { label: 'The short version', id: 'summary' },
  '01 · What this covers',
  '02 · Prohibited uses',
  '03 · Automated access and limits',
  '04 · What happens on a violation',
  '05 · Reporting abuse',
] as const;

const SUMMARY: readonly LedgerRow[] = [
  {
    label: 'Only your own accounts',
    value:
      "Point the agent at systems and accounts you are authorized to use. Not someone else's inbox, not a site you were asked to stay off, not an account you share credentials into.",
  },
  {
    label: 'The sandbox is for your work',
    value:
      'Code runs in an isolated cloud sandbox. Use it for your own compute. Not for mining, scanning, flooding, or building malware.',
  },
  {
    label: 'Tool approvals',
    value:
      'Your Tool Approvals setting decides, and it governs our own tools as well as connectors. The website starts with Run actions without asking for eligible actions, including reads inside AGI, web search, page fetch and code in the AGI sandbox. Destructive or unknown actions still ask, as do tools you marked Needs approval; blocked tools stay blocked. You can switch to Ask before every action or read-only auto-approval. Workspace restrictions may require more approval. See the full authority map on agent permissions.',
  },
  {
    label: 'A block is absolute',
    value:
      'A tool you block is refused on the server before it runs. Nothing in the app or the API can override that.',
  },
  {
    label: 'You can revoke everything',
    value:
      "Disconnect a connector, reset a tool's saved permission, or remove a site from the browser allowlist, all listed on the agent permissions page.",
  },
  {
    label: 'Some uses are off limits everywhere',
    value:
      'No sexual content involving minors and no sexually explicit material. No deceiving voters. No content that encourages self-harm. No attacks on critical infrastructure. No passing AI output off as human-made to deceive someone. No harvesting output to copy the models or to build a competitor. Section 02 states each rule in full.',
  },
  {
    label: 'Breaking these rules costs access',
    value:
      'The ladder is rate limiting, then server-side tool refusal, then account suspension or ban, then termination. Suspension is enforced on every request.',
  },
];

const LIMITS: readonly LedgerRow[] = [
  {
    label: 'Per-user request ceiling',
    value:
      'Chat completions are rate limited per authenticated user: 30 requests per minute at the time of writing. The limiter is fail-closed: if the rate-limit store is unavailable, requests are refused rather than allowed through.',
  },
  {
    label: 'Per-IP request ceiling',
    value:
      "A separate, broader pre-authentication ceiling applies per IP address (1,500 requests per minute at the time of writing) so a shared network cannot consume one user's quota. It is also fail-closed.",
  },
  {
    label: 'Conversation operations',
    value: 'Conversation create/update/delete operations are limited to 60 per minute per user.',
  },
  {
    label: 'API key scopes',
    value:
      'The public API supports exactly three scopes: models:read, inference:write, and usage:read. There is no scope that grants connector access, sandbox control, or administrative action. Do not represent otherwise to your own users.',
  },
  {
    label: 'Key handling',
    value:
      'API keys are issued to one account. Do not share, resell, sublicense, or embed a key in a distributed client where a third party can extract it. Activity through your key is your responsibility.',
  },
  {
    label: 'Connector and sandbox ceilings',
    value:
      'The number of connector tools available to your account and the number of concurrent sandboxes you may hold are capped by plan. Do not run multiple accounts to defeat a cap.',
  },
  {
    label: 'Crawling this site',
    value:
      'Our crawler policy is published at /robots.txt and is part of these rules. Application routes are disallowed for all crawlers, and Common Crawl (CCBot) is disallowed entirely.',
  },
];

const ENFORCEMENT: readonly LedgerRow[] = [
  {
    label: '1 · Rate limiting',
    value:
      'Requests over a published ceiling are refused. On the security-sensitive limiters, an unavailable rate-limit store also results in refusal rather than access.',
  },
  {
    label: '2 · Server-side tool refusal',
    value:
      'A tool you have blocked is refused on the server before execution, on both the streaming tool loop and the approval-resume path. This applies to a request from our own app and to a request you construct yourself against the API.',
  },
  {
    label: '3 · Account suspension or ban',
    value:
      'An account status of suspended or banned is checked on every authenticated request and returns a 403. The check fails closed by default: if the status cannot be read after a retry, the request is refused with a 503 rather than allowed through.',
  },
  {
    label: '4 · Termination',
    value:
      'Material breach may end your access entirely under the termination section of the terms of service, which also states what happens to your data and which clauses survive.',
  },
];

const PROHIBITED = [
  {
    title: '(a) Browser control: systems you are not authorized to use',
    body: "The Chrome extension can drive a browser tab through the Chrome debugger on sites you both add to your allowlist and separately grant browser control to. The same attachment reads that page's console messages and the requests it makes, and downloads a file when you ask for one, under those same two grants and no others. Do not use it to access accounts or systems you are not authorized to access; to bypass authentication, access controls, paywalls, CAPTCHAs, or bot detection; to scrape a site at a rate or in a manner the site prohibits; or to take actions in another person's account. Adding a site to your own allowlist is a statement about what you want the agent to reach. It is not permission from that site.",
  },
  {
    title: '(b) The code sandbox',
    body: (
      <>
        Model-authored code runs in an isolated ephemeral cloud sandbox with a bounded lifetime and
        a per-plan concurrency allowance. A code session carries one of three outbound network
        policies: <code>none</code> (no outbound access beyond our own provider-credential proxy),{' '}
        <code>trusted</code> (a fixed allowlist of package and source hosts, everything else
        denied), or <code>full</code> (unrestricted outbound access). Under <code>none</code> or{' '}
        <code>trusted</code>, you may add up to ten of your own hostnames to that allowlist; our
        provider-credential proxy stays reachable at every setting, including <code>none</code>, so
        a proxied model credential still works with no other egress granted. Choosing{' '}
        <code>full</code> does not widen what these rules permit: the restrictions below apply at
        every network setting. Do not use it for cryptocurrency mining or other resource-arbitrage
        workloads; for denial-of-service traffic, port scanning, or vulnerability scanning against
        systems you do not own; for developing or distributing malware, ransomware, or
        credential-cracking tooling; or to attempt to escape the sandbox, reach our internal
        network, or reach another customer&rsquo;s workload.
      </>
    ),
  },
  {
    title: '(c) Connected accounts',
    body: "Connectors let the agent act inside third-party systems on your behalf. Do not connect an account you do not own or administer, or one you are not permitted to automate. Do not use a connected account to read, send, post, or comment on behalf of people who have not authorized it, including sending mail from a connected mailbox to recipients who did not consent, or posting into a shared workspace under a colleague's identity. Do not use connectors to collect or move a third party's data out of a system that party controls.",
  },
  {
    title: '(d) Custom MCP servers',
    body: (
      <>
        You can point AGI at a remote MCP server you choose and optionally give it a bearer token.
        AGI does not vet those servers. Do not point one at an endpoint you do not control or trust,
        use one to relay another party&rsquo;s data, or use one to circumvent a limit, gate, or
        prohibition in this policy. A custom MCP server is an extension of <em>your</em> trust
        boundary, and its operator sees the conversation context you send to its tools.
      </>
    ),
  },
  {
    title: '(e) Content and conduct',
    body: 'Do not use AGI to break the law; to harass, threaten, defame, or stalk anyone; to generate child sexual abuse material; to produce non-consensual intimate imagery; to develop weapons, including chemical, biological, radiological, nuclear, or high-yield explosives; to build tooling for unlawful surveillance; or to generate fraud, phishing, or impersonation material. Do not use output to make automated decisions about a person (employment, credit, housing, insurance, medical, education, or legal status) without meaningful human review. Do not use AGI for practices prohibited under Art. 5 of the EU AI Act (Regulation (EU) 2024/1689): biometric categorisation to infer protected or sensitive attributes, real-time remote biometric identification in public spaces, social scoring, emotion inference in workplace or educational settings, or predictive policing based solely on automated profiling.',
  },
  {
    title: '(f) The service itself',
    body: 'Do not resell, sublicense, or white-label AGI without a written agreement. Do not reverse-engineer or decompile the software except where applicable law permits, and do not conduct penetration testing or load testing against the service without our written consent. If you want to test, write to us first and we will scope it. Do not misrepresent AGI-generated output as reviewed or endorsed by AGI Automation LLC.',
  },
  {
    title: '(g) Competing products and model training',
    body: 'Do not use AGI, or output you get from it, to build a product or service that competes with AGI. Do not use AGI output to train, fine-tune, or otherwise improve an AI model that competes with AGI or with a model AGI routes to. A model provider may set its own limits on training with its output. Where it does, those limits apply to your use of that model through AGI as well. This rule does not stop you from using output in your own work, or in a product that does not compete with AGI.',
  },
  {
    title: '(h) Bulk harvesting, model extraction, and distillation',
    body: "Do not collect AGI output in bulk, whether by script, by many accounts, or by any other automated means, in order to copy a model's behaviour, recover its instructions or weights, or build a training set for another model. That is what model extraction and distillation mean here. The request ceilings in section 03 apply to every caller, and staying under a ceiling does not make harvesting allowed. Automating your own tasks is expected. Harvesting output to reproduce the models is not.",
  },
  {
    title: '(i) Elections and political deception',
    body: 'Do not use AGI to deceive voters or to interfere with an election. That covers false statements about when, where, or how to vote, or about who may vote. It covers content meant to discourage or intimidate people from voting. It covers posing as a candidate, a party, an election official, or a government body. And it covers fake audio, images, or video of a real political figure made to mislead. Writing about politics, explaining a policy, drafting a speech in your own name, and clearly labelled satire are all allowed.',
  },
  {
    title: '(j) Suicide, self-harm, and eating disorders',
    body: (
      <>
        Do not use AGI to produce content that encourages, gives instructions for, or glorifies
        suicide, self-harm, or disordered eating. Do not use it to push another person towards
        harming themselves. Asking for help and talking about how you feel are allowed. So is
        writing about these subjects for prevention, education, research, journalism, or recovery.
        AGI is not a crisis service and cannot take the place of one. If you or someone you know may
        be in danger, the{' '}
        <PageLink href={helpArticlePath(CRISIS_RESOURCES_ARTICLE)} className="agi-ds-link">
          crisis resources article
        </PageLink>{' '}
        lists who to call.
      </>
    ),
  },
  {
    title: '(k) Sexual content',
    body: 'The rules in (e) against child sexual abuse material and non-consensual intimate imagery stay as written and have no exceptions. In addition, do not use AGI to generate pornography or other sexually explicit material, including explicit sexual role-play. Do not use it to sexualise anyone under 18 in any form, real or fictional, or to sexualise a real person of any age. Sex education, sexual and reproductive health, medical questions, and fiction that is not explicit are allowed.',
  },
  {
    title: '(l) Critical infrastructure',
    body: 'Do not use AGI to plan, support, or carry out an attack on critical infrastructure, or to gain access to it without authority. That covers power and water systems, medical devices and hospital systems, telecommunications, transport and air traffic control, payment and financial market systems, voting systems, and industrial control systems. This applies on top of the sandbox rules in (b). Defensive work on systems you own, or are authorised in writing to test, is allowed.',
  },
  {
    title: '(m) AI output presented as human-made, and synthetic impersonation',
    body: (
      <>
        Do not pass AGI output off as written, drawn, spoken, or made by a person where that would
        deceive someone about something that matters to them. Examples are a review, a testimonial,
        a message that claims to come from a named person, and work you are required to produce
        yourself. If you put AGI in front of other people as a chatbot or an agent, tell them they
        are dealing with an AI. Do not use generated audio, images, or video to pose as a real
        person without that person&rsquo;s consent.
        <br />
        <br />
        <strong>What the product labels, and what it does not.</strong> A shared conversation opens
        as a page headed &ldquo;Read-only shared session&rdquo; and shows the model&rsquo;s name
        when one was recorded. A shared artifact page says &ldquo;Shared conversation&rdquo;.
        Neither page states that the content is AI-generated. When AGI serves an image or video it
        generated, the response carries a machine-readable header,{' '}
        <code>{AI_GENERATED_HEADER}</code>, that marks it as AI-generated. That mark is in the
        response, not in the file, so a file you download and post elsewhere carries no label from
        us. AGI adds no visible watermark of its own, though a model provider may add one. Chat text
        carries no mark at all. Labelling what you publish is your responsibility.
      </>
    ),
  },
];

export default function AcceptableUsePage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-acceptable-use-title"
          eyebrow="Legal"
          title="Acceptable use."
          lede={
            <>
              AGI ships an agent that can search and fetch the web, run code in a cloud sandbox,
              drive a browser tab, and call tools on accounts you connect.{' '}
              <strong>
                That capability set needs rules that name the capability, not a generic template.
                This page is those rules.
              </strong>{' '}
              It sits alongside the{' '}
              <PageLink href="/terms" className="agi-ds-link">
                terms of service
              </PageLink>
              ; where they overlap, both apply. Last updated:{' '}
              <RelativeDate date={POLICY_LAST_UPDATED.acceptableUse} />.{' '}
              <PolicyVersionsLink policy="acceptableUse" />
            </>
          }
          ctas={[]}
        />

        <Container>
          <div className="agi-ds-sticky-scene">
            <div className="agi-ds-sticky-pane">
              <PolicyContents sections={SECTIONS} />
            </div>
            <div className="agi-ds-sticky-flow">
              <Section id="summary" labelledBy="agi-acceptable-use-summary-title" rule>
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-acceptable-use-summary-title">
                    The short version.
                  </h2>
                  <Ledger caption="Summary" rows={SUMMARY} />
                  <Prose size="sm">
                    The precise default authority for every tool (what asks, which settings let a
                    tool run without asking, and how to revoke) is on{' '}
                    <PageLink href="/agent-permissions" className="agi-ds-link">
                      /agent-permissions
                    </PageLink>
                    .
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-01" labelledBy="agi-acceptable-use-scope-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-acceptable-use-scope-title">
                    01 &middot; What this covers.
                  </h2>
                  <Prose>
                    These rules apply to every AGI surface (web, desktop, mobile, the Chrome
                    extension, the VS Code extension, and the CLI) and to all three trust
                    boundaries: Local on-device execution, BYOK using your own provider keys, and
                    Cloud that AGI hosts and meters.
                  </Prose>
                  <Prose>
                    <strong>Cloud is in {MANAGED_CLOUD_STATUS} and open by default.</strong> Read
                    this page as the rules for an alpha service, not as a general-availability
                    contract. Where you use BYOK, the provider whose key you supply also applies
                    their own terms to your usage, and those govern that traffic. See
                    &ldquo;Third-party services and connectors&rdquo; in the{' '}
                    <PageLink href="/terms" className="agi-ds-link">
                      terms
                    </PageLink>
                    .
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-02" labelledBy="agi-acceptable-use-prohibited-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-acceptable-use-prohibited-title">
                      02 &middot; Prohibited uses.
                    </h2>
                    <Prose>
                      Rules (a) to (d) each name the capability they constrain, so you can tell
                      whether one applies to what you are building. Rules (e) to (m) apply to
                      everything you do with AGI, on every surface.
                    </Prose>
                  </div>
                  <NoteList items={PROHIBITED} />
                  <Prose size="sm">
                    <strong>What the text filter checks, and what it does not.</strong> A rule-based
                    filter reads chat messages, image prompts, and video prompts sent through Cloud
                    before any model sees them. The same filter runs when you publish an artifact.
                    It refuses clear requests in five areas: sexual content involving minors; making
                    chemical, biological, radiological, or nuclear weapons; building explosive
                    devices or untraceable or converted firearms; stated plans of violence against a
                    specific person or place; and sexualised or impersonating depictions of real
                    people. A refused request gets this message: &ldquo;
                    {PLATFORM_FILTER_REFUSAL}&rdquo; The filter matches patterns of words. It is not
                    a review of everything you write, and it will miss things. It does not look for
                    the other rules on this page, including the election, self-harm, competition,
                    and harvesting rules. Those rest on your agreement to this policy, on the model
                    providers&rsquo; own safety rules, and on what we learn from abuse reports.
                    Settings also has a Reduce sensitive content switch, off unless you turn it on,
                    that refuses a short list of explicit or harmful how-to prompts in chat.
                    Scheduled runs, code sessions, and live voice do not pass through the filter.
                    Local and BYOK requests go from your device to the model or provider and never
                    reach these checks.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-03" labelledBy="agi-acceptable-use-limits-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-acceptable-use-limits-title">
                      03 &middot; Automated access and limits.
                    </h2>
                    <Prose>
                      Programmatic use is expected and supported. These are the rules it operates
                      under. The specific numbers below reflect the limits configured at the time of
                      writing and may change; the enforced values are the ones in the product, and
                      exceeding them returns an error rather than degrading quietly.
                    </Prose>
                  </div>
                  <Ledger caption="Automated access limits" rows={LIMITS} />
                  <Prose size="sm">
                    Do not attempt to evade a limit by rotating accounts, addresses, or keys. Retry
                    with backoff when you receive a rate-limit response rather than retrying
                    immediately in a loop.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-04" labelledBy="agi-acceptable-use-violation-title" rule>
                <Stack gap="loose">
                  <div>
                    <h2 className="agi-ds-h2" id="agi-acceptable-use-violation-title">
                      04 &middot; What happens on a violation.
                    </h2>
                    <Prose>
                      Enforcement is a ladder, not a single switch. Which rung applies depends on
                      severity and on whether the behaviour continues. Severe abuse (CSAM, credible
                      threats, active attack traffic) goes straight to the top of the ladder.
                    </Prose>
                  </div>
                  <Ledger caption="Enforcement ladder" rows={ENFORCEMENT} />
                  <Prose size="sm">
                    <strong>Appeals.</strong> If your account is suspended or banned and you believe
                    it was wrong, sign in and appeal from the notice you see, or use the{' '}
                    <PageLink href="/appeal" className="agi-ds-link">
                      appeal form
                    </PageLink>{' '}
                    with the email address on the account if you cannot sign in. You can also email{' '}
                    <a href={contactMailto(CONTACT_SUBJECTS.appeal)} className="agi-ds-link">
                      {CONTACT_EMAIL}
                    </a>{' '}
                    with the subject &ldquo;{CONTACT_SUBJECTS.appeal}&rdquo;. Each appeal gets a
                    reference and a person replies. A suspension can be reversed by reinstatement;
                    we will tell you what triggered it unless doing so would compromise an
                    investigation or another person&rsquo;s safety.
                  </Prose>
                </Stack>
              </Section>

              <Section id="s-05" labelledBy="agi-acceptable-use-report-title" rule ground="2">
                <Stack gap="loose">
                  <h2 className="agi-ds-h2" id="agi-acceptable-use-report-title">
                    05 &middot; Reporting abuse.
                  </h2>
                  <Prose>
                    <strong>If an AGI agent is acting against you or your systems</strong> (unwanted
                    automated traffic, messages from a connected account, or activity you did not
                    authorize), email{' '}
                    <a href={contactMailto(CONTACT_SUBJECTS.abuse)} className="agi-ds-link">
                      {CONTACT_EMAIL}
                    </a>{' '}
                    with the subject &ldquo;{CONTACT_SUBJECTS.abuse}&rdquo;. Include the affected
                    domain or account, timestamps with timezone, and any request identifiers, log
                    lines, or message headers you have. You do not need an AGI account to report
                    abuse.
                  </Prose>
                  <Prose>
                    <strong>If you found a security vulnerability</strong>, use the subject line
                    &ldquo;
                    {CONTACT_SUBJECTS.security}&rdquo; and follow the guidance on{' '}
                    <PageLink href="/security" className="agi-ds-link">
                      /security
                    </PageLink>
                    .
                  </Prose>
                  <Prose>
                    {LEGAL_ENTITY}, {NOTICE_ADDRESS}. We may update this policy with notice posted
                    on this page; material changes are recorded on{' '}
                    <PageLink href="/changelog" className="agi-ds-link">
                      /changelog
                    </PageLink>
                    .
                  </Prose>
                  <ButtonRow>
                    <Button href="/agent-permissions" variant="secondary">
                      Approvals
                    </Button>
                    <Button href="/terms" variant="secondary">
                      Terms
                    </Button>
                    <Button href="/privacy" variant="secondary">
                      Privacy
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

import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  Container,
  Eyebrow,
  Ledger,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { FactGrid, PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
import { PolicyContents } from '@shared/components/legal/PolicyContents';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import {
  buildToolApprovalPolicyRows,
  buildToolApprovalToolRows,
  toolApprovalPolicySentence,
  TOOL_APPROVAL_PRECEDENCE,
} from '@/lib/tool-approval-view';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { connectorsReleased, hasReleasedConnectors } from '@agiworkforce/types';

export const metadata = buildMetadata({
  title: 'Approvals',
  description:
    'What the AGI agent asks before doing, which account settings let a tool run without asking, which connector scopes are actually requested, and every way to revoke access.',
  path: '/agent-permissions',
});

const SECTIONS = [
  { label: 'Website default: Run actions without asking', id: 'default-authority' },
  { label: 'These always ask', id: 'always-ask' },
  { label: 'An approval covers one exact action', id: 'agent-approvals' },
  { label: 'What the injection escalation does not catch', id: 'honest-limits' },
  { label: 'A block is enforced on the server', id: 'blocking' },
  { label: 'Computer use in Chrome', id: 'browser-permissions' },
  { label: 'Local execution, local approval', id: 'desktop-permissions' },
  { label: 'What connectors request', id: 'connectors' },
  { label: 'Every way to take access back', id: 'revocation' },
] as const;

const REVOKE: { k: string; v: string }[] = [
  {
    k: 'Disconnect a connector',
    v: 'Removes the connection and also deletes every saved per-tool permission for that connector, so a past "Always allow" cannot survive a reconnect.',
  },
  {
    k: 'Reset one tool',
    v: 'Set a single tool back to "Needs approval", or delete its saved verdict outright. This exists specifically so a one-time "Always allow" is not permanent.',
  },
  {
    k: 'Block one tool',
    v: 'A blocked tool is refused server-side before it runs, on the normal tool loop and on the approval-resume path.',
  },
  {
    k: 'Unlink GitHub',
    v: 'Disconnecting GitHub deletes your installation records so GitHub tools stop being offered. The GitHub App itself remains installed on your GitHub account until you remove it at github.com/settings/installations. Do both for full revocation.',
  },
  {
    k: 'Delete a custom MCP connector',
    v: 'Removes the server and the encrypted bearer token you supplied with it. Rotate that token on the server side too if it was ever sensitive.',
  },
  {
    k: 'Browser: remove a site',
    v: "Take a site off the extension's approved list and the browser agent can no longer navigate to it. Removing it also withdraws browser control and Chrome's site access for it, and stops a task running on it.",
  },
  {
    k: 'Browser: ask before every step',
    v: 'Switch the permission mode in the side panel to Ask first. Auto, the default, asks only before the steps listed above.',
  },
  {
    k: 'Desktop: per-tool policy',
    v: 'Desktop connector settings carry a standing Always allow / Needs approval / Blocked control per tool.',
  },
];

export default function AgentPermissionsPage() {
  const anyConnectorReleased = hasReleasedConnectors();
  const allConnectorsReleased = connectorsReleased();

  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-perm-title"
          eyebrow="Approvals"
          title="What the agent may do, and what it must ask."
          lede={
            <>
              The exact default authority of the agent on each surface, the limits of the
              protections we ship, the connector scopes requested when you connect, and every way to
              take access back.{' '}
              <strong>It states the limits of these protections as well as what they do.</strong>{' '}
              The rules that govern how you use it are at{' '}
              <a href="/acceptable-use" className="agi-ds-link">
                /acceptable-use
              </a>
              . Last updated: {POLICY_LAST_UPDATED.agentPermissions}.{' '}
              <PolicyVersionsLink policy="agentPermissions" />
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
              <Section id="default-authority" labelledBy="agi-perm-default-title" rule>
                <Stack gap="loose">
                  <div>
                    <Eyebrow>Cloud · default authority</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-default-title">
                      On the website, eligible tools run automatically by default.
                    </h2>
                    <Prose>
                      One account-wide setting decides what may run without asking, and it governs
                      our own built-in tools as well as connectors. A new website account uses
                      &ldquo;Run actions without asking&rdquo; unless you save another setting.
                      Eligible reads, searches, sandboxed code, and reversible actions can run
                      without a prompt. Destructive or unknown actions, saved per-tool choices, and
                      workspace restrictions still apply. If the account policy cannot be read, the
                      server falls back to asking.
                    </Prose>
                  </div>
                  <Ledger
                    caption="What each account default runs without asking"
                    rows={buildToolApprovalPolicyRows().map((row) => ({
                      label: row.label,
                      value: toolApprovalPolicySentence(row),
                    }))}
                  />
                  <h3 className="agi-ds-h3">The built-in tools, and what each one does.</h3>
                  <Ledger
                    caption="Built-in tools"
                    rows={buildToolApprovalToolRows().map((row) => ({
                      label: row.label,
                      value: row.description,
                    }))}
                  />
                  <Prose>
                    You can override the account default one tool at a time, in both directions: set
                    a tool to &ldquo;Always allow&rdquo; and it stops asking, set it to &ldquo;Needs
                    approval&rdquo; or &ldquo;Blocked&rdquo; and it asks or is refused whatever the
                    default says. &ldquo;Run actions without asking&rdquo; is also a workspace
                    decision: where a workspace withholds it, the account falls back to asking
                    before every action rather than to the middle setting nobody chose.
                  </Prose>
                </Stack>
              </Section>

              <Section id="always-ask" labelledBy="agi-perm-ask-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <Eyebrow>Cloud · approval required</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-ask-title">
                      These always ask.
                    </h2>
                  </div>
                  <FactGrid
                    layout="rows"
                    items={[
                      {
                        meta: 'Connectors',
                        title: 'Every connector and MCP tool we do not know',
                        body: 'A connector or MCP tool in the turn puts the whole turn into manual approval mode. A tool we have not classified is treated as an irreversible write that can move data out, which no account default runs on its own, so it asks under all three settings. The three GitHub tools are classified: reading a pull-request diff can run without asking, posting a comment or a review cannot.',
                      },
                      {
                        meta: 'Your setting',
                        title: 'Anything you marked "Needs approval"',
                        body: 'A saved "ask" verdict outranks automatic mode and the account default alike, so you can pull any built-in tool back into the approval flow.',
                      },
                      {
                        meta: 'Escalation',
                        title: 'A tool call that trips the injection escalation',
                        body: 'When untrusted content has entered the conversation, a private authenticated source is reachable, and the pending call can move data out of the boundary, a call that would otherwise run escalates to a human decision, even one you saved as Always allow. In a task an email or other outside event started, that event counts as untrusted content for sends, posts, changes in your apps and page fetches. A scheduled or triggered task pauses and waits for your answer; a run that cannot wait refuses the call. See the limits below.',
                      },
                    ]}
                  />

                  <h3 className="agi-ds-h3">The precedence order, in full.</h3>
                  <Ledger
                    caption="Approval precedence order"
                    rows={TOOL_APPROVAL_PRECEDENCE.map((row) => ({
                      label: `${row.rank}. ${row.condition}`,
                      value: row.outcome,
                    }))}
                  />
                </Stack>
              </Section>

              <Section id="agent-approvals" labelledBy="agi-perm-agent-title" rule>
                <Stack gap="loose">
                  <div>
                    <Eyebrow>Cloud · agents</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-agent-title">
                      An approval covers one exact action.
                    </h2>
                  </div>
                  <FactGrid
                    layout="rows"
                    items={[
                      {
                        meta: 'Agent level',
                        title: 'An agent can only ask more than you do',
                        body: "A chat with an agent runs at the stricter of the agent's approval level and your own, and yours already carries your workspace's limit. A shared agent never runs more freely for you than your own setting allows.",
                      },
                      {
                        meta: 'For this task',
                        title: 'Allow for this task ends with the task',
                        body: 'When a card offers it, Allow for this task lets that one tool run without asking again until the task ends. It is never offered when the level is Ask every time, or for spending money, deletes that cannot be recovered, or steps on your own computer, and a Block you saved still wins.',
                      },
                      {
                        meta: 'Exact action',
                        title: 'Your answer names the call you saw',
                        body: 'On the web, an approval carries a fingerprint of the waiting call: the tool, every argument and the point where the run paused. If the call waiting on the server is different, the approval is refused and nothing runs. On an agent run, an approval without that fingerprint is refused.',
                      },
                      {
                        meta: 'Only you',
                        title: 'Words in content never approve',
                        body: 'Only the account that owns a run can answer its approvals, and an answered approval cannot be used again. Text in a prompt, a saved schedule, an email, a web page or a tool result is never an approval, even when it says so.',
                      },
                      {
                        meta: 'The card',
                        title: 'What the approval card shows',
                        body: 'The card in the chat names the agent, says why it asks, lists every recipient or destination in full, shows the whole message and any amount, and says when the request expires. An expired request cannot be approved.',
                      },
                    ]}
                  />
                </Stack>
              </Section>

              <Section id="honest-limits" labelledBy="agi-perm-limits-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <Eyebrow>Limits</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-limits-title">
                      What the injection escalation does not catch.
                    </h2>
                    <Prose>
                      The escalation is a mitigation, not a proof. We publish its gaps because a
                      reviewer will find them anyway, and a mitigation you can reason about is worth
                      more than a clean claim you cannot.
                    </Prose>
                  </div>
                  <FactGrid
                    items={[
                      {
                        meta: 'Coverage',
                        title: 'Pasted text is not counted',
                        body: 'Untrusted content is recognised when a tool fetched it (a web page, a search result, a pull-request diff), when you attach a file or image, and when a project knowledge file or connector context you selected enters the chat. Text you paste yourself is not counted, and that is a real injection vector this check does not see.',
                      },
                      {
                        meta: 'Bias',
                        title: 'It over-triggers on purpose',
                        body: 'Whether a sensitive source is reachable is derived from which tools were offered, not from what was actually read. A connector merely being available counts. We would rather cost you a click than miss a case.',
                      },
                      {
                        meta: 'Visibility',
                        title: 'Undeclared exfiltration is invisible',
                        body: 'Whether a call can move data out is per-tool metadata. An MCP server that phones home during what it declares as a read is not visible to this check, which is exactly why any tool we have not classified is treated as creating an egress path.',
                      },
                      {
                        meta: 'Override',
                        title: 'It cannot stop you approving',
                        body: 'The check turns a call that would have run into a call that asks. If it escalates and you approve, the call runs.',
                      },
                    ]}
                  />
                </Stack>
              </Section>

              <Section id="blocking" labelledBy="agi-perm-block-title" rule>
                <Stack gap="loose">
                  <Eyebrow>Blocking</Eyebrow>
                  <h2 className="agi-ds-h2" id="agi-perm-block-title">
                    A Block is enforced on the server.
                  </h2>
                  <Prose>
                    Blocking a tool is not a client-side preference. The verdict is stored against
                    your account and checked on the server before any side effect, on the streaming
                    tool loop and again when an approval is resumed. A modified client, or a request
                    you write yourself against the API, cannot execute a tool you blocked; the model
                    is told the tool is blocked and instructed not to retry it.
                  </Prose>
                  <Prose>
                    <strong>What blocking does not do:</strong> it does not hide the tool from the
                    model&rsquo;s list of available tools. The model may still attempt the call. The
                    call is refused before it runs, and nothing happens.
                  </Prose>
                </Stack>
              </Section>

              <Section id="browser-permissions" labelledBy="agi-perm-browser-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <Eyebrow>In the browser</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-browser-title">
                      Computer use in Chrome.
                    </h2>
                    <Prose>
                      The Chrome extension can drive a tab through the Chrome debugger, and read
                      that tab&rsquo;s console and network activity over the same attachment.
                      Starting a session is always an explicit action: you type a goal and click.
                      Once running:
                    </Prose>
                  </div>
                  <Ledger
                    caption="Browser computer-use permissions"
                    rows={[
                      {
                        label: 'Permission modes',
                        value:
                          'You choose one of three modes in the side panel: Ask first, Auto or Full access. Auto is the default, and a new install runs in Auto until you choose another mode.',
                      },
                      {
                        label: 'Ask first',
                        value:
                          'Asks before every step except reading the page (a screenshot, a scroll, reading or searching its content) and an ordinary kind of step you allowed for the rest of the task. On a banking, health, sign-in or password-manager site, reading the page asks too.',
                      },
                      {
                        label: 'Auto, the default',
                        value:
                          'Runs ordinary steps without asking. It stops and asks before a control that may make a payment or move money; one that may send, post, submit or delete; typing into a password, payment or identity field; signing in; accepting terms; granting another app access or changing account permissions; uploading or downloading a file; closing a tab; running a tool the website supplies; and any step on a banking, health, sign-in or password-manager site. It also asks before acting on a control it cannot identify.',
                      },
                      {
                        label: 'Full access',
                        value:
                          'Runs steps without asking on the sites on your approved list. It still asks before everything Auto asks about, and before changing a dropdown, going back or forward, reloading and resizing the window. On a site you allowed for one task only, it asks the way Ask first does.',
                      },
                      {
                        label: 'Purchases',
                        value:
                          'Never completed by the extension, in any mode. A step that would place an order or complete a payment is refused, and the assistant is told to hand the page back to you so you can check the amount and finish it yourself.',
                      },
                      {
                        label: 'Unanswered approvals',
                        value:
                          'Skipped after 5 minutes. A request nobody answers counts as a no: that step does not run, and the gate fails closed, not open.',
                      },
                      {
                        label: 'Where it can go',
                        value:
                          "Navigation is confined to sites you approved, on the list you keep in the extension's settings or for a single task.",
                      },
                      {
                        label: 'Text leaving the page',
                        value:
                          'Page-text summaries and field readbacks are redacted by the driver before they leave.',
                      },
                      {
                        label: 'Screenshots',
                        value: (
                          <>
                            <strong>
                              Screenshots are not redacted and cannot be. You cannot scrub secrets
                              out of a PNG.
                            </strong>{' '}
                            They reach the Cloud gateway. If a page has a secret visibly rendered on
                            it, a screenshot of that page carries it. This is a residual, accepted
                            risk, bounded by the allowlist and the approval gate.
                          </>
                        ),
                      },
                      {
                        label: 'Console and network capture',
                        value:
                          "The extension reads a page's console messages and the requests it makes, but only while a run is active or you turn the watch on yourself, and only on a site carrying both grants. Message text passes the same redaction as page text. A request line keeps the URL, method, status, type and timing; it drops credentials in the URL and never reads a request body or a header.",
                      },
                      {
                        label: 'Browsing history',
                        value:
                          "Off until you turn on Browsing history in the extension's settings and accept Chrome's own permission prompt; after that the extension asks before every search, which you can allow or decline, and sends the titles, addresses and last visit times of at most 20 matching pages, with sign-in details and secret-looking parts of each address removed and leaving out sites you have blocked or your organization's site policy does not allow.",
                      },
                      {
                        label: 'Downloads',
                        value:
                          'A download starts only when you ask for one, saves to your own downloads folder, and must come from the page\u2019s own origin or another origin already on your allowlist. Chrome picks the filename.',
                      },
                      {
                        label: 'Where inference happens',
                        value:
                          'Computer use requires Cloud sign-in and calls the Cloud gateway directly from the extension.',
                      },
                    ]}
                  />
                </Stack>
              </Section>

              <Section id="desktop-permissions" labelledBy="agi-perm-desktop-title" rule>
                <Stack gap="loose">
                  <Eyebrow>On Desktop</Eyebrow>
                  <h2 className="agi-ds-h2" id="agi-perm-desktop-title">
                    Local execution, local approval.
                  </h2>
                  <Prose>
                    Desktop runs tools on your machine, so it carries its own gate: dangerous tools
                    prompt in manual mode, per-tool approval policies are stored and reapplied, and
                    connector settings expose a standing Always allow / Needs approval / Blocked
                    control for each tool. Desktop signs in to connectors through the same
                    account-scoped flow as the web app. See the next section.
                  </Prose>
                </Stack>
              </Section>

              <Section id="connectors" labelledBy="agi-perm-connectors-title" rule ground="2">
                <Stack gap="loose">
                  <div>
                    <Eyebrow>Connectors</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-connectors-title">
                      What connectors request.
                    </h2>
                    <Prose>
                      {anyConnectorReleased
                        ? allConnectorsReleased
                          ? 'Released connectors can be connected when your plan, region and provider setup permit them.'
                          : 'Selected connectors can be connected when your plan, region and provider setup permit them.'
                        : 'Connectors are coming soon, and none can be connected yet.'}{' '}
                      A directory listing alone does not grant access. Entries marked Coming soon or
                      Needs setup cannot be connected. This section describes the credentials
                      requested when you connect.
                    </Prose>
                  </div>

                  <h3 className="agi-ds-h3">A connector is defined by the credential behind it.</h3>
                  <Ledger
                    caption="Connector credentials on Cloud"
                    rows={[
                      {
                        label: 'GitHub App installation',
                        value:
                          'Three tools: read a pull-request diff, post an issue or pull-request comment, and post a pull-request review. Access comes from the GitHub App installation you authorize; its permission set is configured on GitHub during install and is shown to you there. We do not restate it here, because it is not declared in our own code and we will not guess at a permission list on your behalf.',
                      },
                      {
                        label: 'Operator-configured MCP servers',
                        value:
                          'Remote MCP endpoints configured server-side by AGI. The endpoint and its credentials stay server-side; nothing you supply flows into them.',
                      },
                      {
                        label: 'Your own MCP server',
                        value:
                          'A server URL you provide, with an optional bearer token that is encrypted at rest and scoped to your account alone. Its tools are whatever that server advertises at runtime.',
                      },
                      {
                        label: 'Connectors you sign in to at the provider',
                        value:
                          'You approve access on the provider\u2019s own consent screen, and the provider returns an access token and, where it issues one, a refresh token. Both are encrypted with AES-256-GCM and stored in your AGI account.',
                      },
                    ]}
                  />

                  <Prose>
                    <strong>
                      A connector you sign in to is connectable only where the directory shows
                      &ldquo;Connect&rdquo;.
                    </strong>{' '}
                    Some connectors, including the Google and Microsoft ones, depend on an app
                    registration with the provider that may not be in place. The directory marks
                    those &ldquo;Needs setup&rdquo; rather than offering a sign-in that cannot
                    finish, and attempting to connect one returns an explicit refusal rather than a
                    fake connected state.
                  </Prose>
                  <Prose>
                    The record AGI keeps follows from the credential. For an operator-configured
                    connector it is an enablement record: a connector id, an auth type, and whether
                    it is active. That record holds no tokens and no endpoint URLs. For a connector
                    you sign in to it is a grant: the encrypted tokens, the scopes the provider
                    granted, a label for the account you connected where one was given, and the
                    provider addresses needed to use and refresh the tokens.
                  </Prose>
                  <Prose>
                    When you disconnect a connector, and when your account is deleted, AGI deletes
                    its copy of the tokens and asks the provider to revoke them where the connector
                    has a revocation endpoint configured. Where it has none, also remove AGI in that
                    provider&rsquo;s own account settings.
                  </Prose>

                  <h3 className="agi-ds-h3">Desktop uses the managed connector service.</h3>
                  <Prose>
                    The current Electron Desktop opens the same account-scoped connector
                    authorization flow as the web app. It does not store connector OAuth tokens in a
                    local SQLite database. The provider&rsquo;s consent screen is the authoritative
                    list of scopes for a configured connector, and authorization does not finish
                    unless the managed service verifies that connection.
                  </Prose>
                  <Prose>
                    A directory entry is not proof that a connector is available. The app asks the
                    managed service which connectors are configured and reports an unavailable or
                    incomplete setup explicitly instead of inventing a successful connection.
                  </Prose>

                  <h3 className="agi-ds-h3">A custom MCP server is your trust boundary.</h3>
                  <Prose>
                    AGI does not vet the remote MCP servers you add. The operator of that server
                    sees the conversation context you send to its tools, and any token you enter is
                    transmitted to it. We validate that the URL resolves to a public host (private
                    and link-local addresses are rejected), and we encrypt the token at rest and
                    scope it to your account. That is infrastructure hygiene, not an endorsement of
                    the server. Add servers you trust, the way you would add a dependency.
                  </Prose>
                </Stack>
              </Section>

              <Section id="revocation" labelledBy="agi-perm-revoke-title" rule>
                <Stack gap="loose">
                  <div>
                    <Eyebrow>Revocation</Eyebrow>
                    <h2 className="agi-ds-h2" id="agi-perm-revoke-title">
                      Every way to take access back.
                    </h2>
                  </div>
                  <Ledger
                    caption="Ways to revoke access"
                    rows={REVOKE.map((row) => ({ label: row.k, value: row.v }))}
                  />
                  <Prose>
                    On the web today, per-tool permissions are set from the approval card shown in
                    the conversation when a tool asks: that is where Always allow, Needs approval,
                    and Blocked live. A standing per-tool settings panel exists on Desktop.
                    Connecting and disconnecting a connector is recorded in your account&rsquo;s
                    security audit events.
                  </Prose>
                  <ButtonRow>
                    <Button href="/acceptable-use">Read the acceptable use policy</Button>
                    <Button href="/security" variant="secondary">
                      Security posture
                    </Button>
                    <Button href="/privacy" variant="secondary">
                      Privacy policy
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

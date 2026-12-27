import Link from 'next/link';
import { toolApprovalReasonText } from '@agiworkforce/cloud-contracts';
import { englishResources } from '@agiworkforce/i18n/en';
import {
  CONNECTORS_COMING_SOON_LABEL,
  PRODUCT_NAMES,
  TOOL_APPROVAL_ACTION_LABELS,
  TOOL_APPROVAL_HIGH_RISK_NOTICE,
  connectorsAvailabilityNote,
  hasReleasedConnectors,
} from '@agiworkforce/types';
import { isDeviceStepTool } from '@agiworkforce/local-runtime-contract';
import { resolveToolCallGate } from '@/app/api/llm/v1/chat/completions/lib/tool-call-gate';
import { SitePage } from '@/features/site/components/SitePage';
import { Tools } from '@/features/site/features/Tools';
import type { GateCase } from '@/features/site/features/ToolDesk';
import { buildMetadata } from '@/lib/seo/metadata';
import { CLI_AVAILABILITY_NOTE, SURFACE_STATUS } from '@/lib/surface-status';
import { buildToolApprovalPolicyRows, buildToolApprovalToolRows } from '@/lib/tool-approval-view';
import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY,
  toolApprovalPolicyOption,
} from '@shared/types/toolApprovalPolicy';

export const metadata = buildMetadata({
  title: 'AI tool permissions: what runs and what asks',
  description:
    'What the assistant may do without asking, what always needs your approval, and how to change it for each tool and connected app.',
  path: '/features/tools',
});

const { writeInstead } = englishResources.chat.question;

const IDS = {
  hero: 'agi-features-tools-title',
  gate: 'agi-features-tools-gate-title',
  standing: 'agi-features-tools-standing-title',
  saved: 'agi-features-tools-saved-title',
  close: 'agi-features-tools-close-title',
} as const;

const CONNECTORS_STATUS_LABEL = hasReleasedConnectors()
  ? ''
  : `Connectors: ${CONNECTORS_COMING_SOON_LABEL.toLowerCase()}`;
const CONNECTORS_AVAILABILITY = connectorsAvailabilityNote();
const CONNECTORS_NOTE = CONNECTORS_AVAILABILITY ? ` ${CONNECTORS_AVAILABILITY}` : '';
const CLI_NOTE = CLI_AVAILABILITY_NOTE ? ` ${CLI_AVAILABILITY_NOTE}` : '';

const ACCOUNT_DEFAULT = toolApprovalPolicyOption(WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY);
const WITHHELD_FALLBACK = toolApprovalPolicyOption(DEFAULT_TOOL_APPROVAL_POLICY);
const POLICY_ROWS = buildToolApprovalPolicyRows();
const RUNS_UNDER_ACCOUNT_DEFAULT =
  buildToolApprovalPolicyRows().find((row) => row.isDefault)?.runsWithoutAsking ?? [];
// A paired computer or browser settles its own steps, so the account setting does not cover them.
const BUILT_IN_TOOLS = buildToolApprovalToolRows()
  .filter((tool) => !isDeviceStepTool(tool.name) && !tool.name.startsWith('browser_'))
  .map((tool) => ({ label: tool.label, runsUnder: tool.runsWithoutAsking }));

const { allow, allowForChat, alwaysAllow, ask, deny } = TOOL_APPROVAL_ACTION_LABELS;

const RULE_FOR_REASON: Partial<Record<ReturnType<typeof resolveToolCallGate>['reason'], string>> = {
  blocked_by_user_permission: 'deny',
  always_allow: 'always',
  user_requires_approval: 'ask',
  account_default_read_only: 'account',
  manual_approval_mode: 'unknown',
  lethal_trifecta: 'escalation',
};

const EXAMPLE_CALLS = [
  { id: 'search', label: 'A web search', tool: 'web_search' },
  { id: 'unknown', label: 'A connector tool nobody has classified', tool: 'mcp__example__run' },
  {
    id: 'denied',
    label: `A connector tool you set to ${deny}`,
    tool: 'mcp__example__run',
    saved: 'deny',
  },
  {
    id: 'always',
    label: `A connector tool saved as ${alwaysAllow}`,
    tool: 'mcp__example__run',
    saved: 'allow',
  },
  {
    id: 'escalated',
    label: 'The same tool, with an untrusted page in the chat',
    tool: 'mcp__example__run',
    saved: 'allow',
    exposed: true,
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  tool: string;
  saved?: 'allow' | 'ask' | 'deny';
  exposed?: boolean;
}>;

const GATE_CASES: readonly GateCase[] = EXAMPLE_CALLS.map((call) => {
  const exposed = 'exposed' in call;
  const gate = resolveToolCallGate(
    {
      qualifiedName: call.tool,
      savedLevel: 'saved' in call ? call.saved : undefined,
      batchIntroducesUntrustedContent: false,
    },
    {
      approvalMode: 'manual',
      toolApprovalPolicy: WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY,
      unattended: false,
      deviceHostPresent: false,
      cloudHostPresent: false,
      untrustedContentInContext: exposed,
      sensitiveSourceAvailable: exposed,
    },
  );
  return {
    id: call.id,
    label: call.label,
    stopsAt: RULE_FOR_REASON[gate.reason] ?? '',
    verdict: gate.verdict,
  };
});

export default function FeaturesToolsPage() {
  return (
    <SitePage>
      <Tools
        ids={IDS}
        status={CONNECTORS_STATUS_LABEL || undefined}
        title="Decide what AI tools may do on their own"
        lead={
          <>
            On the website the default is {ACCOUNT_DEFAULT.label}. {ACCOUNT_DEFAULT.hint} You can
            change it for one tool or for all of them.
          </>
        }
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The request is an example.`}
        actions={[
          { href: '/agent-permissions', label: 'Read the permission reference' },
          { href: '/connectors/mcp-directory', label: 'Browse the MCP directory' },
        ]}
        policies={POLICY_ROWS.map((row) => ({
          id: row.policy,
          label: row.label,
          hint: row.summary,
          isDefault: row.isDefault,
        }))}
        tools={BUILT_IN_TOOLS}
        gate={{
          title: 'A tool call gets past all of this before it runs.',
          body: (
            <>
              Under {ACCOUNT_DEFAULT.label}, reads, searches and changes inside AGI run on their
              own. Sends, changes in connected apps, unknown tools, spending money and deletes that
              cannot be undone ask.
              {CONNECTORS_NOTE}
            </>
          ),
          ask: 'Send one through',
          list: 'Tool approval gate order',
          cases: GATE_CASES,
          rules: [
            {
              id: 'deny',
              label: deny,
              body: `A connector tool you set to ${deny} is refused first, before any other rule is read.`,
            },
            {
              id: 'always',
              label: alwaysAllow,
              body: `A connector tool saved as ${alwaysAllow} runs, unless the escalation below trips, and then it asks.`,
            },
            {
              id: 'ask',
              label: ask,
              body: `A connector tool saved as ${ask} asks every time, whatever the account default says.`,
            },
            {
              id: 'account',
              label: 'Account default',
              body: `A new account uses ${ACCOUNT_DEFAULT.label}. ${ACCOUNT_DEFAULT.hint} Where a workspace withholds it, the account falls back to ${WITHHELD_FALLBACK.label}.`,
            },
            {
              id: 'unknown',
              label: 'Unknown tools',
              body: 'A connector or MCP tool AGI has not classified is treated as an irreversible write that can send data out. It asks under every account default until you allow it for the conversation or always, and one whose name reads as spending money or whose server marks it destructive asks every time.',
            },
            {
              id: 'escalation',
              label: 'Escalation',
              body: 'When untrusted content is in the chat, a private source is in reach and the call can send data out, the call waits for a person even if it would otherwise have run.',
            },
            {
              id: 'local',
              label: 'Local mode',
              body: `Inside Local mode the CLI will only open a stdio MCP server; SSE and Streamable HTTP are network egress and are not offered there.${CLI_NOTE}`,
            },
          ],
        }}
        standing={{
          title: 'When private data could leave, AGI asks every time.',
          reason: toolApprovalReasonText('approval_level'),
          leavesReason: TOOL_APPROVAL_HIGH_RISK_NOTICE,
          deny: { label: deny, result: 'Denied' },
          allow: { label: allow, result: 'Allowed this once' },
          chat: { label: allowForChat, result: 'Allowed for this chat' },
          write: { label: writeInstead, result: 'The question waits. Write your message.' },
          more: 'More answers',
          body: (
            <>
              A question shows what will change, with {deny} and {allow} under it. The other answers
              are behind the three dots. {allowForChat} also answers later calls to the same tool in
              that chat for as long as the page stays open. It is not offered when private data from
              the chat could be sent outside AGI: the question then says so, and an allowance the
              chat already holds does not answer it.
            </>
          ),
          also: (
            <>
              Under {ACCOUNT_DEFAULT.label}, {RUNS_UNDER_ACCOUNT_DEFAULT.length} built-in tools run
              without asking. That list is built from the same table the server reads, and it is
              written out for each setting at{' '}
              <Link href="/agent-permissions" className="s-link">
                the permission reference
              </Link>
              .
            </>
          ),
        }}
        saved={{
          title: 'In the CLI, your saved answers live in a file you can open.',
          note: CLI_AVAILABILITY_NOTE ? <p>{CLI_AVAILABILITY_NOTE}</p> : null,
          list: 'Saved permission rules',
          rows: [
            {
              label: 'File',
              value: (
                <>
                  <code>permissions.toml</code> under <code>~/.agiworkforce</code>, written with
                  owner-only file permissions on macOS and Linux.
                </>
              ),
            },
            {
              label: 'Commands',
              value: (
                <>
                  <code>agi approvals list</code> prints the Allow, Ask and Deny rules; allow, ask,
                  deny, session and remove edit them; export and import carry them to another
                  machine; reset clears them.
                </>
              ),
            },
            {
              label: 'Matching',
              value: (
                <>
                  By whole token, deny checked before allow. A command containing a newline matches
                  no stored rule, so an allow for <code>git status</code> cannot be ridden by a
                  second line.
                </>
              ),
            },
          ],
          more: { href: '/cli', label: 'See the agi CLI' },
        }}
        close={{
          title: 'The gaps are written down too.',
          body: 'The security page sets out where data lives per trust boundary, what is encrypted, what is logged, and which protections stop short, with the gaps named.',
          actions: [
            { href: '/security', label: 'Read the security model' },
            { href: '/download', label: 'Check availability' },
          ],
        }}
      />
    </SitePage>
  );
}

import { buildMetadata } from '@/lib/seo/metadata';
import { BILLING_PLAN_CAPABILITY_LABELS, PRODUCT_NAMES } from '@agiworkforce/types';
import { AgentRunWindow } from '@/features/marketing/components/FeatureScenes';
import { SitePage } from '@/features/site/components/SitePage';
import { Agents } from '@/features/site/features/Agents';
import { CLI_AVAILABILITY_NOTE, surfaceCta } from '@/lib/marketing-constants';

export const metadata = buildMetadata({
  title: 'CLI coding agents: subagents, hooks, approvals',
  description:
    'Define coding agents as markdown files, run subagents in parallel, add hooks and decide what needs approval. How agents work in the agi command line.',
  path: '/features/agents',
});

const CLI_CTA = surfaceCta('cli');
const AGI_WORK = BILLING_PLAN_CAPABILITY_LABELS.agi_work;
const AGI_WORK_NOTE = `In the browser, the agent mode is ${AGI_WORK}.`;

const IDS = {
  hero: 'agi-features-agents-title',
  anatomy: 'agi-features-agents-anatomy-title',
  defaults: 'agi-features-agents-defaults-title',
  containment: 'agi-features-agents-containment-title',
  close: 'agi-features-agents-close-title',
} as const;

const ANATOMY = [
  {
    title: 'The definition is a file',
    body: 'A markdown file with frontmatter: a name, a description of when to use it, an optional model, and the tools it may or may not call. Start a session on one with --agent.',
  },
  {
    title: 'Subagents run beside you',
    body: 'The task tool spawns a subagent on its own thread. It reports as running, completed, failed, or cancelled, and hands back its output with the files it modified.',
  },
  {
    title: 'Hooks on the session lifecycle',
    body: 'Handlers fire on session start, on prompt submit, before and after a tool call, on a permission request, and on stop.',
  },
] as const;

export default function FeaturesAgentsPage() {
  return (
    <SitePage>
      <Agents
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Coding agents' }]}
        title="Coding agents you define in a file"
        lead="In the agi command line, an agent is a markdown file that names the tools it may use. It can run subagents beside you, and it stops to ask when a call needs permission."
        actions={[
          { href: '/cli', label: 'See the agi CLI' },
          { href: '/agent-permissions', label: 'Read the permission model' },
        ]}
        file={{
          label: 'An agent file to try',
          tools: ['read_file', 'edit_file', 'write_file', 'run_command'],
          modes: ['default', 'plan', 'accept-edits'],
        }}
        preview={<AgentRunWindow />}
        anatomy={{
          title: 'An agent is a session you named and narrowed.',
          items: ANATOMY,
          body: (
            <>
              The preview above shows a tool waiting for approval in {PRODUCT_NAMES.chat}. The agent
              files, subagents, hooks and sandbox described below belong to the agi CLI.{' '}
              {CLI_AVAILABILITY_NOTE} {AGI_WORK_NOTE}
            </>
          ),
        }}
        defaults={{
          title: 'The values the code picks when you have not picked one.',
          list: 'Agent defaults',
          rows: [
            {
              label: 'Approval',
              value:
                'The overlay opens with the cursor on Yes, and Enter confirms whatever is highlighted. Esc always answers No, and a prompt left unanswered expires without running the call.',
            },
            {
              label: 'Your answer',
              value:
                'Yes allows one call. Allow Session lasts until you quit. Always allow writes to disk and /permissions reset clears it.',
            },
            {
              label: 'Sandbox',
              value:
                'Command execution asks the OS for a sandbox: Seatbelt on macOS, bubblewrap on Linux. Missing either, the run fails and names the install command, and --no-sandbox is the only way past it.',
            },
            {
              label: 'Network',
              value: 'A sandboxed command has no outbound network unless granted it explicitly.',
            },
            {
              label: 'Subagents',
              value:
                "A subagent inherits the parent's model, permission mode, and tool filters, and a named definition can only narrow that set further.",
            },
          ],
        }}
        containment={{
          title: 'The session will tell you what it is allowed to touch.',
          modes: ['default', 'plan', 'accept edits', 'bypass permissions', 'dont ask'],
          body: (
            <>
              Typing /sandbox prints the permission mode the session is running under, whether
              permissions are being skipped, and every extra workspace root registered for it. The
              permission modes are the five above. Which route a session&rsquo;s tokens travel on is
              a separate boundary, covered on the Local page.
            </>
          ),
          action: { href: '/local', label: 'Read the routing boundary' },
        }}
        close={{
          body: (
            <>
              Agent definitions, parallel subagents, lifecycle hooks, the approval overlay, and the
              OS sandbox are all in the agi CLI source today. {CLI_AVAILABILITY_NOTE}{' '}
              {AGI_WORK_NOTE}
            </>
          ),
          actions: [
            { href: CLI_CTA.href, label: CLI_CTA.label },
            { href: '/agi-work', label: `See ${AGI_WORK}` },
          ],
        }}
      />
    </SitePage>
  );
}

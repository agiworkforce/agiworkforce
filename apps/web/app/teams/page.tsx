import Link from 'next/link';
import { CLI_LOCAL_RUNTIMES } from '@/lib/marketing-constants';
import {
  BILLING_PLAN_PRICING,
  MIN_PURCHASABLE_SEATS,
  connectorsAvailabilityNote,
  connectorsReleased,
} from '@agiworkforce/types';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { buildMetadata } from '@/lib/seo/metadata';
import { Header } from '@shared/components/layout/Header';
import { ConsoleWindow } from '@/features/marketing/components/FeatureScenes';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import {
  Button,
  ButtonRow,
  DataTable,
  Ledger,
  Prose,
  Section,
  Stack,
} from '@/features/marketing/components/system';
import { FactGrid, PageHero } from '@/features/marketing/components/pages/surfaces/Shared';

export const metadata = buildMetadata({
  title: 'AI workspace for teams: seats, roles and controls',
  description: `One AI workspace for a team, with models from several developers: shared projects, roles, approved models and apps, and usage by member. From ${MIN_PURCHASABLE_SEATS} seats.`,
  path: '/teams',
});

const { premium, team, team_premium: teamPremium } = BILLING_PLAN_PRICING;

const CONNECTORS_RELEASE_NOTE = connectorsReleased() ? '' : ` ${connectorsAvailabilityNote()}`;

const CONTROL_STATES = [
  {
    label: 'Enforced',
    value: 'A server-side check refuses the request, whichever client it came from.',
  },
  {
    label: 'Stated position',
    value: 'Recorded for this workspace, with nothing acting on it at runtime yet.',
  },
  {
    label: 'Not configured',
    value: 'No row has been saved here, so the shipped default applies.',
  },
] as const;

export default function TeamsPage() {
  return (
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-teams-title"
          title="An AI workspace your whole team can share"
          lede={`Give everyone the same AI workspace, with models from several developers. Share projects, set roles, and decide which models and apps people may use. You pay per seat, from ${MIN_PURCHASABLE_SEATS} seats.`}
          ctas={[
            { href: '/pricing#pricing-team-title', label: 'Choose Team seats' },
            { href: '/contact-sales', label: 'Enterprise sales', variant: 'secondary' },
          ]}
          visual={<ConsoleWindow view="members" />}
        />

        <Section id="team-basics" labelledBy="agi-teams-basics-title" rule>
          <Stack gap="loose">
            <h2 className="agi-ds-h2" id="agi-teams-basics-title">
              What a team gets
            </h2>
            <DataTable
              caption="What each Team seat costs and includes"
              rowHeading="Seat"
              columns={[
                { key: 'price', label: 'Per seat, per month' },
                { key: 'includes', label: 'What it includes' },
              ]}
              rows={[
                {
                  id: 'standard',
                  heading: 'Standard',
                  cells: {
                    price: `$${team.monthlyPriceUsd}`,
                    includes: `The same models and usage as ${premium.label}, plus the shared workspace and admin controls.`,
                  },
                },
                {
                  id: 'premium',
                  heading: 'Premium',
                  cells: {
                    price: `$${teamPremium.monthlyPriceUsd}`,
                    includes:
                      'More usage than a Standard seat. You can mix both kinds in one team.',
                  },
                },
              ]}
            />
            <FactGrid
              items={[
                {
                  title: 'Shared projects',
                  body: (
                    <>
                      Keep a client or a topic in one{' '}
                      <Link href="/features/projects" className="agi-ds-link">
                        project
                      </Link>{' '}
                      with its files and instructions, and share it with the people who need it.
                    </>
                  ),
                },
                {
                  title: 'Research and documents',
                  body: (
                    <>
                      <Link href="/features/deep-research" className="agi-ds-link">
                        Deep research
                      </Link>{' '}
                      with sources, and{' '}
                      <Link href="/features/artifacts" className="agi-ds-link">
                        artifacts
                      </Link>{' '}
                      for documents, code and pages that open beside the chat.
                    </>
                  ),
                },
                {
                  title: 'One policy over several model makers',
                  body: (
                    <>
                      Allow or block providers and{' '}
                      <Link href="/ai-models" className="agi-ds-link">
                        models
                      </Link>{' '}
                      in one place, instead of managing a separate contract and console for each.
                    </>
                  ),
                },
                {
                  title: 'Your own keys and local models for developers',
                  body: `The command line runs on a provider key or a local ${CLI_LOCAL_RUNTIMES.label} model at no charge from us. That work never reaches our servers, so workspace policy does not cover it.`,
                },
              ]}
            />
          </Stack>
        </Section>

        <Section id="membership" labelledBy="agi-teams-membership-title" rule>
          <Stack gap="loose">
            <div>
              <h2 className="agi-ds-h2" id="agi-teams-membership-title">
                Seats, roles and invitations
              </h2>
            </div>
            <FactGrid
              items={[
                {
                  title: 'A seat is occupied before anyone accepts',
                  body: 'An active member holds a seat and so does a pending invitation, so the count an admin sees is the count that is actually spoken for. Revoking an invitation or removing a member frees its seat straight away, and leaving a workspace releases your own.',
                },
                {
                  title: 'Owner and admin are the two that administer',
                  body: 'Owner and admin invite, revoke, change another member’s role and edit workspace policy. Member and viewer do none of it. An owner who wants out nominates a successor first, and the handover and the departure run as one operation so the workspace is never left without an owner.',
                },
                {
                  title: 'An invitation is an emailed link, or one you pass on yourself',
                  body: 'AGI emails the invitation link to the invited address when it can. If the email cannot be sent, the product says so and gives you the private link to pass on yourself. The token is hashed, expires after seven days, and opens only for someone signing in with the address it was issued to.',
                },
                {
                  title: 'Projects and connectors the workspace can open',
                  body: `Share a project and members read its instructions and knowledge files while each member’s own conversations stay private; you can withdraw any single member’s access without unsharing it from everyone. Share a remote MCP connector once and every member can call it, while its stored credential stays out of their reach.${CONNECTORS_RELEASE_NOTE}`,
                },
              ]}
            />
          </Stack>
        </Section>

        <Section id="console" labelledBy="agi-teams-console-title" rule ground="2">
          <Stack gap="loose">
            <div>
              <h2 className="agi-ds-h2" id="agi-teams-console-title">
                What the workspace console controls
              </h2>
            </div>
            <Ledger caption="What each control state means" rows={CONTROL_STATES} />
            <Prose>
              Read each row below for which of those three currently holds: a recorded position is
              never described the same way as an enforced one, which is the difference a security
              reviewer is there to find.
            </Prose>
            <Ledger
              caption="What the workspace console governs"
              rows={[
                {
                  label: 'Overview',
                  value:
                    'The posture view for the whole workspace, listing every control and which of the three states above it currently carries.',
                },
                {
                  label: 'Members',
                  value:
                    'Roles, invitations and seats, available from the Team plan up. Removing someone cuts their live sessions, device refresh tokens and API keys along with the membership row, records anything it could not reach, and leaves their personal account intact.',
                },
                {
                  label: 'Policy',
                  value:
                    'Which privacy modes the workspace allows, whether Cloud may be used at all, and which client surfaces may sync. A refusal comes back from the server before the turn runs and is written to the audit trail.',
                },
                {
                  label: 'Models',
                  value:
                    'Allowed and blocked providers and models, picked from the shipped catalog so a typo cannot become a rule that governs nothing. The check runs after auto-routing has resolved, so asking for Auto cannot reach a blocked model, and every failover candidate answers to the same saved policy the first choice answered to.',
                },
                {
                  label: 'Connectors',
                  value: `Which integrations members may use, and whether they may add their own. The list is read while a member’s tool set is assembled, so a blocked connector never appears in it.${CONNECTORS_RELEASE_NOTE}`,
                },
                {
                  label: 'Usage and billing',
                  value:
                    'Spend broken down by member, model and provider, alongside the plan, the seat count and invoices. An owner or admin can also set a monthly cap for the workspace and choose whether crossing it notifies or blocks.',
                },
                {
                  label: 'Identity, audit and data',
                  value:
                    'SSO, SCIM directory sync, the audit trail and its JSONL export, legal holds and retention sweeps. These sit behind the enterprise entitlement, one step above the Team plan, and /enterprise states which of them are built and which are commitments.',
                },
              ]}
            />
          </Stack>
        </Section>

        <Section id="teams-close" labelledBy="agi-teams-close-title" rule>
          <Stack gap="loose">
            <Stack gap="tight">
              <h2 className="agi-ds-h2" id="agi-teams-close-title">
                {`Start at ${MIN_PURCHASABLE_SEATS} seats and add people as the work needs them.`}
              </h2>
              <Prose>
                The seat count is the only thing anyone has to settle up front, and it moves from
                the billing page whenever it needs to. Roles, shared projects, approved models and
                approved connectors are all set afterwards, from the console, by whoever holds owner
                or admin. Work a member runs locally, or on their own provider keys, never reaches
                AGI&rsquo;s servers at all, so it sits outside what this console can govern.
              </Prose>
              <Prose>{PAID_UPGRADE_ACCESS_NOTE}</Prose>
            </Stack>
            <ButtonRow>
              <Button href="/pricing#pricing-team-title">{`Start with ${MIN_PURCHASABLE_SEATS} seats`}</Button>
              <Button href="/workspace" variant="secondary">
                Open the workspace console
              </Button>
              <Button href="/contact-sales" variant="secondary">
                Enterprise sales
              </Button>
            </ButtonRow>
          </Stack>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}

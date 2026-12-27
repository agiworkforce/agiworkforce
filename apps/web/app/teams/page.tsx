import { CLI_LOCAL_RUNTIMES } from '@/lib/marketing-constants';
import {
  BILLING_PLAN_PRICING,
  MAX_PURCHASABLE_SEATS,
  MIN_PURCHASABLE_SEATS,
  PROVIDER_DISPLAY,
  connectorsAvailabilityNote,
  connectorsReleased,
  enterpriseSsoAvailabilityNote,
} from '@agiworkforce/types';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { buildMetadata } from '@/lib/seo/metadata';
import { ConsoleScenePreview } from '@/features/marketing/components/app-preview/ScenePreviews';
import { Action } from '@/features/site/components/Action';
import { SitePage } from '@/features/site/components/SitePage';
import { Window } from '@/features/site/components/Window';
import { Facts } from '@/features/site/organisations/Facts';
import { MembersBody, SeatStage } from '@/features/site/organisations/InviteConsole';
import { SeatOrder } from '@/features/site/organisations/SeatOrder';
import {
  ConnectorsBox,
  OwnKeysBox,
  PolicyBox,
  ProjectBox,
  ResearchBox,
} from '@/features/site/organisations/TeamBoxes';
import styles from '@/features/site/organisations/teams.module.css';

export const metadata = buildMetadata({
  title: 'AI workspace for teams: seats, roles and controls',
  description: `One AI workspace for a team, with models from several developers: shared projects, roles, approved models and apps, and usage by member. From ${MIN_PURCHASABLE_SEATS} seats.`,
  path: '/teams',
});

const { premium, team, team_premium: teamPremium } = BILLING_PLAN_PRICING;

const POLICY_PROVIDERS = [
  { id: 'openai', name: PROVIDER_DISPLAY.openai.label },
  { id: 'anthropic', name: PROVIDER_DISPLAY.anthropic.label },
  { id: 'deepseek', name: PROVIDER_DISPLAY.deepseek.label },
  { id: 'google', name: PROVIDER_DISPLAY.google.label },
];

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

const GOVERNS = [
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
    value: `SCIM directory sync, the audit trail and its JSONL export, legal holds and retention sweeps. These sit behind the enterprise entitlement, one step above the Team plan, and /enterprise states which of them are built and which are commitments. ${enterpriseSsoAvailabilityNote()}`,
  },
] as const;

export default function TeamsPage() {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['hero']}`} aria-labelledby="agi-teams-title">
        <div className={styles['heroWords']}>
          <h1 className="s-hero" id="agi-teams-title">
            An AI workspace your whole team can share
          </h1>
          <p className="s-lead">
            {`Give everyone the same AI workspace, with models from several developers. Share projects, set roles, and decide which models and apps people may use. You pay per seat, from ${MIN_PURCHASABLE_SEATS} seats.`}
          </p>
        </div>
        <SeatOrder
          caption="What each Team seat costs and includes"
          min={MIN_PURCHASABLE_SEATS}
          max={MAX_PURCHASABLE_SEATS}
          plansPath="/pricing"
          plansAnchor="pricing-team-title"
          kinds={[
            {
              id: 'standard',
              name: 'Standard',
              price: team.monthlyPriceUsd,
              includes: `The same models and usage as ${premium.label}, plus the shared workspace and admin controls.`,
            },
            {
              id: 'premium',
              name: 'Premium',
              price: teamPremium.monthlyPriceUsd,
              includes: 'More usage than a Standard seat. You can mix both kinds in one team.',
            },
          ]}
        >
          <Action href="/contact-sales" kind="text">
            Enterprise sales
          </Action>
        </SeatOrder>
      </section>

      <section
        id="membership"
        className={`s-wrap ${styles['membership']}`}
        aria-labelledby="agi-teams-membership-title"
      >
        <SeatStage
          heading={
            <h2 className="s-h1" id="agi-teams-membership-title">
              Seats, roles and invitations.{' '}
              <span className="s-tone">A seat is occupied before anyone accepts.</span>
            </h2>
          }
          window={
            <Window shared>
              <ConsoleScenePreview view="members">
                <MembersBody />
              </ConsoleScenePreview>
            </Window>
          }
        />
        <dl className={`s-boxes ${styles['notes']}`}>
          <div className="s-box">
            <dt>What holds a seat</dt>
            <dd>
              An active member holds a seat and so does a pending invitation, so the count an admin
              sees is the count that is actually spoken for. Revoking an invitation or removing a
              member frees its seat straight away, and leaving a workspace releases your own.
            </dd>
          </div>
          <div className="s-box">
            <dt>Owner and admin are the two that administer</dt>
            <dd>
              Owner and admin invite, revoke, change another member&rsquo;s role and edit workspace
              policy. Member and viewer do none of it. An owner who wants out nominates a successor
              first, and the handover and the departure run as one operation so the workspace is
              never left without an owner.
            </dd>
          </div>
          <div className="s-box">
            <dt>An invitation is an emailed link, or one you pass on yourself</dt>
            <dd>
              AGI emails the invitation link to the invited address when it can. If the email cannot
              be sent, the product says so and gives you the private link to pass on yourself. The
              token is hashed, expires after seven days, and opens only for someone signing in with
              the address it was issued to.
            </dd>
          </div>
        </dl>
      </section>

      <section
        id="team-basics"
        className="s-mist s-chapter"
        aria-labelledby="agi-teams-basics-title"
      >
        <div className="s-wrap">
          <h2 className={`s-h1 ${styles['basicsTitle']}`} id="agi-teams-basics-title">
            What a team gets
          </h2>
          <div className={`s-boxes ${styles['boxes']}`}>
            <ProjectBox
              name="Shared projects"
              href="/features/projects"
              words="Keep a client or a topic in one project with its files and instructions. Members read those while each member’s own conversations stay private; you can withdraw any single member’s access without unsharing it from everyone."
            />
            <ResearchBox
              name="Research and documents"
              href="/features/deep-research"
              words="Deep research with sources, and artifacts for documents, code and pages that open beside the chat."
            />
            <PolicyBox
              name="One policy over several model makers"
              href="/ai-models"
              words="Allow or block providers and models in one place, instead of managing a separate contract and console for each."
              providers={POLICY_PROVIDERS}
            />
            <ConnectorsBox
              name="Shared connectors"
              href="/connectors"
              words={`Share a remote MCP connector once and every member can call it, while its stored credential stays out of their reach. Members act with the access of the person who shared it, so share one on an account with limited access.${CONNECTORS_RELEASE_NOTE}`}
            />
            <OwnKeysBox
              name="Your own keys and local models for developers"
              href="/byok"
              runtimes={CLI_LOCAL_RUNTIMES.names}
              words={`The command line runs on a provider key or a local ${CLI_LOCAL_RUNTIMES.label} model at no charge from us. That work never reaches our servers, so workspace policy does not cover it.`}
            />
          </div>
        </div>
      </section>

      <section
        id="teams-close"
        className={`s-wrap ${styles['close']}`}
        aria-labelledby="agi-teams-close-title"
      >
        <h2 className="s-h1" id="agi-teams-close-title">
          {`Start at ${MIN_PURCHASABLE_SEATS} seats and add people as the work needs them.`}
        </h2>
        <div>
          <p>
            The seat count is the only thing anyone has to settle up front, and it moves from the
            billing page whenever it needs to. Roles, shared projects, approved models and approved
            connectors are all set afterwards, from the console, by whoever holds owner or admin.
            Work a member runs locally, or on their own provider keys, never reaches AGI&rsquo;s
            servers at all, so it sits outside what this console can govern.
          </p>
          <p className="s-small">{PAID_UPGRADE_ACCESS_NOTE}</p>
          <div className="s-actions">
            <Action href="/pricing#pricing-team-title">{`Start with ${MIN_PURCHASABLE_SEATS} seats`}</Action>
            <Action href="/workspace" kind="line">
              Open the workspace console
            </Action>
            <Action href="/contact-sales" kind="text">
              Enterprise sales
            </Action>
          </div>
        </div>
      </section>

      <section id="console" className="s-chapter" aria-labelledby="agi-teams-console-title">
        <div className={`s-wrap ${styles['governs']}`}>
          <div className={styles['legend']}>
            <h2 className="s-h2" id="agi-teams-console-title">
              What the workspace console controls
            </h2>
            <p className="s-small">
              Every control is in one of three states. A recorded position is never described the
              same way as an enforced one, which is the difference a security reviewer is there to
              find.
            </p>
            <dl aria-label="What each control state means">
              {CONTROL_STATES.map((state) => (
                <div key={state.label}>
                  <dt>{state.label}</dt>
                  <dd>{state.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <Facts caption="What the workspace console governs" rows={GOVERNS} />
        </div>
      </section>
    </SitePage>
  );
}

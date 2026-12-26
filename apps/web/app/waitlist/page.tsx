import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { SitePage } from '@/features/site/components/SitePage';
import { ContractList, OpenWays } from '@/features/site/apps/lists/ListSections';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { PublicWaitlistForm } from '@/features/marketing/components/PublicWaitlistForm';
import {
  BYOK_SURFACES,
  COMING_SOON_LABEL,
  SURFACE_NAMES,
  SURFACE_STATUS,
  isReleased,
} from '@/lib/marketing-constants';
import { joinSurfaceNames } from '@/lib/surface-status';
import { BILLING_PLAN_PRICING, ENTERPRISE_SSO_COMING_SOON_LABEL } from '@agiworkforce/types';

const BYOK_RELEASE_SURFACES = [
  { id: 'cli', label: SURFACE_NAMES.cli },
  { id: 'vscode', label: SURFACE_NAMES.vscode },
] as const;

const BYOK_RELEASED_LABELS = BYOK_RELEASE_SURFACES.filter((surface) => isReleased(surface.id)).map(
  (surface) => surface.label,
);

const BYOK_RELEASE_LABEL = new Intl.ListFormat('en', {
  style: 'long',
  type: 'conjunction',
}).format(BYOK_RELEASED_LABELS);

const BYOK_CARD_BODY =
  BYOK_RELEASED_LABELS.length > 0
    ? `Use your provider accounts on supported ${BYOK_RELEASE_LABEL} releases with visible labels.`
    : `Bring your own provider keys on ${BYOK_SURFACES.label}. ${BYOK_SURFACES.availability}`;

const HERO_STATUS_SURFACES = [
  { id: 'web', label: SURFACE_NAMES.web },
  { id: 'desktop', label: SURFACE_NAMES.desktop },
  ...BYOK_RELEASE_SURFACES,
] as const;

const HERO_STATUS_CAPTION = `Where ${joinSurfaceNames(
  HERO_STATUS_SURFACES.map((surface) => surface.label),
)} stand today`;

const HERO_STATUS_ROWS = HERO_STATUS_SURFACES.map((surface) => ({
  label: surface.label,
  value: SURFACE_STATUS[surface.id],
  quiet: SURFACE_STATUS[surface.id] === COMING_SOON_LABEL,
}));

const FREE_PLAN = BILLING_PLAN_PRICING.free.label;
const TEAM_PLAN = BILLING_PLAN_PRICING.team.label;
const ENTERPRISE_PLAN = BILLING_PLAN_PRICING.enterprise.label;

export const metadata = buildMetadata({
  title: `${ENTERPRISE_PLAN} contact list`,
  description: `Leave an email to talk about a contract for ${ENTERPRISE_PLAN} access. The ${FREE_PLAN} plan is open to everyone and needs no list.`,
  path: '/waitlist',
  robots: { index: false, follow: true },
});

const WHILE_YOU_WAIT = [
  {
    title: 'Try chat',
    body: 'Hosted chat with projects and artifacts, in the browser today.',
    href: WEB_ENTRY_HREF,
  },
  {
    meta: `Free, with the ${SURFACE_NAMES.cli} ${SURFACE_STATUS.cli.toLowerCase()}`,
    title: 'Run locally',
    body: 'Free forever, offline-capable, and never silently routed to the cloud.',
    href: '/local',
  },
  {
    title: 'Bring your own keys',
    body: BYOK_CARD_BODY,
    href: '/byok',
  },
  {
    title: `${TEAM_PLAN} pricing`,
    body: `${TEAM_PLAN} is a self-serve per-seat plan with no enterprise contract. Checkout starts from the pricing page; if paid upgrades are not open to your account yet, it offers the upgrade waitlist or takes an access code.`,
    href: '/pricing',
  },
];

export default function WaitlistPage() {
  return (
    <SitePage contact={false}>
      <ContractList
        id="agi-waitlist-title"
        title={`${ENTERPRISE_PLAN} access, by contract.`}
        letter={
          <>
            <p className="s-lead">
              This list is for <strong>contract-scoped {ENTERPRISE_PLAN} access</strong>. SCIM,
              audit export, and retention controls are built in for entitled workspaces, and single
              sign-on is {ENTERPRISE_SSO_COMING_SOON_LABEL}; leave your email to discuss contracts,
              custom governance, and additional capabilities beyond self-serve {TEAM_PLAN}.
            </p>
            <p>
              You do not need this list to use AGI. The {FREE_PLAN} plan on Cloud is open by
              default:{' '}
              <Link href="/get-started" className="s-link">
                sign in and start
              </Link>
              , no waitlist. Paid upgrades start from{' '}
              <Link href="/pricing" className="s-link">
                pricing
              </Link>
              ; if they are not open to your account yet, you can join the upgrade waitlist there or
              enter an access code. If you want builds before they ship instead,{' '}
              <Link href="/beta" className="s-link">
                apply to the beta programme
              </Link>
              .
            </p>
          </>
        }
        form={
          <PublicWaitlistForm source="website" ctaLabel={`Discuss ${ENTERPRISE_PLAN} access`} />
        }
        after={
          <>
            To come off the list, record a withdrawal at{' '}
            <Link href="/privacy/requests" className="s-link">
              /privacy/requests
            </Link>
            . It needs no account.
          </>
        }
      />

      <OpenWays
        id="agi-waitlist-meanwhile-title"
        title="Available routes and release status."
        caption={HERO_STATUS_CAPTION}
        standing={HERO_STATUS_ROWS}
        ways={WHILE_YOU_WAIT}
      />
    </SitePage>
  );
}

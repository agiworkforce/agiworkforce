import {
  ShieldCheck,
  UserCog,
  Users,
  Share2,
  KeyRound,
  SlidersHorizontal,
  Boxes,
  PlugZap,
  ScrollText,
  Gavel,
  BarChart3,
  CreditCard,
  Server,
  Puzzle,
  Terminal,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { workspaceIdentityHint } from './identity-hint';

interface ConsoleLink {
  href: string;
  label: string;
  icon: LucideIcon;
  hint: string;
}

/**
 * Grouped by the question an administrator arrives with, not by the service
 * that happens to answer it. "Who is in here", "what may they reach", "what did
 * they do", "what does it cost".
 */
export const WORKSPACE_CONSOLE_SECTIONS: readonly {
  title: string;
  links: readonly ConsoleLink[];
}[] = [
  {
    title: 'Workspace',
    links: [
      {
        href: '/workspace',
        label: 'Overview',
        icon: ShieldCheck,
        hint: 'Security posture and recommendations',
      },
    ],
  },
  {
    title: 'People',
    links: [
      {
        href: '/workspace/people',
        label: 'Members',
        icon: Users,
        hint: 'Roles, invitations, seats',
      },
      {
        href: '/workspace/roles',
        label: 'Roles',
        icon: UserCog,
        hint: 'Permissions, custom roles, groups',
      },
      {
        href: '/workspace/identity',
        label: 'Identity',
        icon: KeyRound,
        hint: workspaceIdentityHint(),
      },
    ],
  },
  {
    title: 'Controls',
    links: [
      {
        href: '/workspace/policy',
        label: 'Policy',
        icon: SlidersHorizontal,
        hint: 'Privacy, compute, features, exceptions',
      },
      {
        href: '/workspace/models',
        label: 'Models',
        icon: Boxes,
        hint: 'Approved models and providers',
      },
      {
        href: '/workspace/connectors',
        label: 'Connectors',
        icon: PlugZap,
        hint: 'Approved integrations and websites',
      },
      {
        href: '/workspace/code',
        label: 'Code',
        icon: Terminal,
        hint: 'GitHub, MCP servers, desktop sync, review',
      },
      {
        href: '/workspace/mcp',
        label: 'MCP servers',
        icon: Server,
        hint: 'Servers this workspace publishes to its members',
      },
      {
        href: '/workspace/plugins',
        label: 'Plugins',
        icon: Puzzle,
        hint: 'Plugins this workspace publishes, and who gets them',
      },
      {
        href: '/workspace/sharing',
        label: 'Sharing',
        icon: Share2,
        hint: 'Shared projects, conversations, artifacts and connectors',
      },
    ],
  },
  {
    title: 'Records',
    links: [
      { href: '/workspace/audit', label: 'Audit', icon: ScrollText, hint: 'Trail and export' },
      {
        href: '/workspace/data',
        label: 'Data',
        icon: Gavel,
        hint: 'Legal holds and retention sweeps',
      },
      {
        href: '/workspace/usage',
        label: 'Usage',
        icon: BarChart3,
        hint: 'Spend by member, model, provider',
      },
      {
        href: '/workspace/billing',
        label: 'Billing',
        icon: CreditCard,
        hint: 'Plan, seats, invoices',
      },
    ],
  },
];

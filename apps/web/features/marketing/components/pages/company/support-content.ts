import { BILLING_PLAN_PRICING, SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER } from '@agiworkforce/types';
import { CONTACT_EMAIL } from '@/lib/legal-constants';

const INDIVIDUAL_PLAN_LABELS = new Intl.ListFormat('en', {
  style: 'long',
  type: 'conjunction',
}).format(
  (['free', ...SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER] as const).map(
    (plan) => BILLING_PLAN_PRICING[plan].label,
  ),
);

// The response target itself is a governed setting (D-2026-12-13-05), stated on
// /sla and computed per case; this row names where to find it, not the hours.
const INDIVIDUAL_SUPPORT = `Help center and the support assistant at any time, and a person on request. When you ask for a person, the support messenger shows the response target for your case. Email ${CONTACT_EMAIL} also reaches the team.`;

export const SUPPORT_ROWS: readonly { label: string; value: string }[] = [
  {
    label: 'Local / Your key',
    value: INDIVIDUAL_SUPPORT,
  },
  {
    label: INDIVIDUAL_PLAN_LABELS,
    value: INDIVIDUAL_SUPPORT,
  },
  {
    label: 'Team',
    value: 'Email support. First response within 1 business day, Central Time.',
  },
  {
    label: 'Enterprise',
    value:
      'A named contact. First response within 4 business hours (Central Time) for a service-down report, and within 1 business day otherwise. An escalation path and the status page are included.',
  },
  {
    label: 'Premium support (add-on)',
    value:
      'Faster response and on-call availability, available only as a negotiated line on an Enterprise order form. It is not a public promise; ask your Enterprise contact.',
  },
];

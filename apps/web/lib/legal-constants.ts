export const LEGAL_ENTITY = 'AGI Automation LLC';

export const LEGAL_ENTITY_DESCRIPTOR = 'a United States limited liability company';

export const REGISTERED_AGENT_ADDRESS = '5900 Balcones Drive STE 100, Austin, TX 78731, USA';

// The company holds no US premises. This is the registered agent's address.
// the address the state serves papers to, so it is the
// right thing to print for legal notices and the wrong thing to print as an
// office. The `c/o` is what keeps those two apart: without it, every page that
// renders `${LEGAL_ENTITY}, ${NOTICE_ADDRESS}` claims a place of business that
// does not exist.
export const NOTICE_ADDRESS = `c/o registered agent, ${REGISTERED_AGENT_ADDRESS}`;

export const FOUNDER_NAME = 'Siddhartha Nagula';

// Held here rather than typed into each page so /about, /press and /founder
// cannot drift into three different titles for one person.
export const FOUNDER_ROLE = 'Founder & CEO';

export const PRODUCT_NAME = 'AGI Workforce';

export const GOVERNING_LAW = 'the State of Texas, USA';

export const VENUE = 'Travis County, Texas';

export const ARBITRATION_FORUM =
  'the American Arbitration Association under its Commercial Arbitration Rules';

export const CONTACT_EMAIL = 'contact@agiworkforce.com';

export const CONTACT_SUBJECTS = {
  security: 'Security',
  privacy: 'Privacy request',
  dpa: 'DPA request',
  abuse: 'Abuse report',
  appeal: 'Suspension appeal',
  arbitrationOptOut: 'Arbitration opt-out',
  ipComplaint: 'IP complaint',
  dpdpGrievance: 'DPDP grievance',
  dpdpRequest: 'DPDP data principal request',
  privacyAppeal: 'Privacy request appeal',
  legalProcess: 'Legal process',
  emergencyDisclosure: 'Emergency disclosure request',
  countryAvailability: 'Country availability',
} as const;

export const GRIEVANCE_OFFICER_ROLE = 'Grievance Officer';

export const GRIEVANCE_OFFICER_DESIGNATE: string | null = null;

export function grievanceOfficerLabel(
  designate: string | null = GRIEVANCE_OFFICER_DESIGNATE,
): string {
  return designate
    ? `${designate}, ${GRIEVANCE_OFFICER_ROLE}, ${LEGAL_ENTITY}`
    : `${GRIEVANCE_OFFICER_ROLE}, ${LEGAL_ENTITY}`;
}

export const GRIEVANCE_OFFICER_NAME = grievanceOfficerLabel();
export const GRIEVANCE_RESPONSE_TARGET_DAYS = 30;

export function contactMailto(subject?: string, body?: string): string {
  const fields = [
    subject ? `subject=${encodeURIComponent(subject)}` : '',
    body ? `body=${encodeURIComponent(body)}` : '',
  ].filter(Boolean);
  return fields.length > 0
    ? `mailto:${CONTACT_EMAIL}?${fields.join('&')}`
    : `mailto:${CONTACT_EMAIL}`;
}

export const POLICY_LAST_UPDATED = {
  terms: '2026-12-25',
  privacy: '2026-12-25',
  acceptableUse: '2026-10-08',
  dpa: '2026-12-25',
  cookies: '2026-12-25',
  subprocessors: '2026-12-25',
  security: '2026-12-25',
  trust: '2026-12-25',
  sla: '2026-12-25',
  refunds: '2026-12-21',
  referralTerms: '2026-11-21',
  accessibility: '2026-12-21',
  euRepresentative: '2026-10-08',
  mobile: '2026-12-25',
  copyright: '2026-10-08',
  indiaPrivacy: '2026-12-25',
  dataRights: '2026-11-13',
  dataUse: '2026-12-25',
  disclaimer: '2026-10-08',
  agentPermissions: '2026-12-21',
  modelLicenses: '2026-10-08',
  supportedCountries: '2026-12-25',
  governmentRequests: '2026-12-21',
} as const;

// The date of the first cookie notice that names PostHog, or null while none
// does. The banner re-asks only when the cookies date moves, so a consent given
// under an earlier notice would otherwise carry over to a recipient it never
// named. A notice can move its date for another reason, so the date alone never
// turns PostHog on.
export const FIRST_COOKIE_NOTICE_WITH_POSTHOG: string | null = null;

export const CANONICAL_POLICY_ROUTES = {
  terms: '/terms',
  privacy: '/privacy',
  acceptableUse: '/acceptable-use',
  dpa: '/dpa',
  cookies: '/cookies',
  subprocessors: '/subprocessors',
  security: '/security',
  sla: '/sla',
  refunds: '/refund-policy',
  referralTerms: '/referral-terms',
  accessibility: '/accessibility',
  trust: '/trust',
  legalIndex: '/legal',
  euRepresentative: '/legal/eu-representative',
  mobile: '/mobile/legal',
  copyright: '/copyright',
  modelLicenses: '/model-licenses',
  indiaPrivacy: '/privacy/india',
  dataRights: '/privacy/requests',
  dataUse: '/data-use',
  disclaimer: '/disclaimer',
  agentPermissions: '/agent-permissions',
  supportedCountries: '/supported-countries',
  governmentRequests: '/legal/government-requests',
} as const;

export const POLICY_ROUTE_ALIASES: Readonly<Record<string, string>> = {
  '/terms-of-service': '/terms',
  '/privacy-policy': '/privacy',
  '/cookie-policy': '/cookies',
  '/aup': '/acceptable-use',
  '/acceptable-use-policy': '/acceptable-use',
};

export const MANAGED_CLOUD_STATUS = 'public alpha';

export const PUBLIC_WEB_LAUNCH_DATE = '2026-10-08';

export const UNSUBSCRIBE_SUBJECT = 'Unsubscribe';

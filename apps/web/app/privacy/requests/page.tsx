import { headers } from 'next/headers';

import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import {
  CANONICAL_POLICY_ROUTES,
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  GRIEVANCE_OFFICER_NAME,
  GRIEVANCE_RESPONSE_TARGET_DAYS,
  LEGAL_ENTITY,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';

import { readGlobalPrivacyControlHeader } from '@/lib/consent-signals';

import { ConsentCentre } from './ConsentCentre';
import { RightsRequestsPortal } from './RightsRequestsPortal';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import {
  Clause,
  ClauseTitle,
  DocAction,
  DocActions,
  Paper,
  PaperBody,
  PaperHead,
  type LedgerRow,
  Terms,
} from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'Data rights and consent',
  description:
    'Exercise your access, correction, erasure, withdrawal and nomination rights, see the consent recorded against your account, and reach the grievance contact.',
  path: '/privacy/requests',
});

const SELF_SERVE: readonly LedgerRow[] = [
  {
    label: 'Export your data',
    value:
      'Signed in, export the reviewed personal and account-data sections from account settings at any time. The file includes a completeness record: a complete export read every reviewed section without skipped or truncated rows; a partial export names what was unavailable, skipped, or truncated. Live secrets, credential verifiers, and product-internal cost ledgers are intentionally excluded. Exports are rate limited and recorded in the security audit log. Use the access request below if you need something the file does not contain.',
  },
  {
    label: 'Delete your account',
    value:
      'Request it from account settings. Erasure is scheduled 24 hours out and then carried out by a daily job, which also deletes your identity at our authentication provider. If an active legal hold covers your account, erasure waits until the hold is released. You get no confirmation email, but cancellation is self-serve: sign back in and cancel from Settings > Account any time inside that window.',
  },
  {
    label: 'Turn analytics off',
    value: (
      <>
        The cookie preferences dialog, reachable from{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.cookies}>/cookies</PageLink>. Analytics is off until
        you turn it on, and the gate fails closed.
      </>
    ),
  },
];

export default async function DataRightsPage() {
  const optedOutBySignal = readGlobalPrivacyControlHeader(await headers());

  return (
    <Paper>
      <PaperHead
        id="agi-data-rights-title"
        eyebrow="Your data · rights and consent"
        title="Exercise your rights."
        lede={
          <>
            Each control on this page says whether it is self-serve or needs a person, and what
            happens when you use it. Last updated:{' '}
            <RelativeDate date={POLICY_LAST_UPDATED.dataRights} />. The notice that explains what we
            collect and why is at{' '}
            <PageLink href={CANONICAL_POLICY_ROUTES.indiaPrivacy}>/privacy/india</PageLink> for
            India, and <PageLink href={CANONICAL_POLICY_ROUTES.privacy}>/privacy</PageLink>{' '}
            generally. <PolicyVersionsLink policy="dataRights" />
          </>
        }
      />

      <PaperBody>
        <Clause id="s-01" labelledBy="agi-data-rights-consent-title">
          <ClauseTitle id="agi-data-rights-consent-title">
            01 &middot; Consent recorded against your account.
          </ClauseTitle>
          <p>
            Withdrawing has to be as easy as giving, so it is one click here: no email, no ticket,
            no waiting on us. Each change is appended to your consent record with the revision of
            the notice that was on screen.
          </p>

          <ConsentCentre optedOutBySignal={optedOutBySignal} />
        </Clause>

        <Clause id="s-02" labelledBy="agi-data-rights-self-serve-title">
          <ClauseTitle id="agi-data-rights-self-serve-title">
            02 &middot; What is already self-serve.
          </ClauseTitle>
          <Terms caption="Self-serve controls" rows={SELF_SERVE} />
        </Clause>

        <Clause id="s-03" labelledBy="agi-data-rights-request-title">
          <ClauseTitle id="agi-data-rights-request-title">
            03 &middot; Everything else: make a request.
          </ClauseTitle>
          <p>
            Access, correction, erasure without an account, withdrawal of consent given without an
            account, nomination, and grievances. You do not need an account to use this: your rights
            do not depend on having one.
          </p>

          <RightsRequestsPortal />
        </Clause>

        <Clause id="s-04" labelledBy="agi-data-rights-grievance-title">
          <ClauseTitle id="agi-data-rights-grievance-title">
            04 &middot; Grievance contact.
          </ClauseTitle>

          <h3>{GRIEVANCE_OFFICER_NAME}</h3>
          <p className="s-small">
            Email <a href={contactMailto(CONTACT_SUBJECTS.dpdpGrievance)}>{CONTACT_EMAIL}</a> with
            the subject line &ldquo;{CONTACT_SUBJECTS.dpdpGrievance}&rdquo;, or post to{' '}
            {LEGAL_ENTITY}, {NOTICE_ADDRESS}. We aim to respond within{' '}
            {GRIEVANCE_RESPONSE_TARGET_DAYS} days, our commitment, not a statutory deadline we are
            quoting. If our response does not resolve it, data principals in India may complain to
            the Data Protection Board of India.
          </p>

          <DocActions>
            <DocAction href={CANONICAL_POLICY_ROUTES.indiaPrivacy}>India: DPDP notice</DocAction>
            <DocAction href={CANONICAL_POLICY_ROUTES.privacy}>Privacy policy</DocAction>
            <DocAction href={CANONICAL_POLICY_ROUTES.cookies}>Cookies</DocAction>
          </DocActions>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

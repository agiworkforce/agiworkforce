import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import {
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  LEGAL_ENTITY,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import {
  Clause,
  ClauseTitle,
  DocAction,
  DocActions,
  Paper,
  PaperBody,
  PaperHead,
} from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'EU representative',
  description:
    'AGI has not designated a representative in the European Union under GDPR Art. 27. This page states the current position and where to send privacy requests in the meantime.',
  path: '/legal/eu-representative',
});

export default function EuRepresentativePage() {
  return (
    <Paper>
      <PaperHead
        id="agi-eu-rep-title"
        eyebrow="Legal"
        title="EU representative."
        lede={
          <>
            <strong>
              {LEGAL_ENTITY} has not designated a representative in the European Union under Article
              27 GDPR.
            </strong>{' '}
            We would rather state that than defer it. Last updated:{' '}
            <RelativeDate date={POLICY_LAST_UPDATED.euRepresentative} />.{' '}
            <PolicyVersionsLink policy="euRepresentative" />
          </>
        }
      />

      <PaperBody>
        <Clause id="status" labelledBy="agi-eu-rep-status-title">
          <ClauseTitle id="agi-eu-rep-status-title">Where this stands.</ClauseTitle>
          <p>
            <strong>No representative is currently appointed.</strong> Article 27 requires a
            controller or processor outside the Union that offers goods or services to people in the
            Union, or monitors their behaviour, to designate a representative established in a
            member state. Cloud has been open to the public since 27 June 2026, so this obligation
            is live and unmet. We have not set a date to appoint one. This page will say so when one
            is appointed.
          </p>
        </Clause>

        <Clause id="meantime" labelledBy="agi-eu-rep-meantime-title">
          <ClauseTitle id="agi-eu-rep-meantime-title">What to do in the meantime.</ClauseTitle>
          <p>
            The absence of a representative does not reduce your rights or our obligations. Send
            privacy requests (access, correction, deletion, portability, objection) directly to{' '}
            {LEGAL_ENTITY} at <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a>{' '}
            with the subject line &ldquo;{CONTACT_SUBJECTS.privacy}&rdquo;, or by post to{' '}
            {LEGAL_ENTITY}, {NOTICE_ADDRESS}. We respond within 30 days. Export and account deletion
            are also self-serve in the product. Your rights are in{' '}
            <Link href="/privacy#s-07">section 07 of the privacy policy</Link>, and the controls you
            can use yourself are in <Link href="/privacy#s-06">section 06</Link>.
          </p>
          <p>
            You retain the right to lodge a complaint with your national supervisory authority, and
            you may bring a claim against us directly. The transfer mechanism for EU personal data
            is set out in <Link href="/dpa#s-06">section 06 of the data processing addendum</Link>.
          </p>
          <DocActions>
            <DocAction href={contactMailto(CONTACT_SUBJECTS.privacy)}>
              Send a privacy request
            </DocAction>
            <DocAction href="/privacy">Privacy policy</DocAction>
            <DocAction href="/dpa">DPA</DocAction>
          </DocActions>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

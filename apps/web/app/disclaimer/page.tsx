import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import {
  CONTACT_EMAIL,
  LEGAL_ENTITY,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import { Clause, ClauseTitle, Paper, PaperBody, PaperHead } from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'Disclaimer',
  description:
    'What AGI output is and is not: accuracy limits, professional advice, and third-party models.',
  path: '/disclaimer',
});

export default function DisclaimerPage() {
  return (
    <Paper>
      <PaperHead
        id="agi-disclaimer-title"
        eyebrow="Legal"
        title="Disclaimer."
        lede={
          <>
            AGI generates text, code, and files with language models. Model output can be wrong, out
            of date, or confidently invented. Check anything you intend to rely on. Last updated:{' '}
            <RelativeDate date={POLICY_LAST_UPDATED.disclaimer} />.{' '}
            <PolicyVersionsLink policy="disclaimer" />
          </>
        }
      />

      <PaperBody>
        <Clause id="not-verified" labelledBy="agi-disclaimer-verified-title">
          <ClauseTitle id="agi-disclaimer-verified-title">Output is not verified.</ClauseTitle>
          <p>
            Responses are produced statistically, not retrieved from a checked record. A model can
            state a false fact in the same tone it states a true one, cite a source that does not
            say what it is claimed to say, or produce code that runs and is still wrong. Where a
            response includes citations or search results, the underlying pages are third-party
            content we do not control or endorse.
          </p>
          <p>
            You are responsible for reviewing output before acting on it, publishing it, or putting
            it into production.
          </p>
        </Clause>

        <Clause id="not-advice" labelledBy="agi-disclaimer-advice-title">
          <ClauseTitle id="agi-disclaimer-advice-title">Not professional advice.</ClauseTitle>
          <p>
            Nothing AGI produces is legal, medical, financial, tax, or other regulated professional
            advice, and using it does not create a professional relationship of any kind. For a
            decision with legal, health, or financial consequences, consult someone qualified and
            licensed in the relevant jurisdiction.
          </p>
        </Clause>

        <Clause id="providers" labelledBy="agi-disclaimer-providers-title">
          <ClauseTitle id="agi-disclaimer-providers-title">
            Third-party models and providers.
          </ClauseTitle>
          <p>
            AGI routes requests to models operated by third parties. Their availability, behaviour,
            and results can change without notice, and a model named in the interface may be updated
            or retired by its provider. Provider names and marks belong to their respective owners
            and their appearance here does not imply endorsement.
          </p>
          <p>
            When you connect a tool or bring your own key, that provider&rsquo;s own terms govern
            what it does with your data. See the <Link href="/privacy">privacy policy</Link> for how
            the trust boundaries differ.
          </p>
        </Clause>

        <Clause id="availability" labelledBy="agi-disclaimer-availability-title">
          <ClauseTitle id="agi-disclaimer-availability-title">Availability.</ClauseTitle>
          <p>
            Features marked alpha or beta are unfinished, may fail or stall, and can change or be
            withdrawn. Current service state is published on{' '}
            <Link href="/status">the status page</Link>.
          </p>
        </Clause>

        <Clause id="fit" labelledBy="agi-disclaimer-fit-title">
          <ClauseTitle id="agi-disclaimer-fit-title">How this fits the rest.</ClauseTitle>
          <p>
            This page explains the limits of the output. The warranty disclaimers and limitation of
            liability that govern your use of the service are in the{' '}
            <Link href="/terms">terms of service</Link>, and what you may do with AGI is in the{' '}
            <Link href="/acceptable-use">acceptable use policy</Link>. Where this page and the terms
            differ, the terms control.
          </p>
          <p>
            Questions about anything here go to{' '}
            <a href={contactMailto('Disclaimer question')}>{CONTACT_EMAIL}</a>. {LEGAL_ENTITY}{' '}
            publishes this page as guidance, not as a substitute for the terms.
          </p>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

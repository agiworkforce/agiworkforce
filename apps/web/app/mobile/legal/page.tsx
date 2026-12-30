import { buildMetadata } from '@/lib/seo/metadata';
import Link from 'next/link';
import { ACCOUNT_MINIMUM_AGE, PRODUCT_NAMES } from '@agiworkforce/types';
import { COMING_SOON_LABEL, SURFACE_STATUS } from '@/lib/marketing-constants';
import {
  CONTACT_EMAIL,
  CONTACT_SUBJECTS,
  LEGAL_ENTITY,
  LEGAL_ENTITY_DESCRIPTOR,
  NOTICE_ADDRESS,
  POLICY_LAST_UPDATED,
  contactMailto,
} from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import {
  Clause,
  ClauseTitle,
  Paper,
  PaperBody,
  PaperHead,
  type LedgerRow,
  Terms,
} from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: `${PRODUCT_NAMES.mobile} privacy policy and terms`,
  description: `Planned privacy and terms for the unpublished ${PRODUCT_NAMES.mobile} app, including its proposed Local and cloud modes.`,
  path: '/mobile/legal',
});

const MOBILE_UNRELEASED = SURFACE_STATUS.mobile === COMING_SOON_LABEL;

const EFFECTIVE_DATE = POLICY_LAST_UPDATED.mobile;
const COMPANY = LEGAL_ENTITY;
const COMPANY_STATE = LEGAL_ENTITY_DESCRIPTOR;

const DATA_CATEGORIES: readonly LedgerRow[] = [
  {
    label: 'Conversation content',
    value: (
      <>
        {MOBILE_UNRELEASED
          ? 'If the app is published, its planned Local mode stores and processes conversation content on-device; its planned cloud continuation is subscription-backed.'
          : 'Text, images, voice input, and documents you share in chat. Local mode stores and processes on-device; cloud is subscription-backed.'}
      </>
    ),
  },
  {
    label: 'Account data',
    value: (
      <>
        Email address and authentication token, if you create an account or ask us to discuss Team
        or Enterprise access. Held by our sign-in provider and in a database we run ourselves on an
        encrypted disk, both in the United States. Collected to run your account and manage
        contract-access interest for higher-capacity plans.
      </>
    ),
  },
  {
    label: 'Product usage events',
    value: (
      <>
        Only in cloud mode and only after you allow product analytics in Settings, Privacy, which is
        off by default: names of steps such as a first chat, a file added, a voice session started
        or a reply stopped or regenerated, with a few short labels such as your plan or the model
        provider, recorded against your account. No message, file or file name is included, a
        workspace administrator can turn it off for every member, and Local mode sends none.
        Collected to understand which parts of the app work.
      </>
    ),
  },
  {
    label: 'Biometric data',
    value: (
      <>
        Face ID / fingerprint authentication result (pass or fail). The biometric template never
        leaves the Secure Enclave and is never transmitted. Collected to protect access to the app.
      </>
    ),
  },
];

const TERMS: readonly LedgerRow[] = [
  {
    label: 'License',
    value:
      'AGI Automation LLC grants you a limited, non-exclusive, non-transferable, revocable license to use the App for your personal or internal business purposes. This license does not transfer ownership. You may not copy, reverse-engineer, sublicense, or distribute the App.',
  },
  {
    label: 'Acceptable use',
    value:
      'You may not use the App to generate content that violates applicable law, promotes violence or hatred, or infringes third-party rights. You are responsible for all content you submit to the App and for your use of AI-generated output.',
  },
  {
    label: 'AI output',
    value:
      'AI-generated content may be inaccurate, incomplete, or unsuitable for your use case. AGI Automation LLC does not warrant the accuracy of AI output. Do not rely on AI output for medical, legal, financial, or safety-critical decisions without independent verification.',
  },
  {
    label: 'In-app purchases',
    value: (
      <>
        {MOBILE_UNRELEASED
          ? 'The App carries no purchase price. It is not published to the App Store or Google Play yet, so there is nothing to install today. '
          : 'The App is free to download and use. '}
        Future in-app purchases for cloud features will be processed via Apple App Store or Google
        Play billing. All purchases are subject to the relevant store&rsquo;s refund policy.
        Subscription purchases are governed by StoreKit (iOS) or Google Play Billing (Android).
      </>
    ),
  },
  {
    label: 'Intellectual property',
    value: (
      <>
        The App and all associated content are proprietary to {COMPANY}. You own the content you
        create using the App. In Local mode it stays on your phone and you grant {COMPANY} no
        license to it, unless you send it to us, for example in a report. In Cloud mode, and for
        anything you send us, <Link href="/terms#s-05">section 05 of the terms</Link> applies: a
        license only to run the service for you, which ends when the content is deleted.
      </>
    ),
  },
  {
    label: 'Third-party models',
    value:
      "The App may use system local runtimes, downloadable local models, or public-alpha Cloud providers depending on the mode and device. Use of third-party models is subject to the respective provider's terms. AGI Automation LLC is not responsible for the output of third-party models.",
  },
  {
    label: 'Siri and Shortcuts',
    value: (
      <>
        The {MOBILE_UNRELEASED ? 'planned App will support' : 'App supports'} Siri voice phrases,
        Spotlight actions, and the Shortcuts app (for example, &ldquo;Ask AGI&hellip;&rdquo;,
        &ldquo;Summarize with AGI&rdquo;). When you invoke the App this way, the spoken phrase is
        processed by Apple for speech recognition and may be used by Apple to improve its products,
        per Apple&rsquo;s own privacy practices. Any text, image, or audio you provide through a
        Siri/Shortcuts action is sent to {COMPANY} only to the extent necessary to carry out that
        request and improve the App&rsquo;s responsiveness to it, never for advertising or for
        training third-party models.
      </>
    ),
  },
  {
    label: 'Disclaimers',
    value: (
      <>
        The App is provided &ldquo;as is&rdquo; without warranty of any kind, express or implied. To
        the maximum extent permitted by law, {COMPANY} disclaims all warranties including
        merchantability, fitness for a particular purpose, and non-infringement.
      </>
    ),
  },
  {
    label: 'Limitation of liability',
    value: (
      <>
        To the maximum extent permitted by law, {COMPANY}&rsquo;s liability to you for any claim
        arising from these terms or your use of the App is limited to the amount you paid to{' '}
        {COMPANY} in the 12 months preceding the claim, or USD 100, whichever is greater.
      </>
    ),
  },
  {
    label: 'Governing law and disputes',
    value: (
      <>
        These terms are governed by the laws of the State of Texas, USA, without regard to
        conflict-of-law principles. Disputes follow{' '}
        <Link href="/terms#s-17">section 17 of the terms</Link>: individual arbitration, which you
        can opt out of within 30 days of first accepting the terms, or an individual claim in a
        small-claims court. Where consumer protection law that you cannot waive says otherwise, that
        law applies.
      </>
    ),
  },
  {
    label: 'How this fits with the main terms',
    value: (
      <>
        The <Link href="/terms">terms</Link> for all AGI products apply to the App too. This page
        adds what is particular to the phone app. Where the two differ, the main terms apply.
      </>
    ),
  },
  {
    label: 'Changes',
    value: (
      <>
        {COMPANY} may update these terms. The current revision date is published at the top of this
        page. We do not promise an email or in-app notice until that delivery path exists. Continued
        use after a posted effective date constitutes acceptance to the extent permitted by law.
      </>
    ),
  },
  {
    label: 'Termination',
    value: (
      <>
        You may stop using the App at any time by uninstalling it. {COMPANY} may suspend or
        terminate your access for violation of these terms.
      </>
    ),
  },
  {
    label: 'Contact',
    value: (
      <>
        Legal queries: <a href={contactMailto(`${PRODUCT_NAMES.mobile} legal`)}>{CONTACT_EMAIL}</a>.
        Support: <a href={contactMailto()}>{CONTACT_EMAIL}</a>.
      </>
    ),
  },
];

const RELATED: readonly LedgerRow[] = [
  {
    label: 'Full privacy policy',
    value: (
      <>
        <Link href="/privacy">/privacy</Link> &middot; platform-wide privacy policy covering all
        surfaces.
      </>
    ),
  },
  {
    label: 'Full terms of service',
    value: (
      <>
        <Link href="/terms">/terms</Link> &middot; platform-wide terms covering all surfaces.
      </>
    ),
  },
  {
    label: 'Data processing agreement',
    value: (
      <>
        <Link href="/dpa">/dpa</Link> &middot; for business customers handling EU/UK personal data.
      </>
    ),
  },
  {
    label: 'Security',
    value: (
      <>
        <Link href="/security">/security</Link> &middot; encryption, sandboxing, and audit trail
        details.
      </>
    ),
  },
  {
    label: PRODUCT_NAMES.mobile,
    value: (
      <>
        <Link href="/mobile">/mobile</Link> &middot; product page and release-notification sign-up.
      </>
    ),
  },
];

export default function MobileLegalPage() {
  return (
    <Paper>
      <PaperHead
        id="agi-mobile-legal-title"
        eyebrow={`${PRODUCT_NAMES.mobile} · legal`}
        title="Privacy policy and terms of service."
        lede={
          <>
            Effective <RelativeDate date={EFFECTIVE_DATE} inline />. Applies to{' '}
            {PRODUCT_NAMES.mobile} on iOS and Android. <PolicyVersionsLink policy="mobile" />{' '}
            <strong>
              {MOBILE_UNRELEASED
                ? `${PRODUCT_NAMES.mobile} is not published. This page describes the planned Local and cloud boundaries for a future release.`
                : 'Local mode runs on your device. Cloud mode uses explicit labels and a separate trust boundary.'}
            </strong>
          </>
        }
        ctas={[
          { href: '#privacy', label: 'Privacy policy' },
          { href: '#terms', label: 'Terms of service', variant: 'secondary' },
        ]}
      />

      <PaperBody>
        <Clause id="privacy" labelledBy="agi-mobile-legal-privacy-title">
          <ClauseTitle id="agi-mobile-legal-privacy-title">01 &middot; Privacy policy.</ClauseTitle>
          <p>
            {COMPANY} ({COMPANY_STATE}) is developing {PRODUCT_NAMES.mobile}. Because the app is not
            published, this policy describes planned processing for a future release, not data
            collected from a currently installable app. Where applicable, this policy references
            compliance with India&rsquo;s Digital Personal Data Protection Act 2023 (DPDP Act), the
            EU AI Act (Regulation EU 2024/1689), and the EU General Data Protection Regulation
            (GDPR).
          </p>

          <h3>
            {MOBILE_UNRELEASED
              ? 'Planned boundary: Local and cloud modes.'
              : 'Core fact: mobile has Local and cloud modes.'}
          </h3>
          <p className="s-small">
            {MOBILE_UNRELEASED
              ? 'The planned Local mode runs on-device and does not silently route to Cloud. The planned cloud continuation is separately labeled.'
              : 'In Local mode, the AI model runs on your device and is not silently routed to Cloud. Cloud mode is visibly labeled.'}
          </p>

          <p className="s-small">
            <strong>What stays on the phone in Local mode:</strong> your chats, on-device memory and
            voice, with chats and memory in encrypted storage. No account is needed. A model you
            download comes from Hugging Face, which sees that download.{' '}
            <strong>What can still leave it:</strong> an answer you report and send to us; a check
            for app updates with Expo when the app opens; and, if you are signed in, requests about
            your account, such as an age check or an export, without chat content.
          </p>
          <p className="s-small">
            <strong>If you switch to Cloud:</strong> the switch sends no Local chat. The app asks
            for your permission first, and from then on what you send in a Cloud chat goes to us and
            to the AI provider that answers. Local chats are copied to your account only if you
            choose Sync Local Chats to Cloud and confirm it; that copies the text of up to 50 chats,
            up to 100 messages from each, and leaves the originals, attached files, on-device memory
            and temporary chats on the phone.
          </p>

          <Terms caption="Data categories" rows={DATA_CATEGORIES} />

          <p className="s-small">
            <strong>
              What this app does not collect, stated because the table above used to say otherwise.
            </strong>{' '}
            {PRODUCT_NAMES.mobile} ships{' '}
            <strong>no crash-reporting SDK and no analytics SDK</strong>. Until 2026-08-14 this page
            declared both, along with health data. There is no crash-monitoring provider and no
            analytics provider in the app. The only usage events are the first-party product usage
            events in the table above, sent to Cloud and only with your consent.{' '}
            <strong>HealthKit is not used at all</strong>. The feature was removed from the app, the
            iOS privacy manifest carries no HealthKit declaration, and a test enforces that. If a
            future build adds any of these, this table gains a row in the same change.
          </p>

          <h3>AGI-owned models are not trained on customer conversations.</h3>
          <p className="s-small">
            {COMPANY} does not use your {PRODUCT_NAMES.mobile} conversation content to train
            AGI-owned models. We do not sell your conversation content.
          </p>

          <h3>DPDP Act 2023 (India).</h3>
          <p className="s-small">
            In Local mode, conversation inference runs on-device and is not processed by {COMPANY}{' '}
            for inference. Cloud mode may involve AGI processing according to the user-selected
            mode. Account data is processed with your consent for authentication, invite, and
            support workflows. You may request deletion at any time by emailing{' '}
            <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a>.
          </p>

          <h3>GDPR (European Union / European Economic Area).</h3>
          <p className="s-small">
            Local-mode conversation inference is on-device. Cloud mode may involve AGI acting under
            the relevant controller/processor relationship and terms. Account data processed in
            connection with invite and authentication workflows falls under Art. 6(1)(b) GDPR
            (performance of a contract). You have the right of access, rectification, erasure,
            restriction, data portability, and objection. Exercise these rights by emailing{' '}
            <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a>. AGI Automation
            LLC has not yet designated an EU representative under Art. 27 GDPR. Until it does,
            address privacy requests to AGI Automation LLC directly; the representative&rsquo;s
            details will be published at{' '}
            <Link href="/legal/eu-representative">agiworkforce.com/legal/eu-representative</Link>.
          </p>

          <h3>EU AI Act disclosures.</h3>
          <p className="s-small">
            {MOBILE_UNRELEASED
              ? `The planned ${PRODUCT_NAMES.mobile} release is a general-purpose AI assistant. Art. 50(1) of Regulation (EU) 2024/1689 requires that you be told you are interacting with an AI system, and the planned app carries that disclosure on a first-run screen you accept before it will make its first model request. Its planned on-device data export marks each chat transcript with a machine-readable Art. 50(2) marker; the per-conversation export sheet does not: its PDF, text, Markdown and copy-to-clipboard routes carry no marker today, and we would rather say so than let the first sentence cover both.`
              : `${PRODUCT_NAMES.mobile} is a general-purpose AI assistant. Art. 50(1) of Regulation (EU) 2024/1689 requires that you be told you are interacting with an AI system, and the app carries that disclosure on a first-run screen you accept before it will make its first model request. The on-device data export marks each chat transcript with a machine-readable Art. 50(2) marker; the per-conversation export sheet does not: its PDF, text, Markdown and copy-to-clipboard routes carry no marker today, and we would rather say so than let the first sentence cover both.`}{' '}
            {PRODUCT_NAMES.mobile} does not engage in practices prohibited under Art. 5, including
            subliminal manipulation; biometric categorisation to infer protected or sensitive
            attributes; real-time remote biometric identification in public spaces; social scoring;
            emotion inference in workplace or educational settings; or predictive policing based
            solely on automated profiling.
          </p>

          <h3>Data retention.</h3>
          <p className="s-small">
            {MOBILE_UNRELEASED
              ? 'The planned Local mode stores conversation data on-device and provides in-app deletion; uninstalling the future app also removes its local data.'
              : 'Local conversation data is stored on-device and is deleted when you uninstall the app or delete it in the app.'}{' '}
            Diagnostic, analytics, and account retention periods are governed by the active
            production configuration and user deletion controls.
          </p>

          <h3>Children.</h3>
          <p className="s-small">
            The age rule in section 02 of the <Link href="/terms">terms</Link> applies to{' '}
            {PRODUCT_NAMES.mobile}: it is for adults, and you must be at least {ACCOUNT_MINIMUM_AGE}
            , or older where the law of the place you live sets a higher age, to use it. The app
            checks before anything else, before onboarding, Local mode or sign-in. Where the
            operating system can answer, through Declared Age Range on iOS 26 and later or Play Age
            Signals on Android, the app asks it only whether you are {ACCOUNT_MINIMUM_AGE} or over;
            otherwise it asks you to type your age. The phone keeps the outcome, the minimum age it
            was judged against and the operating system&rsquo;s answer, never a typed age. A result
            from the earlier rule does not count, so the app asks once more. A phone found to be
            used by someone under {ACCOUNT_MINIMUM_AGE} cannot use the app in any mode, Local mode
            included, except to sign out, export or erase the app&rsquo;s data on the phone and open
            the data rights page. For a Cloud account the app checks with our server each time it
            opens and whenever the signed-in account changes, Cloud opens only once the server
            confirms the account, and the server keeps only the decision, as section 09 of the
            privacy policy describes. We do not verify a typed age. We do not knowingly collect
            personal data from anyone under {ACCOUNT_MINIMUM_AGE}. If you believe someone under{' '}
            {ACCOUNT_MINIMUM_AGE} has provided personal data, contact{' '}
            <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a>.
          </p>

          <h3>Contact.</h3>
          <p className="s-small">
            Privacy questions: <a href={contactMailto(CONTACT_SUBJECTS.privacy)}>{CONTACT_EMAIL}</a>
            . General support: <a href={contactMailto()}>{CONTACT_EMAIL}</a>. Mailing address:{' '}
            {COMPANY}, {NOTICE_ADDRESS}.
          </p>
        </Clause>

        <Clause id="terms" labelledBy="agi-mobile-legal-terms-title">
          <ClauseTitle id="agi-mobile-legal-terms-title">02 &middot; Terms of service.</ClauseTitle>
          <p>
            These terms are a legal agreement between you and {COMPANY} ({COMPANY_STATE}).
            &ldquo;App&rdquo; means {PRODUCT_NAMES.mobile} on iOS and Android. By installing or
            using the App, you agree to these terms. Effective date:{' '}
            <RelativeDate date={EFFECTIVE_DATE} />.
          </p>

          <Terms caption="Terms of service" rows={TERMS} />
        </Clause>

        <Clause id="related" labelledBy="agi-mobile-legal-related-title">
          <ClauseTitle id="agi-mobile-legal-related-title">Related documents.</ClauseTitle>
          <Terms caption="Related documents" rows={RELATED} />
        </Clause>
      </PaperBody>
    </Paper>
  );
}

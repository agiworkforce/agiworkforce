import { buildMetadata } from '@/lib/seo/metadata';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { CANONICAL_POLICY_ROUTES, POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { PolicyVersionsLink } from '@shared/components/legal/PolicyVersionsLink';
import {
  Clause,
  ClauseTitle,
  DocAction,
  DocActions,
  Notes,
  Paper,
  PaperBody,
  PaperHead,
} from '@/features/site/reading/Paper';
import { RelativeDate } from '@shared/components/RelativeDate';

export const metadata = buildMetadata({
  title: 'How we use your data',
  description:
    'Plain-English answers to what actually happens to your conversations, files and account data: who can see them, whether they train anything, how long they are kept, and how to get them back or delete them.',
  path: '/data-use',
});

const QUESTIONS = [
  {
    title: 'Do you train AI models on my conversations?',
    body: (
      <>
        <strong>No.</strong> AGI does not train AGI-owned models on your prompts, responses or
        files. One thing to understand: in Cloud we send your prompt to the model provider serving
        the model you picked, and what <em>they</em> do with it is governed by their terms, not
        ours. On the Free plan, a chat on the default model goes to OpenAI. A Free account may also
        pick a model from Anthropic or Qwen; a chat on that Qwen model goes through OpenRouter to
        Alibaba Cloud, which processes it in its US East region. No model on the free models list is
        served while Alibaba Cloud Model Studio&rsquo;s own route is held under review. The reply
        shows the model that answered. Short helper steps, such as writing a chat&rsquo;s title, and
        the search index can use another provider, which{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-01`}>
          section 01 of the privacy policy
        </PageLink>{' '}
        names. We make no promise on any of these providers&rsquo; behalf, as{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-02`}>
          section 02 of the privacy policy
        </PageLink>{' '}
        states.
      </>
    ),
  },
  {
    title: 'Who at AGI can read my chats?',
    body: (
      <>
        In Cloud your conversations are stored by us, so people at AGI can access them, but access
        is limited to people who need it to operate or support the service, and two layers of access
        control scope every request to the account that owns it. What those layers are, and where
        they stop, is{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-01`}>
          section 01 of the privacy policy
        </PageLink>{' '}
        and the measures table in the <PageLink href={CANONICAL_POLICY_ROUTES.dpa}>DPA</PageLink>,
        which states the limit of each control next to the control. The founder runs the server that
        holds the database, and could open it directly.
      </>
    ),
  },
  {
    title: 'Does it depend on how I run it?',
    body: (
      <>
        <strong>Yes.</strong> There are three modes, and they give different answers. In{' '}
        <strong>Local</strong>, the conversation runs on your machine and we receive nothing. In{' '}
        <strong>BYOK</strong>, the request goes from your client straight to the provider on your
        own key and we are not in the path. In <strong>Cloud</strong>, it goes through us and we
        store it. Local and BYOK are part of the CLI, including the sessions you start in VS Code.{' '}
        <strong>Web and Desktop chat use Cloud</strong>; a Desktop local coding session runs the CLI
        and can also use Local or BYOK. The full comparison is{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-00`}>
          section 00 of the privacy policy
        </PageLink>
        .
      </>
    ),
  },
  {
    title: 'What does Quick Write send, and what is kept?',
    body: (
      <>
        Where AGI Desktop offers Quick Write on a Mac, it is off until you turn it on. Your Mac
        turns speech into text itself when it can; otherwise, or if you choose Cloud, the recording
        goes through our server to OpenAI. Cleaning up a dictation, or asking for text, sends your
        words and any text you selected to us and to the model provider that answers. It reads the
        text of a window only if you allow it.{' '}
        <strong>Our server does not keep that content</strong>, only a record of usage. A list of
        what you dictated and asked for stays on your Mac, encrypted. It is not in your account
        export, and deleting your AGI account does not remove it: you delete it in the app.{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-01`}>Section 01</PageLink> and{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-05`}>section 05</PageLink> of the
        privacy policy have the details.
      </>
    ),
  },
  {
    title: 'Do you sell my data?',
    body: (
      <>
        <strong>No.</strong> We do not sell personal data and we do not share it for cross-context
        behavioural advertising. We run no advertising and set no advertising cookies. The list of
        third parties that do receive data, and exactly what each one gets, is at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.subprocessors}>/subprocessors</PageLink>. That page
        also lists its past corrections at the bottom.
      </>
    ),
  },
  {
    title: 'How long do you keep things?',
    body: (
      <>
        It differs by the kind of data.{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-05`}>
          Section 05 of the privacy policy
        </PageLink>{' '}
        gives a row per category with the job that enforces it. Where no automatic expiry exists, it
        says so instead of quoting a number, and it has a table of what is kept after you delete
        your account.
      </>
    ),
  },
  {
    title: 'How do I get my data out, or delete all of it?',
    body: (
      <>
        Both are self-serve in account settings: export returns your data as a download, and
        deletion is scheduled 24 hours out and then carried out by a daily job, unless an active
        legal hold covers your account, in which case it waits until the hold is released. You get
        no confirmation email, but cancellation is self-serve too: sign back in and cancel from
        Settings &gt; Account any time before the 24 hours are up. Everything else (access,
        correction, deleting an address we hold without an account) goes through{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.dataRights}>/privacy/requests</PageLink>, which
        works whether or not you have an account.
      </>
    ),
  },
  {
    title: 'What do I have to consent to, and can I take it back?',
    body: (
      <>
        Almost nothing. Running your account and the assistant does not run on consent: it runs on
        the agreement you made when you signed up, which is why there is no cookie wall here.
        Consent is asked for exactly three things: crash reporting, analytics, and email you asked
        us to send. All three are off until you turn them on, each is asked separately, and each can
        be withdrawn on its own at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.dataRights}>/privacy/requests</PageLink> without
        affecting the others or your access to anything.
      </>
    ),
  },
  {
    title: 'Where is my data physically?',
    body: (
      <>
        <strong>Our primary database and sign-in service are in the United States.</strong> We run
        the database ourselves, on one server that is not in a commercial data centre. Your files
        and our encrypted backups are stored with Cloudflare, which also carries all traffic to the
        server. The other providers that receive your data are listed on{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.subprocessors}>/subprocessors</PageLink> with the
        region each one gives; some are listed as Global edge. We do not offer data residency in the
        EU, the UK or India, so using Cloud means your data is transferred to and processed in the
        United States and by the providers on that list. If you require data residency, we do not
        currently meet that requirement. A chat is also processed where the model provider that
        answers it runs that model: on the Free plan, Alibaba Cloud&rsquo;s US East region for the
        Qwen model you may pick, as described above. The transfer mechanisms are{' '}
        <PageLink href={`${CANONICAL_POLICY_ROUTES.privacy}#s-08`}>
          section 08 of the privacy policy
        </PageLink>{' '}
        and <PageLink href={`${CANONICAL_POLICY_ROUTES.dpa}#s-06`}>section 06 of the DPA</PageLink>.
      </>
    ),
  },
  {
    title: 'What happens to my data if I stop paying, or you shut down?',
    body: (
      <>
        Cancelling a subscription does not delete your account or your content. The account
        continues on the free tier and your data stays until you delete it. We make no commitment
        about your data if the service shuts down. Export is available today, and you can use it at
        any time to keep your own copy. The billing mechanics themselves are on{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.refunds}>the refund policy</PageLink>.
      </>
    ),
  },
  {
    title: 'Are you GDPR or DPDP compliant?',
    body: (
      <>
        Compliance with either is not a single yes or no, so we publish a per-regime status ledger
        with dates and what would prove each line at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.trust}>/trust</PageLink>, the India-specific notice
        at <PageLink href={CANONICAL_POLICY_ROUTES.indiaPrivacy}>/privacy/india</PageLink>, and a
        security page that lists what we have <em>not</em> done at{' '}
        <PageLink href={CANONICAL_POLICY_ROUTES.security}>/security</PageLink>. We hold no SOC 2
        report and no ISO 27001 certificate.
      </>
    ),
  },
];

export default function DataUsePage() {
  return (
    <Paper>
      <PaperHead
        id="agi-data-use-title"
        eyebrow="Legal"
        title="How we use your data."
        lede={
          <>
            The privacy policy is the document that governs.{' '}
            <strong>
              This page answers common questions about your data and links to the part of the policy
              that governs each answer.
            </strong>{' '}
            Where the two ever disagree, the{' '}
            <PageLink href={CANONICAL_POLICY_ROUTES.privacy}>privacy policy</PageLink> wins: this
            page is a guide to it, not a replacement for it. Last updated:{' '}
            <RelativeDate date={POLICY_LAST_UPDATED.dataUse} />.{' '}
            <PolicyVersionsLink policy="dataUse" />
          </>
        }
      />

      <PaperBody>
        <Clause id="questions" labelledBy="agi-data-use-questions-title">
          <ClauseTitle id="agi-data-use-questions-title">
            Common questions about your data.
          </ClauseTitle>
          <Notes items={QUESTIONS} />
        </Clause>

        <Clause id="why" labelledBy="agi-data-use-why-title">
          <ClauseTitle id="agi-data-use-why-title">The governing documents.</ClauseTitle>
          <p>
            Each answer above is a summary. The privacy policy governs, and the pages below set out
            retention, recipients, your rights and compliance status in full.
          </p>
          <DocActions>
            <DocAction href={CANONICAL_POLICY_ROUTES.privacy}>Privacy policy</DocAction>
            <DocAction href={CANONICAL_POLICY_ROUTES.dataRights}>Exercise your rights</DocAction>
            <DocAction href={CANONICAL_POLICY_ROUTES.subprocessors}>Who receives data</DocAction>
            <DocAction href={CANONICAL_POLICY_ROUTES.trust}>Compliance status</DocAction>
          </DocActions>
        </Clause>
      </PaperBody>
    </Paper>
  );
}

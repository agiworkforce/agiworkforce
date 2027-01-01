import { buildMetadata } from '@/lib/seo/metadata';
import { formatPrivacyModeLabel, PRODUCT_NAMES } from '@agiworkforce/types';
import { SitePage } from '@/features/site/components/SitePage';
import { More } from '@/features/site/features/Kit';
import { FirstMessage } from '@/features/site/apps/start/FirstMessage';
import {
  StartCli,
  StartHero,
  StartNext,
  StartSurfaces,
  type CliPane,
  type StartSurface,
} from '@/features/site/apps/start/StartSections';
import { WebAppPreview } from '@/features/marketing/components/app-preview/AppPreviews';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import {
  NOTIFY_CTA,
  SURFACE_NAMES,
  SURFACE_PLATFORMS,
  SURFACE_STATUS,
} from '@/lib/marketing-constants';
import { isReleased, joinSurfaceNames, surfaceCta } from '@/lib/surface-status';

const LIVE_PATH_STEPS = [
  {
    lead: `Open ${PRODUCT_NAMES.chat}.`,
    body: 'It runs in this browser, with nothing to install.',
  },
  { lead: 'Sign in.', body: 'Use the account you have, or create one in the same flow.' },
  { lead: 'Send a message.', body: 'You can start for free, with a limited number of messages.' },
] as const;

const FIRST_MESSAGES = [
  'Compare two phone plans for a family of four',
  'Turn my meeting notes into a list of tasks',
  'Explain this error and how to fix it',
] as const;

const NOTIFY_LIST_SURFACES = [
  { id: 'mobile', detail: `The app for ${joinSurfaceNames(SURFACE_PLATFORMS.mobile)}.` },
  { id: 'chrome', detail: 'A side panel in the browser.' },
  { id: 'vscode', detail: 'The agent inside the editor.' },
] as const;

const NOTIFY_LIST_ROWS = NOTIFY_LIST_SURFACES.map((surface): StartSurface => {
  const action = isReleased(surface.id) ? surfaceCta(surface.id) : NOTIFY_CTA;
  return {
    name: SURFACE_NAMES[surface.id],
    status: SURFACE_STATUS[surface.id],
    available: isReleased(surface.id),
    detail: surface.detail,
    action,
  };
});

const CLI_RELEASED = isReleased('cli');
const CLI_CTA = surfaceCta('cli');
const CLI_STATUS_DETAIL =
  'Each release holds agi for macOS, Linux, and Windows, with a signed list of checksums that the installer checks. The CLI page checks the release channel and shows the install command only once a signed release is published. The CLI hosts the Local and Your key modes below.';
const CLI_SECTION_TITLE = CLI_RELEASED ? 'Start in the CLI.' : 'What the CLI will look like.';

const SURFACES: readonly StartSurface[] = [
  {
    name: SURFACE_NAMES.web,
    status: SURFACE_STATUS.web,
    available: isReleased('web'),
    detail: 'Hosted chat, projects, and artifacts in the browser, with nothing to install.',
    action: { label: 'Try chat', href: WEB_ENTRY_HREF },
  },
  {
    name: SURFACE_NAMES.cli,
    status: SURFACE_STATUS.cli,
    available: CLI_RELEASED,
    detail: CLI_STATUS_DETAIL,
    action: CLI_CTA,
  },
  {
    name: SURFACE_NAMES.desktop,
    status: SURFACE_STATUS.desktop,
    available: isReleased('desktop'),
    detail:
      "The macOS app is signed and notarized before it is released, and each download opens only once the release API verifies that platform's signature. The download page checks that live and shows whether an installer is available for your Mac. Windows installers have not been published.",
    action: surfaceCta('desktop'),
  },
  ...NOTIFY_LIST_ROWS,
];

const CLI_PANES: readonly CliPane[] = [
  {
    note: '# local: models on this machine',
    commands: ['agi models scan', 'agi --provider ollama --model <model>'],
    title: `${formatPrivacyModeLabel('local')}: free forever, fully offline`,
    body: (
      <>
        Run <code>agi models scan</code>, then{' '}
        <code>agi --provider ollama --model &lt;model&gt;</code> after installing Ollama, or{' '}
        <code>agi --provider lmstudio --model &lt;model&gt;</code> for LM Studio. It needs no keys,
        has no quotas and runs fully offline.
      </>
    ),
  },
  {
    note: '# byok: paste your own provider key',
    commands: ['agi login anthropic'],
    title: `${formatPrivacyModeLabel('byok')}: free forever`,
    body: (
      <>
        <code>agi login &lt;provider&gt;</code>, naming the provider whose key you hold. Paste the
        key at the prompt and it is saved to the OS credential store except on Linux or when
        AGIWORKFORCE_NO_KEYRING disables the keyring. In those cases, it is saved to files in the
        CLI configuration directory.
      </>
    ),
  },
  {
    note: '# cloud: sign in to your AGI account',
    commands: ['agi login'],
    title: `${formatPrivacyModeLabel('managed')}: open by default`,
    body: (
      <>
        A bare <code>agi login</code> signs into Cloud instead. Sign in to use AGI-hosted compute
        today, open by default with a small free cap. Local Mode and your own key carry no AGI
        charge; you pay your own provider or use your own hardware.
      </>
    ),
  },
];

export const metadata = buildMetadata({
  title: 'Get started: open the chat and send a message',
  description: `Start using ${PRODUCT_NAMES.chat} in three steps, with nothing to install. Then add the command line, VS Code or Chrome when you want them.`,
  path: '/get-started',
});

export default function GetStartedPage() {
  return (
    <SitePage>
      <StartHero
        id="agi-get-started-title"
        title="Get started in three steps"
        lede={`Open ${PRODUCT_NAMES.chat}, sign in, and send your first message. It runs in your browser, with nothing to install.`}
        ctas={[
          { href: WEB_ENTRY_HREF, label: 'Try chat' },
          { href: '/download', label: 'Check availability' },
        ]}
        steps={LIVE_PATH_STEPS}
        answer={<WebAppPreview />}
        slate="Where the answer arrives. This question and its answer are an example."
      >
        <FirstMessage
          label="Write your first message"
          send={`Send in ${PRODUCT_NAMES.chat}`}
          after="Write it here. You sign in on the way, and your words come with you."
          examples={FIRST_MESSAGES}
        />
      </StartHero>

      <StartSurfaces
        id="agi-get-started-install-title"
        title="Choose your surface."
        lead={`Chat is ${SURFACE_STATUS.web.toLowerCase()}. Local models and your own key run on the CLI, which is ${SURFACE_STATUS.cli.toLowerCase()}. Your own key in VS Code is ${SURFACE_STATUS.vscode.toLowerCase()}. Desktop chat uses Cloud. Desktop local coding sessions run the CLI.`}
        surfaces={SURFACES}
      />

      <StartCli
        id="agi-get-started-cli-title"
        title={CLI_SECTION_TITLE}
        modesId="agi-get-started-mode-title"
        modesTitle="Pick a mode."
        label="Commands that reach a working chat"
        lead={
          <>
            {' '}
            <p>
              The CLI is {SURFACE_STATUS.cli.toLowerCase()}. Every release is signed, and the CLI
              page shows the install command only once a signed release is published. After that,
              these commands reach a working chat.
            </p>
            <More href="/cli">CLI reference</More>
          </>
        }
        panes={CLI_PANES}
      />

      <StartNext
        id="agi-get-started-next-title"
        title="What’s next."
        body="Pricing carries the plans and limits for AGI-hosted compute beyond the free cap. The docs carry the reference for every surface: CLI, Desktop, Mobile, Web, Chrome, and the VS Code extension."
        links={[
          { href: '/pricing', label: 'See what cloud costs' },
          { href: '/docs', label: 'Read the docs' },
        ]}
      />
    </SitePage>
  );
}
